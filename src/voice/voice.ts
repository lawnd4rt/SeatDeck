/**
 * Voice callouts: SeatDeck's own recorded phrases (Piper voices, tools/make_voice.py), played by SeatDeck's sound
 * helper on the PC, or sent to a dashboard page for landing calls.
 *
 * Calls are for things that happen to the ship, not for what the player just did. This module keeps the "quiet"
 * rules every call checks:
 * - after a SeatDeck key or dashboard button sent a game command (6 s): the change that follows is the player's own;
 * - while quantum travel spools, aligns, travels or cools down, and 6 s after: systems change state during a jump;
 * - for 5 s after taking or leaving a seat, spawning or respawning, and while not in a vehicle.
 * The game's telemetry doesn't say why something changed, so a change made with the player's own in-game keybind
 * can't be told apart from a failure.
 */
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pick, type Frame } from "../telemetry/hub";

export const VOICES: Record<string, string> = { kathleen: "Kathleen", ryan: "Ryan", libritts3: "LibriTTS 3", libritts20: "LibriTTS 20" };
export const DEFAULT_VOICE = "kathleen";

/** What kind of change a call reports; decides which quiet rules apply. */
export type CallKind =
	/** A system turning off or failing (engines, power, radar): quiet after a SeatDeck command, in quantum and after seat changes. */
	| "system"
	/** A level crossing a warning line (fuel, oxygen, hull): quiet after seat changes. */
	| "level"
	/** A threat (missile lock, proximity, hit): quiet after seat changes. */
	| "threat"
	/** Master mode / shields (asked for even though the player starts it): quiet after seat changes. */
	| "mode"
	/** One-off events (downed, quantum travel complete): always. */
	| "event";

export type VoiceSettings = { on: boolean; voice: string; volume: number; device: string };

type Player = { say(file: string, volume: number, device: string): Promise<boolean>; devices(): Promise<string[]> };
type Log = (level: "info" | "warn", msg: string) => void;

const QUIET_AFTER_COMMAND_MS = 6000;
const QUIET_AFTER_QUANTUM_MS = 6000;
const QUIET_AFTER_SEAT_MS = 5000;
/** The same phrase isn't repeated within this time (two keys with the same call, flicker). */
const SAME_PHRASE_MS = 4000;

const CLIP_DIR = fileURLToPath(new URL("../sounds/voice/", import.meta.url));

export class Voice extends EventEmitter {
	settings: VoiceSettings = { on: true, voice: DEFAULT_VOICE, volume: 80, device: "" };
	#lastSaid = new Map<string, number>();
	#lastCommand = 0;
	#quantumUntil = 0;
	#inQuantum = false;
	#seatQuietUntil = 0;
	#vehicle = "";
	#downAt = 0;
	#arrivedAt = 0;
	#qtState = "";

	constructor(private readonly player: Player, private readonly log: Log) {
		super();
	}

	/** File of a phrase in the chosen voice (falls back to the default voice). */
	clip(phrase: string, voice = this.settings.voice): string | undefined {
		for (const v of [voice, DEFAULT_VOICE]) {
			const f = `${CLIP_DIR}${v}/${phrase}.wav`;
			if (existsSync(f)) return f;
		}
		return undefined;
	}

	/** A game command was just sent by a SeatDeck key or dashboard button. */
	commandSent(name: string): void {
		this.#lastCommand = Date.now();
		void name;
	}

	/** A one-off game event (GAME_EVENT_TYPE_...). */
	gameEvent(type: string): void {
		if (/_(ENTER_SEAT|LEAVE_SEAT|SPAWN|RESPAWN)$/.test(type)) this.#seatQuietUntil = Date.now() + QUIET_AFTER_SEAT_MS;
	}

	/** The death counter counted a down (from the game's event, or from health reaching 0). */
	downed(): void {
		this.#downAt = Date.now();
	}

	/** Every telemetry frame: tracks quantum travel and seat changes for the quiet rules. */
	frame(f: Frame): void {
		const now = Date.now();
		const cls = String(pick(f, "vehicle.state.class_name") ?? "");
		if (cls !== this.#vehicle) {
			this.#vehicle = cls;
			this.#seatQuietUntil = now + QUIET_AFTER_SEAT_MS;
		}
		const qt = pick(f, "vehicle.state.quantum_travel");
		const st = String(qt?.state ?? "").replace("QUANTUM_TRAVEL_STATE_", "");
		const spooling = st === "IDLE" && (qt?.spool_ratio ?? 0) > 0 && (qt?.spool_ratio ?? 0) < 1;
		const busy = st === "ALIGNING" || st === "TRAVELING" || st === "COOLDOWN" || spooling;
		if (busy) this.#inQuantum = true;
		else if (this.#inQuantum) {
			this.#inQuantum = false;
			this.#quantumUntil = now + QUIET_AFTER_QUANTUM_MS;
		}
		if (this.#qtState === "TRAVELING" && st !== "TRAVELING" && st !== "") this.#arrivedAt = now;
		if (st) this.#qtState = st;
	}

	/** True for a few seconds after a down was counted (for the "Medic needed" call). */
	get recentlyDowned(): boolean {
		return Date.now() - this.#downAt < 4000;
	}

	/** True for a few seconds after quantum travel ended (for "Quantum travel complete"). */
	get recentlyArrived(): boolean {
		return Date.now() - this.#arrivedAt < 4000;
	}

	/** Why a call of this kind would stay quiet right now, or undefined when it may play. */
	quietReason(kind: CallKind): string | undefined {
		const now = Date.now();
		if (kind === "event") return undefined;
		if (now < this.#seatQuietUntil) return "seat change";
		if (kind !== "system") return undefined;
		if (now - this.#lastCommand < QUIET_AFTER_COMMAND_MS) return "SeatDeck command";
		if (this.#inQuantum || now < this.#quantumUntil) return "quantum travel";
		return undefined;
	}

	/** Speaks a phrase on this PC, if allowed. Returns true when it was sent to the player. */
	call(phrase: string, kind: CallKind, why: string): boolean {
		if (!this.settings.on) return false;
		const quiet = this.quietReason(kind);
		if (quiet) {
			this.log("info", `voice: "${phrase}" (${why}) kept quiet: ${quiet}`);
			return false;
		}
		return this.say(phrase, why);
	}

	/** Speaks a phrase now (tests, and calls that passed their checks). */
	say(phrase: string, why: string, force = false): boolean {
		const now = Date.now();
		if (!force && now - (this.#lastSaid.get(phrase) ?? 0) < SAME_PHRASE_MS) return false;
		const file = this.clip(phrase);
		if (!file) {
			this.log("warn", `voice: no clip for "${phrase}"`);
			return false;
		}
		this.#lastSaid.set(phrase, now);
		this.log("info", `voice: "${phrase}" (${why})`);
		void this.player.say(file, this.settings.volume, this.settings.device);
		return true;
	}

	devices(): Promise<string[]> {
		return this.player.devices();
	}
}
