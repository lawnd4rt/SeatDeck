/**
 * Optional local data feed for dashboards (e.g. a Xeneon Edge page in Chrome).
 * Off by default. When on, serves Server-Sent Events on http://127.0.0.1:2943/events with the
 * link status and the latest telemetry frame (at most 4 per second). Listens on loopback only,
 * and only pages opened from a file or from localhost may read it (no other website can).
 * It also serves the OBS overlay pages from the plugin's overlay folder (http://127.0.0.1:2943/).
 */
import http from "node:http";
import https from "node:https";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Duplex } from "node:stream";
import type { TelemetryHub } from "../telemetry/hub";
import type { ShipCatalog } from "../fleetyards/ships";
import type { FleetYardsAccount } from "../fleetyards/account";
import type { DeathCounter } from "./deaths";
import { acceptWs, type WsClient } from "./ws";
import { SessionTracker } from "./session";
import { dataPath } from "../datadir";

export const FEED_PORT = 2943;
/** The same pages over https, for apps that only open https pages (the iCUE web widget). */
export const FEED_TLS_PORT = 2944;

/** A dashboard layout chosen on the local main page. */
export type LayoutPanel = { id: string; size: "s" | "m" | "l" | "w"; actions?: string[] };
export type ThemeChoice = { style?: "cards" | "blended"; dash?: string; dashAlt?: string; obs?: string; obsAlt?: string; when?: string; from?: number; to?: number;
	look?: "classic" | "mk2"; frame?: string; head?: string; bg?: string; num?: string; icons?: string };
/** Mk II look settings (0.28) and the values each may take. */
const LOOK_OPTS: Record<"look" | "frame" | "head" | "bg" | "num" | "icons", Set<string>> = {
	look: new Set(["classic", "mk2"]), frame: new Set(["notched", "brackets", "double", "rounded", "none"]), head: new Set(["bar", "inverted", "ticks", "plain"]),
	bg: new Set(["grid", "scanlines", "glow", "none"]), num: new Set(["solid", "hollow"]), icons: new Set(["on", "off"]),
};
export type DashboardLayout = { v: 1; panels: LayoutPanel[]; alerts: boolean; theme?: ThemeChoice };

const SIZES = new Set(["s", "m", "l", "w"]);
const WIDGET_ID = /^[a-z][a-z0-9-]{0,30}$/;
const ACTION_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const THEME_ID = /^[a-z][a-z0-9-]{0,30}$/;
const WHEN = new Set(["", "combat", "combatmode", "quantum", "onfoot", "armistice", "hours"]);

/** Checks a layout sent by the main page; returns undefined when it is not one. */
export function validLayout(x: unknown): DashboardLayout | undefined {
	const o = x as Partial<DashboardLayout> | null;
	if (!o || o.v !== 1 || !Array.isArray(o.panels) || o.panels.length > 40) return undefined;
	const panels: LayoutPanel[] = [];
	for (const p of o.panels) {
		if (!p || typeof p.id !== "string" || !WIDGET_ID.test(p.id) || !SIZES.has(p.size as string)) return undefined;
		const out: LayoutPanel = { id: p.id, size: p.size };
		if (p.actions !== undefined) {
			if (!Array.isArray(p.actions) || p.actions.length > 12 || !p.actions.every((a) => typeof a === "string" && ACTION_NAME.test(a))) return undefined;
			out.actions = [...p.actions];
		}
		panels.push(out);
	}
	const layout: DashboardLayout = { v: 1, panels, alerts: o.alerts !== false };
	const t = o.theme as ThemeChoice | undefined;
	if (t !== undefined) {
		if (typeof t !== "object" || t === null) return undefined;
		const theme: ThemeChoice = {};
		for (const k of ["dash", "dashAlt", "obs", "obsAlt"] as const) {
			const v = t[k];
			if (v === undefined || v === "") continue;
			if (typeof v !== "string" || !THEME_ID.test(v)) return undefined;
			theme[k] = v;
		}
		if (t.style !== undefined) {
			if (t.style !== "cards" && t.style !== "blended") return undefined;
			theme.style = t.style;
		}
		if (t.when !== undefined) {
			if (typeof t.when !== "string" || !WHEN.has(t.when)) return undefined;
			if (t.when) theme.when = t.when;
		}
		for (const k of ["from", "to"] as const) {
			const v = t[k];
			if (v === undefined) continue;
			if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 23) return undefined;
			theme[k] = v;
		}
		for (const k of Object.keys(LOOK_OPTS) as (keyof typeof LOOK_OPTS)[]) {
			const v = t[k];
			if (v === undefined || v === "") continue;
			if (typeof v !== "string" || !LOOK_OPTS[k].has(v)) return undefined;
			(theme as Record<string, string>)[k] = v;
		}
		layout.theme = theme;
	}
	return layout;
}

export const MODES = ["mining", "salvage", "combat", "foot"] as const;
export type ModeKey = (typeof MODES)[number];
export type OutputProfile = { modes: Partial<Record<ModeKey, { auto: boolean; off?: boolean }>>; layouts: { normal: DashboardLayout } & Partial<Record<ModeKey, DashboardLayout>> };
/** Everything the main page saves: dashboard layouts per output (Web, iCUE) and mode, plus the OBS widget theme. */
export type DashboardStore = { v: 2; icue: boolean; obs: ThemeChoice; outputs: { web: OutputProfile; icue?: OutputProfile } };

function validProfile(x: unknown): OutputProfile | undefined {
	const o = x as Partial<OutputProfile> | null;
	if (!o || typeof o !== "object" || !o.layouts || typeof o.layouts !== "object") return undefined;
	const normal = validLayout(o.layouts.normal);
	if (!normal) return undefined;
	const out: OutputProfile = { modes: {}, layouts: { normal } };
	for (const m of MODES) {
		const mode = (o.modes as Record<string, unknown> | undefined)?.[m] as { auto?: unknown; off?: unknown } | undefined;
		const l = o.layouts[m];
		// On foot is on by default (built-in panels); "off" records that the user turned it off.
		if (m === "foot" && mode && mode.off === true && l === undefined) { out.modes.foot = { auto: false, off: true }; continue; }
		if (!mode || l === undefined) continue;
		const v = validLayout(l);
		if (!v) return undefined;
		out.modes[m] = { auto: mode.auto === true };
		out.layouts[m] = v;
	}
	return out;
}

function validObsTheme(t: unknown): ThemeChoice | undefined {
	if (t === undefined) return {};
	const l = validLayout({ v: 1, panels: [], theme: t });
	if (!l) return undefined;
	const { obs, obsAlt, when, from, to, look, frame, head, bg, num, icons } = l.theme ?? {};
	return { obs, obsAlt, when, from, to, look, frame, head, bg, num, icons };
}

/** Checks a store sent by the main page. Also accepts (and converts) a layout saved by version 0.17/0.18. */
export function validStore(x: unknown): DashboardStore | undefined {
	const o = x as { v?: number } | null;
	if (o && o.v === 1) {
		const l = validLayout(o);
		if (!l) return undefined;
		const t = l.theme ?? {};
		const dashTheme: ThemeChoice = { style: t.style, dash: t.dash, dashAlt: t.dashAlt, when: t.when, from: t.from, to: t.to };
		return { v: 2, icue: false, obs: { obs: t.obs, obsAlt: t.obsAlt, when: t.when, from: t.from, to: t.to }, outputs: { web: { modes: {}, layouts: { normal: { ...l, theme: dashTheme } } } } };
	}
	const s = x as Partial<DashboardStore> | null;
	if (!s || s.v !== 2 || !s.outputs || typeof s.outputs !== "object") return undefined;
	const web = validProfile(s.outputs.web);
	if (!web) return undefined;
	const obs = validObsTheme(s.obs);
	if (!obs) return undefined;
	const store: DashboardStore = { v: 2, icue: s.icue === true, obs, outputs: { web } };
	if (s.outputs.icue !== undefined) {
		const icue = validProfile(s.outputs.icue);
		if (!icue) return undefined;
		store.outputs.icue = icue;
	}
	return store;
}

/** decodeURIComponent that answers undefined for a malformed address instead of throwing (which would end the plugin). */
function safeDecode(s: string): string | undefined {
	try {
		return decodeURIComponent(s);
	} catch {
		return undefined;
	}
}

export const USER_PAGES = dataPath("pages");

const HOST_OK = /^(127\.0\.0\.1|localhost|\[::1\])(:(2943|2944))?$/i;

/** What the feed needs from the game actions (TriggerGameAction) for touch buttons. */
export type ActionsBridge = {
	state(): { connected: boolean; off: boolean; list: { name: string; holdable: boolean; available: boolean }[] };
	trigger(name: string, holdMs?: number): Promise<{ ok: true } | { ok: false; text: string; state: string; detail: string }>;
};

export class DashboardFeed {
	#server: http.Server | undefined;
	readonly #clients = new Set<http.ServerResponse>();
	/** Live-feed WebSocket clients (/ws). Same messages as /events, as JSON {event, data}. */
	readonly #ws = new Set<WsClient>();
	#lastSent = 0;
	#lastStats = 0;
	readonly session = new SessionTracker();
	#layout: DashboardStore | undefined;
	/** Game actions for the dashboard's touch buttons (set by the plugin). */
	actions?: ActionsBridge;
	/** Catalog names for actions (label lines and confirm flags), set by the plugin. */
	actionInfo?: (name: string) => { name: string; label: string; value: string; section: string; confirm: boolean } | undefined;
	#taps: number[] = [];
	/** FleetYards ship details (set by the plugin). */
	ships?: ShipCatalog;
	account?: FleetYardsAccount;
	#deaths?: DeathCounter;
	/** Death counter (set by the plugin); pushed to pages as "deaths" events. */
	set deaths(d: DeathCounter) {
		this.#deaths = d;
		d.on("change", (st) => this.#broadcast("deaths", { ...st, resetAfterMinutes: d.resetAfterMinutes }));
	}
	/** Voice settings for the main page (set by the plugin): read, save, test. */
	voiceApi?: { get(): Promise<unknown>; save(body: Record<string, unknown>): boolean; test(what: string): boolean };
	/** Called when the main page saves a layout (null: back to the default), so the plugin can keep it. */
	onLayoutSaved?: (store: DashboardStore | null) => void;

	constructor(
		private readonly hub: TelemetryHub,
		private readonly log: (level: "info" | "warn", msg: string) => void,
		private readonly overlayDir?: string,
	) {
		hub.on("status", (s) => this.#broadcast("status", s));
		this.session.on("event", (e) => {
			this.#broadcast("event", e);
			const d = this.session.landingDebug;
			if (e.type === "landed" && d) this.log("info", `landing: ${e.text}, sink ${d.sink.toFixed(2)} m/s at touchdown (fastest in the last 2.5 s: ${d.peak25.toFixed(2)}). Trace: ${d.trace}`);
		});
		this.session.on("ignoredLanding", (why: string) => this.log("info", `landing ignored (gear settling, not a real landing): ${why}`));
		this.session.on("stats", (st) => {
			const now = Date.now();
			if (now - this.#lastStats < 1000) return;
			this.#lastStats = now;
			this.#broadcast("stats", st);
		});
		hub.on("raw", (f) => this.#server && this.session.sample(f));
		hub.on("gameEvent", (t: string) => this.#server && this.session.gameEvent(t));
		hub.on("frame", (f) => {
			if (this.#server) this.session.update(f);
			const now = Date.now();
			if (now - this.#lastSent < 240) return;
			this.#lastSent = now;
			this.#broadcast("frame", f);
		});
	}

	/** The saved dashboard layout (from the plugin's settings), or undefined for the default. */
	setLayout(layout: unknown): void {
		this.#layout = validStore(layout);
	}

	setEnabled(on: boolean): void {
		if (on && !this.#server) this.#start();
		if (!on && this.#server) this.#stop();
	}

	#allowed(origin: string | undefined): string | undefined {
		if (origin === undefined) return undefined; // same-origin or a non-browser client
		// Pages served by SeatDeck itself (http 2943 / https 2944) only. Not "null": sandboxed iframes on any website send that.
		if (/^https?:\/\/(127\.0\.0\.1|localhost)(:(2943|2944))?$/i.test(origin)) return origin;
		return "";
	}

	#tls: https.Server | undefined;
	#tlsWanted = false;
	/** The main page asks to show the Windows "trust this certificate" prompt again (set by the plugin). */
	onTrustRequest?: () => void;
	#tlsCert: { key: string; cert: string } | undefined;

	/** The https copy of the feed (off by default). Only runs while the feed itself is on. */
	setHttps(on: boolean, cert?: { key: string; cert: string }): void {
		this.#tlsWanted = on;
		if (cert) this.#tlsCert = cert;
		if (on && this.#server && !this.#tls) this.#startTls();
		if (!on && this.#tls) this.#stopTls();
	}

	get httpsPort(): number | undefined {
		return this.#tls ? FEED_TLS_PORT : undefined;
	}

	#startTls(): void {
		if (!this.#tlsCert) return;
		const server = https.createServer({ key: this.#tlsCert.key, cert: this.#tlsCert.cert }, (req, res) => this.#handle(req, res));
		server.on("error", (err) => {
			this.log("warn", `dashboard https: ${String(err)}`);
			this.#tls = undefined;
		});
		server.on("upgrade", (req, socket) => this.#upgrade(req, socket));
		server.listen(FEED_TLS_PORT, "127.0.0.1", () => this.log("info", `dashboard feed also on https://localhost:${FEED_TLS_PORT}/`));
		this.#tls = server;
	}

	#stopTls(): void {
		this.#tls?.closeAllConnections?.();
		this.#tls?.close();
		this.#tls = undefined;
		this.log("info", "dashboard https off");
	}

	#start(): void {
		const server = http.createServer((req, res) => this.#handle(req, res));
		server.on("error", (err) => {
			const inUse = (err as NodeJS.ErrnoException).code === "EADDRINUSE";
			this.log("warn", inUse ? `dashboard feed: port ${FEED_PORT} is already in use by another program.` : `dashboard feed: ${String(err)}`);
			this.#server = undefined;
		});
		server.on("upgrade", (req, socket) => this.#upgrade(req, socket));
		server.listen(FEED_PORT, "127.0.0.1", () => this.log("info", `dashboard feed on http://127.0.0.1:${FEED_PORT}/events`));
		this.#server = server;
		if (this.#tlsWanted) this.#startTls();
		// Keeps idle connections alive through proxies/timeouts.
		const ping = setInterval(() => this.#write(": ping\n\n"), 15000);
		ping.unref();
		server.on("close", () => clearInterval(ping));
	}

	/** The live feed over WebSocket (/ws): same checks as /events, then the same opening messages. */
	#upgrade(req: http.IncomingMessage, socket: Duplex): void {
		// Browsers always send Origin on a WebSocket; only SeatDeck's own pages may connect.
		if (!HOST_OK.test(String(req.headers.host ?? "")) || req.url !== "/ws" || !this.#allowed(req.headers.origin)) {
			socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
			return;
		}
		const c = acceptWs(req, socket);
		if (!c) return;
		const send = (event: string, data: unknown) => c.send(JSON.stringify({ event, data }));
		send("status", this.hub.status);
		if (this.hub.latest) send("frame", this.hub.latest);
		send("stats", this.session.stats);
		if (this.#deaths) send("deaths", { ...this.#deaths.state, resetAfterMinutes: this.#deaths.resetAfterMinutes });
		send("voice", { target: this.#voiceTarget });
		this.#ws.add(c);
		c.onclose = () => this.#ws.delete(c);
	}

	#handle(req: http.IncomingMessage, res: http.ServerResponse): void {
		{
			// DNS rebinding guard: a website that points its own name at 127.0.0.1 still sends its name as Host.
			if (!HOST_OK.test(String(req.headers.host ?? ""))) {
				res.writeHead(421).end();
				return;
			}
			const allow = this.#allowed(req.headers.origin);
			if (allow === "") {
				res.writeHead(403).end();
				return;
			}
			const cors = allow ? { "Access-Control-Allow-Origin": allow } : {};
			if (req.url === "/events") {
				res.writeHead(200, { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
				res.write(`event: status\ndata: ${JSON.stringify(this.hub.status)}\n\n`);
				if (this.hub.latest) res.write(`event: frame\ndata: ${JSON.stringify(this.hub.latest)}\n\n`);
				res.write(`event: stats\ndata: ${JSON.stringify(this.session.stats)}\n\n`);
				if (this.#deaths) res.write(`event: deaths\ndata: ${JSON.stringify({ ...this.#deaths.state, resetAfterMinutes: this.#deaths.resetAfterMinutes })}\n\n`);
				this.#clients.add(res);
				req.on("close", () => this.#clients.delete(res));
				return;
			}
			if (req.url === "/session/reset" && req.method === "POST") {
				this.session.reset();
				this.#broadcast("stats", this.session.stats);
				res.writeHead(204, cors).end();
				return;
			}
			if (req.url === "/voicecfg" && req.method === "GET" && this.voiceApi) {
				void this.voiceApi.get().then(
					(data) => res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-cache" }).end(JSON.stringify(data)),
					() => res.writeHead(500, cors).end(),
				);
				return;
			}
			if ((req.url === "/voicecfg" || req.url === "/voicecfg/test") && req.method === "POST" && this.voiceApi) {
				// JSON only, from this PC's pages only (checked above), like /layout.
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				let body = "";
				req.on("data", (c: Buffer) => {
					body += c;
					if (body.length > 8192) req.destroy();
				});
				req.on("end", () => {
					let parsed: Record<string, unknown>;
					try {
						parsed = JSON.parse(body);
					} catch {
						return void res.writeHead(400, cors).end();
					}
					if (!parsed || typeof parsed !== "object") return void res.writeHead(400, cors).end();
					const ok = req.url === "/voicecfg/test" ? this.voiceApi!.test(String(parsed.what ?? "")) : this.voiceApi!.save(parsed);
					res.writeHead(ok ? 204 : 409, cors).end();
				});
				return;
			}
			if (req.url === "/layout" && req.method === "GET") {
				res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-cache" }).end(JSON.stringify({ store: this.#layout ?? null }));
				return;
			}
			if (req.url === "/layout" && req.method === "POST") {
				// JSON only (a plain form post from another site can't send it), from this PC's pages only (checked above).
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				let body = "";
				req.on("data", (c: Buffer) => {
					body += c;
					if (body.length > 131_072) req.destroy();
				});
				req.on("end", () => {
					let parsed: unknown;
					try {
						parsed = JSON.parse(body);
					} catch {
						return void res.writeHead(400, cors).end();
					}
					const reset = (parsed as { reset?: boolean } | null)?.reset === true;
					const layout = reset ? undefined : validStore(parsed);
					if (!reset && !layout) return void res.writeHead(400, cors).end();
					this.#layout = layout;
					this.onLayoutSaved?.(layout ?? null);
					this.#broadcast("layout", { layout: layout ?? null });
					this.log("info", `dashboard layouts ${layout ? `saved (${layout.icue ? "web + iCUE" : "web"})` : "reset to default"}`);
					res.writeHead(204, cors).end();
				});
				return;
			}
			if (req.url === "/actions" && req.method === "GET") {
				const st = this.actions?.state() ?? { connected: false, off: false, list: [] };
				res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-cache" }).end(
					JSON.stringify({ connected: st.connected, off: st.off, actions: st.list.map((a) => ({ ...(this.actionInfo?.(a.name) ?? {}), action: a.name, hold: a.holdable, available: a.available })) }),
				);
				return;
			}
			if (req.url === "/trigger" && req.method === "POST") {
				// One action per tap on a dashboard button, from pages on this PC only (origin checked above). JSON only.
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				let body = "";
				req.on("data", (c: Buffer) => {
					body += c;
					if (body.length > 1024) req.destroy();
				});
				req.on("end", async () => {
					let msg: { action?: unknown; holdMs?: unknown };
					try {
						msg = JSON.parse(body);
					} catch {
						return void res.writeHead(400, cors).end();
					}
					const name = typeof msg.action === "string" && ACTION_NAME.test(msg.action) ? msg.action : undefined;
					const holdMs = typeof msg.holdMs === "number" && msg.holdMs > 0 ? Math.min(10_000, Math.round(msg.holdMs)) : undefined;
					if (!name || !this.actions) return void res.writeHead(400, cors).end();
					// At most 5 taps a second: a person tapping, never a script firing actions.
					const now = Date.now();
					this.#taps = this.#taps.filter((t) => now - t < 1000);
					if (this.#taps.length >= 5) return void res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify({ ok: false, text: "WAIT", state: "warn" }));
					this.#taps.push(now);
					const out = await this.actions.trigger(name, holdMs);
					this.log("info", `dashboard tap: ${name}${holdMs ? ` (${holdMs} ms)` : ""} -> ${out.ok ? "ok" : out.text}`);
					res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify(out.ok ? { ok: true } : { ok: false, text: out.text, state: out.state }));
				});
				return;
			}
			if (req.url === "/deaths/reset" && req.method === "POST") {
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				this.#deaths?.reset("user");
				return void res.writeHead(204, cors).end();
			}
			if (req.url === "/fleetyards" && req.method === "GET") {
				res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-cache" }).end(JSON.stringify({ ...(this.ships?.status() ?? { enabled: false }), account: this.account?.status() ?? null }));
				return;
			}
			// Sign in with FleetYards: a top-level navigation from SeatDeck's main page to FleetYards and back.
			if (req.method === "GET" && req.url === "/fleetyards/login") {
				if (!this.account) return void res.writeHead(404, cors).end();
				return void res.writeHead(302, { Location: this.account.loginUrl(), "Cache-Control": "no-store" }).end();
			}
			if (req.method === "GET" && req.url?.startsWith("/fleetyards/callback")) {
				if (!this.account) return void res.writeHead(404, cors).end();
				const q = new URLSearchParams(req.url.split("?")[1] ?? "");
				void this.account.callback(q).then((err) => {
					const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
					const body = err ? `<h1>Not signed in</h1><p>${esc(err)}</p>` : `<h1>Signed in to FleetYards</h1><p>SeatDeck is reading your hangar and fleets. You can close this tab.</p>`;
					res.writeHead(err ? 400 : 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }).end(
						`<!DOCTYPE html><html><head><meta charset="utf-8"><title>SeatDeck · FleetYards</title><style>body{background:#0b0f13;color:#dfe8ef;font:16px system-ui,sans-serif;padding:40px}a{color:#4fc3f7}</style></head><body>${body}<p><a href="/">Back to SeatDeck</a></p></body></html>`,
					);
				});
				return;
			}
			if (req.method === "POST" && (req.url === "/fleetyards/signout" || req.url === "/fleetyards/account/refresh")) {
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				if (!this.account) return void res.writeHead(404, cors).end();
				if (req.url.endsWith("/signout")) void this.account.signOut();
				else void this.account.refresh();
				return void res.writeHead(202, cors).end();
			}
			if (req.method === "POST" && (req.url === "/fleetyards/images/download" || req.url === "/fleetyards/images/delete" || req.url === "/fleetyards/refresh")) {
				// From pages on this PC only (origin checked above); JSON only, so a plain form on another site can't trigger it.
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				if (!this.ships?.enabled) return void res.writeHead(409, cors).end();
				if (req.url.endsWith("/download")) void this.ships.downloadImages();
				else if (req.url.endsWith("/delete")) void this.ships.deleteImages();
				else void this.ships.refresh();
				return void res.writeHead(202, cors).end();
			}
			if (req.method === "GET" && req.url?.startsWith("/ship-image/")) {
				const sc = safeDecode(req.url.slice(12).split("?")[0] ?? "");
				if (sc === undefined) return void res.writeHead(400, cors).end();
				const file = this.ships?.imagePath(sc);
				if (!file) return void res.writeHead(404, cors).end();
				void (async () => {
					try {
						const [body, type] = await Promise.all([readFile(file), this.ships!.imageType(sc)]);
						res.writeHead(200, { ...cors, "Content-Type": /^image\/(webp|png|jpeg|gif)$/.test(type) ? type : "image/webp", "Cache-Control": "max-age=86400" }).end(body);
					} catch {
						res.writeHead(404, cors).end();
					}
				})();
				return;
			}
			if (req.url === "/https/trust" && req.method === "POST") {
				if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) return void res.writeHead(415, cors).end();
				if (!this.onTrustRequest || !this.#tls) return void res.writeHead(409, cors).end();
				this.onTrustRequest();
				return void res.writeHead(202, cors).end();
			}
			if (req.url === "/info") {
				res.writeHead(200, { ...cors, "Content-Type": "application/json", "Cache-Control": "no-cache" }).end(JSON.stringify({ http: FEED_PORT, https: this.httpsPort ?? null }));
				return;
			}
			if (req.url === "/status") {
				res.writeHead(200, { ...cors, "Content-Type": "application/json" }).end(JSON.stringify(this.hub.status));
				return;
			}
			if (this.overlayDir && req.method === "GET") return void this.#serveFile(req.url ?? "/", res);
			res.writeHead(404, cors).end();
		}
	}

	/** Static files from the overlay folder only (no paths outside it). */
	async #serveFile(url: string, res: http.ServerResponse): Promise<void> {
		const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav" };
		let rel = safeDecode(url.split("?")[0] ?? "/");
		if (rel === undefined) return void res.writeHead(400).end();
		if (rel === "/" || rel === "/overlay" || rel === "/overlay/") rel = "/index.html";
		// Your own pages (for example a personal Xeneon Edge page): put them in %APPDATA%\SeatDeck\pages, open /my/<file>.
		let root = path.resolve(this.overlayDir!);
		// SeatDeck's voice clips, for landing calls spoken by a dashboard page.
		if (rel.startsWith("/voice/")) {
			root = path.resolve(this.overlayDir!, "..", "sounds", "voice");
			rel = rel.slice(6);
		} else if (rel === "/my" || rel.startsWith("/my/")) {
			root = path.resolve(USER_PAGES);
			rel = rel.slice(3) || "/index.html";
			if (rel === "/") rel = "/index.html";
		}
		const file = path.resolve(root, "." + rel);
		const type = TYPES[path.extname(file).toLowerCase()];
		if (!file.startsWith(root + path.sep) || !type) return void res.writeHead(404).end();
		try {
			const body = await readFile(file);
			res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }).end(body);
		} catch {
			res.writeHead(404).end();
		}
	}

	#stop(): void {
		for (const c of this.#clients) c.end();
		this.#clients.clear();
		for (const c of this.#ws) c.close();
		this.#ws.clear();
		this.#server?.close();
		this.#server = undefined;
		if (this.#tls) this.#stopTls();
		this.log("info", "dashboard feed off");
	}

	#voiceTarget: "off" | "plugin" | "web" = "off";
	/** Which dashboard speaks landing calls (Telemetry Link settings); that page shows its speaker button. */
	setVoiceTarget(t: "off" | "plugin" | "web"): void {
		if (t === this.#voiceTarget) return;
		this.#voiceTarget = t;
		this.#broadcast("voice", { target: t });
	}

	/** Sends a voice clip to the dashboard pages; only the page for `target` (web or icue) plays it. */
	say(data: { url: string; phrase: string; target: "web"; volume: number }): void {
		this.#broadcast("say", data);
	}

	/** Whether any dashboard page is connected to the live feed. */
	get pages(): number {
		return this.#ws.size + this.#clients.size;
	}

	#broadcast(event: string, data: unknown): void {
		if (!this.#clients.size && !this.#ws.size) return;
		const json = JSON.stringify(data);
		if (this.#clients.size) this.#write(`event: ${event}\ndata: ${json}\n\n`);
		if (this.#ws.size) {
			const msg = `{"event":${JSON.stringify(event)},"data":${json}}`;
			for (const c of this.#ws) c.send(msg);
		}
	}

	#write(chunk: string): void {
		for (const c of this.#clients) c.write(chunk);
	}
}
