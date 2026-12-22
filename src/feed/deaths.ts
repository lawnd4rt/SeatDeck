import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "../datadir";

/**
 * Death counter from the game's own events (GAME_EVENT_TYPE_ACTOR_DEAD, and ..._DOWNED counted separately).
 * Kept on this PC across restarts. Resets only when the player resets it, or after the game has been
 * closed for the chosen time (Telemetry Link settings).
 */
export type DeathState = { deaths: number; downs: number; since: number; lastDeathAt: number | null; lastDownAt: number | null; lastInGameAt: number };
type Log = (level: "info" | "warn" | "error", msg: string) => void;

/** A death this soon after a down means the down was part of an instant death, not an incap. */
const INSTANT_DEATH_MS = 2000;

const IN_GAME = new Set(["live", "waiting", "throttled", "no-pass", "bad-pass", "api-off", "unsupported"]);

export class DeathCounter extends EventEmitter {
	#s: DeathState;
	#resetAfterMin = 60;
	#file: string;
	#last: Record<string, number> = {};
	#inGame = false;
	#prevDownAt: number | null = null;
	#saveT: NodeJS.Timeout | undefined;

	constructor(
		private readonly log: Log,
		dir = DATA_DIR,
	) {
		super();
		this.#file = path.join(dir, "deaths.json");
		const now = Date.now();
		this.#s = { deaths: 0, downs: 0, since: now, lastDeathAt: null, lastDownAt: null, lastInGameAt: now };
		try {
			const d = JSON.parse(readFileSync(this.#file, "utf8")) as Partial<DeathState>;
			this.#s = { ...this.#s, ...d };
		} catch {
			try { mkdirSync(dir, { recursive: true }); } catch { /* ignore */ }
		}
		const t = setInterval(() => this.#check(), 60_000);
		t.unref();
	}

	get state(): DeathState {
		return { ...this.#s };
	}
	get resetAfterMinutes(): number {
		return this.#resetAfterMin;
	}

	/** Minutes the game must be closed before the count resets by itself; 0 = never. */
	setResetAfter(minutes: number | undefined): void {
		this.#resetAfterMin = typeof minutes === "number" && Number.isFinite(minutes) && minutes >= 0 ? minutes : 60;
		this.#check();
	}

	/** The telemetry link state: tells whether the game is running. */
	link(state: string): void {
		const was = this.#inGame;
		this.#inGame = IN_GAME.has(state);
		if (!was && this.#inGame) this.#check(); // the game just started: reset first if it was closed long enough
		if (this.#inGame) this.#touch();
	}

	/** A one-off game event type (GAME_EVENT_TYPE_...). */
	gameEvent(type: string, now = Date.now()): void {
		const kind = type.endsWith("_DEAD") ? "dead" : type.endsWith("_DOWNED") ? "downed" : null;
		if (!kind) return;
		if (now - (this.#last[kind] ?? 0) < 3000) return; // the same event seen twice
		this.#last[kind] = now;
		this.#inGame = true;
		this.#s.lastInGameAt = now;
		if (kind === "dead") {
			this.#s.deaths++;
			this.#s.lastDeathAt = now;
			// An instant death (backspace, explosion) sends DOWNED a fraction of a second before DEAD: that wasn't an
			// incap, so take the down back.
			if (this.#s.lastDownAt !== null && now - this.#s.lastDownAt < INSTANT_DEATH_MS && this.#s.downs > 0) {
				this.#s.downs--;
				this.#s.lastDownAt = this.#prevDownAt;
			}
		} else {
			this.#prevDownAt = this.#s.lastDownAt;
			this.#s.downs++;
			this.#s.lastDownAt = now;
		}
		this.log("info", `death counter: ${this.#s.deaths} deaths, ${this.#s.downs} downs`);
		this.#changed();
	}

	#health: number | undefined;
	#zeroTimer: NodeJS.Timeout | undefined;

	/**
	 * Backup for a missed downed event (the game sometimes skips it): health reaching 0 counts as a down when neither
	 * a downed nor a dead event arrives within 2.5 s (a dead event means an instant death, not an incap).
	 */
	health(f: unknown): void {
		const h = (f as { actor?: { vitals?: { health?: { current?: number; max?: number } } } })?.actor?.vitals?.health;
		const v = h && typeof h.current === "number" && typeof h.max === "number" && h.max > 0 ? h.current / h.max : undefined;
		const was = this.#health;
		this.#health = v;
		if (v === undefined || was === undefined || !(was > 0) || v > 0) return;
		const at = Date.now();
		clearTimeout(this.#zeroTimer);
		this.#zeroTimer = setTimeout(() => {
			const seen = (k: string) => (this.#last[k] ?? 0) >= at - 3000;
			if (seen("downed") || seen("dead")) return;
			this.log("info", "death counter: health reached 0 without a downed event from the game; counting a down");
			this.gameEvent("GAME_EVENT_TYPE_ACTOR_DOWNED", at);
		}, 2500);
		this.#zeroTimer.unref?.();
	}

	reset(reason: "user" | "timer"): void {
		const now = Date.now();
		this.#s = { deaths: 0, downs: 0, since: now, lastDeathAt: null, lastDownAt: null, lastInGameAt: this.#inGame ? now : this.#s.lastInGameAt };
		this.log("info", `death counter reset (${reason === "user" ? "by you" : `game closed for ${this.#resetAfterMin} min`})`);
		this.#changed();
	}

	#touch(): void {
		const now = Date.now();
		if (now - this.#s.lastInGameAt > 30_000) { this.#s.lastInGameAt = now; this.#save(); }
	}

	#check(): void {
		if (this.#inGame) return this.#touch();
		if (!this.#resetAfterMin || (!this.#s.deaths && !this.#s.downs)) return;
		if (Date.now() - this.#s.lastInGameAt >= this.#resetAfterMin * 60_000) this.reset("timer");
	}

	#changed(): void {
		this.emit("change", this.state);
		this.#save();
	}

	#save(): void {
		clearTimeout(this.#saveT);
		this.#saveT = setTimeout(() => void writeFile(this.#file, JSON.stringify(this.#s)).catch((e) => this.log("warn", `death counter: ${String(e)}`)), 500);
	}
}
