/**
 * The telemetry passphrase. Star Citizen 5.0 makes one the first time Game Telemetry is turned on and
 * saves it with the player's Options in <channel>\user\client\0\Profiles\default\attributes.xml
 * (GameTelemetryPassphrase). SeatDeck reads it from there, notices when it changes (Regenerate in the
 * game's Options), and lets the player paste one instead. The passphrase is never written to the log.
 */
import { EventEmitter } from "node:events";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

export type GameOptions = {
	/** GameTelemetryPassphrase, when the file has one. */
	passphrase?: string;
	/** GameTelemetryEnabled. */
	telemetry?: boolean;
	/** GameTelemetryTriggerActions. */
	actions?: boolean;
	/** GameTelemetryDebugInfo, if the game saves it. */
	debug?: boolean;
};

/** attributes.xml path for a channel folder (e.g. ...\StarCitizen\PTU). */
export function attributesPath(channelDir: string): string {
	return path.join(channelDir, "user", "client", "0", "Profiles", "default", "attributes.xml");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
	s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
		e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m,
	);

/** Reads the telemetry settings from an attributes.xml text. */
export function parseAttributes(xml: string): GameOptions {
	const attrs = new Map<string, string>();
	for (const m of xml.matchAll(/<Attr\s+name="([^"]+)"\s+value="([^"]*)"\s*\/>/g)) attrs.set(m[1]!, decode(m[2]!));
	const flag = (k: string) => (attrs.has(k) ? attrs.get(k) !== "0" : undefined);
	const pass = attrs.get("GameTelemetryPassphrase");
	return { passphrase: pass || undefined, telemetry: flag("GameTelemetryEnabled"), actions: flag("GameTelemetryTriggerActions"), debug: flag("GameTelemetryDebugInfo") };
}

type Log = (level: "info" | "warn" | "error", msg: string) => void;

export class PassphraseSource extends EventEmitter {
	#channelDir = "";
	#manual = "";
	#file: GameOptions = {};
	#mtime = -1;
	#timer: NodeJS.Timeout | undefined;

	constructor(private readonly log: Log) {
		super();
	}

	/** The passphrase to send: a pasted one wins over the game's file. */
	get passphrase(): string | undefined {
		return this.#manual || this.#file.passphrase;
	}

	/** Where the passphrase comes from, for the settings panel and the log. */
	get source(): "pasted" | "game" | "none" {
		return this.#manual ? "pasted" : this.#file.passphrase ? "game" : "none";
	}

	/** The game's telemetry options as last read from attributes.xml. */
	get options(): GameOptions {
		return this.#file;
	}

	/** The active channel folder (from the hub). Starts watching its attributes.xml. */
	setChannelDir(dir: string | undefined): void {
		const next = dir ?? "";
		if (next === this.#channelDir) return;
		this.#channelDir = next;
		this.#mtime = -1;
		this.#file = {};
		this.refresh();
		clearInterval(this.#timer);
		if (next) {
			this.#timer = setInterval(() => this.refresh(), 2000);
			this.#timer.unref?.();
		}
	}

	/** A passphrase pasted in the Telemetry Link settings (blank: use the game's). */
	setManual(value: string | undefined): void {
		const next = (value ?? "").trim();
		if (next === this.#manual) return;
		const before = this.passphrase;
		this.#manual = next;
		this.log("info", `passphrase: ${next ? "using the pasted one" : "using the game's"}`);
		if (this.passphrase !== before) this.emit("change");
	}

	/** Re-reads attributes.xml if it changed (or always, with force). Returns true if the passphrase changed. */
	refresh(force = false): boolean {
		if (!this.#channelDir) return false;
		const file = attributesPath(this.#channelDir);
		let mtime = 0;
		try {
			mtime = statSync(file).mtimeMs;
		} catch {
			if (this.#mtime !== 0) {
				this.#mtime = 0;
				this.#file = {};
				this.log("warn", `passphrase: no game options file at ${file}`);
			}
			return false;
		}
		if (!force && mtime === this.#mtime) return false;
		this.#mtime = mtime;
		let next: GameOptions = {};
		try {
			next = parseAttributes(readFileSync(file, "utf8"));
		} catch (err) {
			this.log("warn", `passphrase: could not read game options: ${String(err)}`);
			return false;
		}
		const before = this.passphrase;
		const optsChanged = next.telemetry !== this.#file.telemetry || next.actions !== this.#file.actions || next.debug !== this.#file.debug;
		this.#file = next;
		if (optsChanged) this.emit("options", next);
		const changed = this.passphrase !== before;
		if (changed) {
			this.log("info", `passphrase: ${this.#file.passphrase ? "read from the game's options" : "none in the game's options"}${this.#manual ? " (a pasted one is in use)" : ""}`);
			this.emit("change");
		}
		return changed;
	}
}
