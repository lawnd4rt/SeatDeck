/**
 * The one connection to the game. Star Citizen 5.0 hosts a local gRPC server on 127.0.0.1:2942
 * once Game Telemetry is turned on in Options > Comms, FOIP, VR & Head Tracking. Every call sends
 * the passphrase as "authorization: Bearer <passphrase>". The protocol comes from the official
 * proto files in the plugin's proto folder (Star Citizen SDK). The hub reconnects when anything
 * drops, and also carries the game-action calls (ListTriggerableActions, TriggerGameAction).
 */
import { EventEmitter } from "node:events";
import net from "node:net";
import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import protobuf from "protobufjs";
import fs from "node:fs";
import { activeChannel, type GameChannel } from "./game-folder";
import type { PassphraseSource } from "./passphrase";

export type LinkState =
	| "setup" // Star Citizen folder not set, or no game found under it
	| "no-game" // the game is not running
	| "api-off" // game running, but Game Telemetry is off (nothing listening)
	| "no-pass" // the game has no passphrase yet, or none could be found
	| "bad-pass" // the passphrase was refused
	| "throttled" // too many wrong passphrases: the game refuses every call for about a second
	| "unsupported" // server answered but has no telemetry service
	| "waiting" // stream open, no player yet (menus, loading)
	| "live" // a player exists and frames are arriving
	| "error";

export type LinkStatus = { state: LinkState; channel?: string; detail?: string };

/** A decoded TelemetryStreamResponse, as a plain object. */
export type Frame = Record<string, any>;

export type TriggerResult = { status: string; message: string };
export type TriggerableAction = { action_name: string; category: string; holdable: boolean };

export type HubOptions = {
	host?: string;
	port?: number;
	/** Folder holding sc/game/telemetry/v1/api.proto and types.proto. */
	protoDir: string;
	passphrase: PassphraseSource;
	/** Minimum time between "frame" events, in milliseconds. */
	frameIntervalMs?: number;
	log?: (level: "info" | "warn" | "error", msg: string) => void;
	/** A Game.log written within this window means the game is probably running. */
	recentLogMs?: number;
};

const SERVICE = "sc.game.telemetry.v1.GameTelemetryService";

/** Reads a dotted path such as "vehicle.state.flight.instruments.speed" from a frame. */
export function pick(frame: Frame | undefined, dotted: string): any {
	let cur: any = frame;
	for (const key of dotted.split(".")) {
		if (cur == null) return undefined;
		cur = cur[key];
	}
	return cur;
}

export class TelemetryHub extends EventEmitter {
	/** Adds SeatDeck's own derived data to each frame (FleetYards ship details); never sent anywhere off this PC. */
	enrich?: (frame: Frame) => void;
	readonly #host: string;
	readonly #port: number;
	readonly #opts: HubOptions;
	#status: LinkStatus = { state: "setup" };
	#latest: Frame | undefined;
	#running = false;
	#call: grpc.ClientReadableStream<Frame> | undefined;
	#client: grpc.Client | undefined;
	#timer: NodeJS.Timeout | undefined;
	#lastEmit = 0;
	#pendingEmit: NodeJS.Timeout | undefined;
	#folder = "";
	#game: GameChannel | undefined;
	#serviceCtor: grpc.ServiceClientConstructor | undefined;

	constructor(opts: HubOptions) {
		super();
		this.setMaxListeners(50); // every key type, the dashboard feed and other features listen for status and frames
		this.#opts = opts;
		this.#host = opts.host ?? "127.0.0.1";
		this.#port = opts.port ?? 2942;
		// A new passphrase (Regenerate in the game, or one pasted in the settings): reconnect now.
		opts.passphrase.on("change", () => {
			if (!this.#running) return;
			this.#closeStream();
			this.#schedule(300);
		});
	}

	get status(): LinkStatus {
		return this.#status;
	}

	/** Most recent frame, or undefined when not connected. */
	get latest(): Frame | undefined {
		return this.#latest;
	}

	/** Sets the Star Citizen install folder and reconnects. */
	setGameFolder(folder: string | undefined): void {
		const next = (folder ?? "").trim();
		if (next === this.#folder) return;
		this.#folder = next;
		this.#log("info", `game folder: ${next || "(not set)"}`);
		if (this.#running) {
			this.#closeStream();
			this.#schedule(0);
		}
	}

	start(): void {
		if (this.#running) return;
		this.#running = true;
		void this.#tick();
	}

	stop(): void {
		this.#running = false;
		clearTimeout(this.#timer);
		this.#closeStream();
	}

	/** Lists the actions the game lets apps trigger (empty when Game Telemetry Actions is off). */
	listActions(): Promise<TriggerableAction[]> {
		return new Promise((resolve, reject) => {
			const client = this.#client as any;
			if (!client) return reject(new Error("not connected"));
			client.ListTriggerableActions({}, this.#metadata(), { deadline: Date.now() + 3000 }, (err: grpc.ServiceError | null, res: any) => {
				if (err) return reject(err);
				resolve(Array.isArray(res?.actions) ? res.actions : []);
			});
		});
	}

	/** Triggers one game action by name; hold_ms for holdable actions (the game clamps it to 10 s). */
	trigger(actionName: string, holdMs?: number): Promise<TriggerResult> {
		return new Promise((resolve, reject) => {
			const client = this.#client as any;
			if (!client) return reject(new Error("not connected"));
			const req: Record<string, unknown> = { action_name: actionName };
			if (holdMs && holdMs > 0) req.hold_ms = Math.min(10_000, Math.round(holdMs));
			client.TriggerGameAction(req, this.#metadata(), { deadline: Date.now() + 3000 }, (err: grpc.ServiceError | null, res: any) => {
				if (err) return reject(err);
				resolve({ status: String(res?.status ?? "TRIGGER_GAME_ACTION_STATUS_UNSPECIFIED"), message: String(res?.message ?? "") });
			});
		});
	}

	#log(level: "info" | "warn" | "error", msg: string): void {
		this.#opts.log?.(level, msg);
	}

	#metadata(): grpc.Metadata {
		const md = new grpc.Metadata();
		const pass = this.#opts.passphrase.passphrase;
		if (pass) md.set("authorization", `Bearer ${pass}`);
		return md;
	}

	#setStatus(status: LinkStatus): void {
		const prev = this.#status;
		if (prev.state === status.state && prev.channel === status.channel && prev.detail === status.detail) return;
		this.#status = status;
		this.#log("info", `link: ${status.state}${status.channel ? ` (${status.channel})` : ""}${status.detail ? ` - ${status.detail}` : ""}`);
		if (status.state !== "live" && status.state !== "waiting") this.#latest = undefined;
		this.emit("status", status);
	}

	#schedule(ms: number): void {
		clearTimeout(this.#timer);
		if (this.#running) this.#timer = setTimeout(() => void this.#tick(), ms);
	}

	#portOpen(): Promise<boolean> {
		return new Promise((resolve) => {
			const sock = net.connect({ host: this.#host, port: this.#port });
			const done = (ok: boolean) => {
				sock.destroy();
				resolve(ok);
			};
			sock.setTimeout(1000, () => done(false));
			sock.once("connect", () => done(true));
			sock.once("error", () => done(false));
		});
	}

	#loadService(): grpc.ServiceClientConstructor {
		if (this.#serviceCtor) return this.#serviceCtor;
		// protobufjs finds "fs" with a dynamic require that the bundler removes: hand it over.
		const util = (protobuf as any).util;
		if (util && !util.fs) util.fs = fs;
		const def = protoLoader.loadSync(path.join(this.#opts.protoDir, "sc", "game", "telemetry", "v1", "api.proto"), {
			includeDirs: [this.#opts.protoDir],
			keepCase: true,
			longs: String,
			enums: String,
			defaults: true,
			oneofs: true,
		});
		const pkg = grpc.loadPackageDefinition(def) as any;
		const ctor = pick(pkg, SERVICE) as grpc.ServiceClientConstructor | undefined;
		if (typeof ctor !== "function") throw new Error(`${SERVICE} not in the proto files`);
		this.#serviceCtor = ctor;
		return ctor;
	}

	/** One pass of the connect loop. */
	async #tick(): Promise<void> {
		if (!this.#running || this.#call) return;
		try {
			const game = this.#folder ? activeChannel(this.#folder) : undefined;
			this.#game = game;
			this.#opts.passphrase.setChannelDir(game?.dir);
			if (!game) {
				this.#setStatus({ state: "setup", detail: this.#folder ? `no game under ${this.#folder}` : "folder not set" });
				return this.#schedule(5000);
			}

			if (!(await this.#portOpen())) {
				const recent = Date.now() - game.logMtimeMs < (this.#opts.recentLogMs ?? 120_000);
				this.#setStatus(recent ? { state: "api-off", channel: game.channel } : { state: "no-game" });
				return this.#schedule(3000);
			}

			this.#opts.passphrase.refresh();
			if (!this.#opts.passphrase.passphrase) {
				this.#setStatus({ state: "no-pass", channel: game.channel, detail: "no passphrase in the game's options and none pasted" });
				return this.#schedule(3000);
			}

			this.#openStream(game, this.#loadService());
		} catch (err) {
			this.#setStatus({ state: "error", detail: String(err) });
			this.#schedule(5000);
		}
	}

	/**
	 * The game sends the tracked contract's details once per revision (one frame), then leaves them out.
	 * Frames are throttled and pages join late, so keep the last details and put them back into every frame
	 * of the same revision.
	 */
	#contract: { revision: unknown; details: unknown } | undefined;
	#keepContract(frame: Frame): void {
		const tc = (frame as any)?.actor?.state?.tracked_contract;
		if (!tc) {
			if ((frame as any)?.actor) this.#contract = undefined; // not tracking anything (any more)
			return;
		}
		if (tc.details) this.#contract = { revision: tc.revision, details: tc.details };
		else if (this.#contract && this.#contract.revision === tc.revision) tc.details = this.#contract.details;
	}

	#openStream(game: GameChannel, Ctor: grpc.ServiceClientConstructor): void {
		const client = new Ctor(`${this.#host}:${this.#port}`, grpc.credentials.createInsecure());
		const call = (client as any).TelemetryStream({}, this.#metadata()) as grpc.ClientReadableStream<Frame>;
		this.#client = client;
		this.#call = call;

		call.on("data", (frame: Frame) => {
			this.#keepContract(frame);
			this.#latest = frame;
			this.enrich?.(frame);
			const player = frame?.actor != null;
			// Unthrottled, for listeners that must see every frame (landing sink rate, one-off game events).
			this.emit("raw", frame);
			const events = (frame as any)?.events?.events;
			if (Array.isArray(events)) for (const e of events) if (e?.type) this.emit("gameEvent", String(e.type));
			if (player && this.#status.state !== "live") this.#setStatus({ state: "live", channel: game.channel });
			else if (!player) this.#setStatus({ state: "waiting", channel: game.channel, detail: String(pick(frame, "game.state") ?? "").replace("GAME_STATE_", "").toLowerCase() || undefined });
			this.#emitFrameThrottled();
		});
		const finish = (state: LinkState, detail?: string, retryMs = 3000) => {
			if (this.#call !== call) return;
			this.#closeStream();
			this.#setStatus({ state, channel: game.channel, detail });
			this.#schedule(retryMs);
		};
		call.on("error", (err: grpc.ServiceError) => {
			if (err.code === grpc.status.CANCELLED) return;
			switch (err.code) {
				case grpc.status.UNAUTHENTICATED:
					// Wrong or old passphrase (Regenerate closes open streams this way). Read the game's file
					// again: if it changed, the "change" event reconnects. Otherwise wait for a new one.
					if (this.#opts.passphrase.refresh(true)) return finish("waiting", "new passphrase", 300);
					return finish("bad-pass", "passphrase refused", 30_000);
				case grpc.status.RESOURCE_EXHAUSTED:
					return finish("throttled", "too many wrong passphrases", 2000);
				case grpc.status.UNIMPLEMENTED:
					return finish("unsupported", err.details, 15000);
				case grpc.status.UNAVAILABLE:
					if (/passphrase/i.test(err.details ?? "")) return finish("no-pass", "the game has no passphrase yet", 3000);
					return finish("api-off", err.details);
				default:
					return finish("error", err.details);
			}
		});
		call.on("end", () => finish("waiting", "stream ended"));
	}

	#emitFrameThrottled(): void {
		const interval = this.#opts.frameIntervalMs ?? 250;
		const wait = this.#lastEmit + interval - Date.now();
		if (wait <= 0) {
			this.#lastEmit = Date.now();
			this.emit("frame", this.#latest);
		} else if (!this.#pendingEmit) {
			this.#pendingEmit = setTimeout(() => {
				this.#pendingEmit = undefined;
				this.#lastEmit = Date.now();
				if (this.#latest) this.emit("frame", this.#latest);
			}, wait);
		}
	}

	#closeStream(): void {
		const call = this.#call;
		this.#call = undefined;
		call?.cancel();
		this.#client?.close();
		this.#client = undefined;
	}
}
