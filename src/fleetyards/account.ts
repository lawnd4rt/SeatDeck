import { createHash, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPath } from "../datadir";
import { FLEETYARDS_CLIENT_ID, FLEETYARDS_SCOPES } from "./oauth-config";

/**
 * Sign in with FleetYards (OAuth 2 authorization code + PKCE, public client: no secret), then read the user's own
 * profile, hangar and fleets from api.fleetyards.net. Optional and off until the user signs in.
 *
 * Privacy: SeatDeck only READS from FleetYards. The whole hangar is downloaded and matched to the ship you fly on
 * this PC; nothing from the game (ship, location, telemetry) is ever sent to FleetYards. Sign out deletes the
 * tokens and the cached account data.
 */
type Log = (level: "info" | "warn" | "error", msg: string) => void;

const AUTHORIZE = "https://fleetyards.net/oauth/authorize";
const TOKEN = "https://fleetyards.net/oauth/token";
const REVOKE = "https://fleetyards.net/oauth/revoke";
const API = "https://api.fleetyards.net/v1";
/** Must be listed as a Redirect URI in the FleetYards app settings. */
export const FY_REDIRECT = "http://127.0.0.1:2943/fleetyards/callback";
const REFRESH_EVERY = 30 * 60_000;

type Tokens = { access: string; refresh?: string; expiresAt: number; scope?: string };
export type HangarShip = { name?: string; serial?: string; flagship: boolean; loaner: boolean; wanted: boolean; model: string; sc?: string; maker?: string };
export type AccountData = { username: string; displayName?: string; rsiHandle?: string; ships: HangarShip[]; wishlist: number; fleets: { name: string; slug: string; sid?: string }[]; fetchedAt: number };

const s = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const b64url = (buf: Buffer): string => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export class FleetYardsAccount extends EventEmitter {
	#tokens: Tokens | undefined;
	#data: AccountData | undefined;
	#pending = new Map<string, { verifier: string; at: number }>();
	#timer: NodeJS.Timeout | undefined;
	#busy: Promise<void> | undefined;
	error: string | undefined;
	readonly #dir = dataPath("fleetyards");
	readonly #tokenFile = path.join(this.#dir, "account-token.json");
	readonly #dataFile = path.join(this.#dir, "account.json");

	constructor(private readonly version: string, private readonly log: Log) {
		super();
	}

	/** Loads saved tokens and account data, and starts the periodic refresh if signed in. */
	async load(): Promise<void> {
		try {
			this.#tokens = JSON.parse(await readFile(this.#tokenFile, "utf8"));
		} catch {
			this.#tokens = undefined;
		}
		try {
			this.#data = JSON.parse(await readFile(this.#dataFile, "utf8"));
		} catch {
			this.#data = undefined;
		}
		if (this.#tokens) {
			this.#schedule();
			if (!this.#data || Date.now() - this.#data.fetchedAt > REFRESH_EVERY) void this.refresh();
		}
	}

	get signedIn(): boolean {
		return !!this.#tokens;
	}
	get data(): AccountData | undefined {
		return this.#tokens ? this.#data : undefined;
	}

	status() {
		const d = this.data;
		return { signedIn: this.signedIn, username: d?.username ?? null, ships: d ? d.ships.filter((x) => !x.wanted).length : null, fleets: d?.fleets.length ?? null, fetchedAt: d?.fetchedAt ?? null, error: this.error ?? null, redirect: FY_REDIRECT };
	}

	/** The FleetYards sign-in page address for a new sign-in (PKCE verifier and state kept here for 10 minutes). */
	loginUrl(): string {
		const now = Date.now();
		for (const [k, v] of this.#pending) if (now - v.at > 600_000) this.#pending.delete(k);
		const verifier = b64url(randomBytes(48));
		const state = b64url(randomBytes(24));
		this.#pending.set(state, { verifier, at: now });
		const q = new URLSearchParams({
			response_type: "code",
			client_id: FLEETYARDS_CLIENT_ID,
			redirect_uri: FY_REDIRECT,
			scope: FLEETYARDS_SCOPES.join(" "),
			state,
			code_challenge: b64url(createHash("sha256").update(verifier).digest()),
			code_challenge_method: "S256",
		});
		return `${AUTHORIZE}?${q}`;
	}

	/** Finishes a sign-in from the callback's query. Returns an error message for the page, or undefined on success. */
	async callback(query: URLSearchParams): Promise<string | undefined> {
		const err = query.get("error");
		if (err) return err === "access_denied" ? "Sign-in was cancelled." : `FleetYards said: ${query.get("error_description") ?? err}`;
		const state = query.get("state") ?? "";
		const p = this.#pending.get(state);
		if (!p) return "This sign-in link has expired or was already used. Start again from SeatDeck's main page.";
		this.#pending.delete(state);
		const code = query.get("code");
		if (!code) return "FleetYards didn't send a sign-in code.";
		try {
			await this.#token({ grant_type: "authorization_code", code, redirect_uri: FY_REDIRECT, client_id: FLEETYARDS_CLIENT_ID, code_verifier: p.verifier });
		} catch (e) {
			this.log("warn", `fleetyards account: sign-in failed: ${String(e)}`);
			return "FleetYards refused the sign-in. Try again in a minute.";
		}
		this.log("info", "fleetyards account: signed in");
		this.#schedule();
		await this.refresh();
		return undefined;
	}

	async signOut(): Promise<void> {
		const t = this.#tokens;
		this.#tokens = undefined;
		this.#data = undefined;
		this.error = undefined;
		clearInterval(this.#timer);
		await Promise.all([rm(this.#tokenFile, { force: true }), rm(this.#dataFile, { force: true })]);
		if (t) {
			// Best effort: ask FleetYards to forget the token too.
			try {
				await fetch(REVOKE, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t.refresh ?? t.access, client_id: FLEETYARDS_CLIENT_ID }) });
			} catch {
				/* offline: the local copy is gone anyway */
			}
		}
		this.log("info", "fleetyards account: signed out");
		this.emit("changed");
	}

	/** Reads profile, hangar and fleets. One run at a time. */
	refresh(): Promise<void> {
		if (!this.#tokens) return Promise.resolve();
		this.#busy ??= this.#refresh().finally(() => (this.#busy = undefined));
		return this.#busy;
	}

	async #refresh(): Promise<void> {
		try {
			const me = await this.#get("/users/me");
			const ships: HangarShip[] = [];
			for (let page = 1; page <= 20; page++) {
				const h = await this.#get(`/hangar?perPage=240&page=${page}`);
				for (const v of Array.isArray(h?.items) ? h.items : []) {
					ships.push({
						name: v.nameVisible === false ? undefined : s(v.name),
						serial: s(v.serial),
						flagship: v.flagship === true,
						loaner: v.loaner === true,
						wanted: v.wanted === true,
						model: s(v.model?.name) ?? "?",
						sc: s(v.model?.scIdentifier)?.toLowerCase(),
						maker: s(v.model?.manufacturer?.name),
					});
				}
				const pg = h?.meta?.pagination;
				if (!pg || page >= Number(pg.totalPages ?? 1)) break;
			}
			let fleets: AccountData["fleets"] = [];
			try {
				const list = await this.#get("/fleets/my");
				fleets = (Array.isArray(list) ? list : []).map((f: any) => ({ name: s(f.name) ?? "?", slug: s(f.slug) ?? "", sid: s(f.rsiSid) ?? s(f.fid) }));
			} catch (e) {
				this.log("warn", `fleetyards account: fleets: ${String(e)}`);
			}
			this.#data = {
				username: s(me?.username) ?? "?",
				displayName: s(me?.displayName),
				rsiHandle: s(me?.rsiHandle),
				ships: ships.filter((x) => !x.wanted),
				wishlist: ships.filter((x) => x.wanted).length,
				fleets,
				fetchedAt: Date.now(),
			};
			this.error = undefined;
			await mkdir(this.#dir, { recursive: true });
			await writeFile(this.#dataFile, JSON.stringify(this.#data));
			this.log("info", `fleetyards account: ${this.#data.ships.length} ships, ${fleets.length} fleets`);
		} catch (e) {
			this.error = String(e instanceof Error ? e.message : e);
			this.log("warn", `fleetyards account: refresh failed: ${this.error}`);
		}
		this.emit("changed");
	}

	/** The hangar ship matching the ship you're in (flagship first), from the game's vehicle class name. */
	match(className: unknown): HangarShip | undefined {
		const d = this.data;
		const sc = typeof className === "string" ? className.toLowerCase() : "";
		if (!d || !sc) return undefined;
		const hits = d.ships.filter((x) => x.sc && (sc === x.sc || sc.startsWith(`${x.sc}_`)));
		if (!hits.length) return undefined;
		const best = Math.max(...hits.map((x) => x.sc!.length));
		const exact = hits.filter((x) => x.sc!.length === best);
		return exact.find((x) => x.flagship) ?? exact.find((x) => !x.loaner) ?? exact[0];
	}

	#schedule(): void {
		clearInterval(this.#timer);
		this.#timer = setInterval(() => void this.refresh(), REFRESH_EVERY);
		this.#timer.unref?.();
	}

	async #token(body: Record<string, string>): Promise<void> {
		const res = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": `SeatDeck/${this.version}` }, body: new URLSearchParams(body) });
		if (!res.ok) throw new Error(`token ${res.status}`);
		const j: any = await res.json();
		if (!s(j.access_token)) throw new Error("no access token");
		this.#tokens = { access: j.access_token, refresh: s(j.refresh_token) ?? this.#tokens?.refresh, expiresAt: Date.now() + (Number(j.expires_in) || 7200) * 1000, scope: s(j.scope) };
		await mkdir(this.#dir, { recursive: true });
		await writeFile(this.#tokenFile, JSON.stringify(this.#tokens), { mode: 0o600 });
	}

	async #accessToken(force = false): Promise<string> {
		const t = this.#tokens;
		if (!t) throw new Error("not signed in");
		if (!force && Date.now() < t.expiresAt - 60_000) return t.access;
		if (!t.refresh) throw new Error("sign-in expired; sign in again");
		try {
			await this.#token({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: FLEETYARDS_CLIENT_ID });
		} catch (e) {
			// The refresh token is no longer valid: treat as signed out so the page offers sign-in again.
			this.#tokens = undefined;
			await rm(this.#tokenFile, { force: true });
			throw new Error("sign-in expired; sign in again");
		}
		return this.#tokens!.access;
	}

	async #get(p: string): Promise<any> {
		for (const force of [false, true]) {
			const res = await fetch(`${API}${p}`, { headers: { Accept: "application/json", Authorization: `Bearer ${await this.#accessToken(force)}`, "User-Agent": `SeatDeck/${this.version}` } });
			if (res.status === 401 && !force) continue;
			if (!res.ok) throw new Error(`${p.split("?")[0]} ${res.status}`);
			return res.json();
		}
	}
}
