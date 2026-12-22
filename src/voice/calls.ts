/**
 * Voice calls a key can make, per catalog item. Each call is a tick box in the key's settings ("Voice calls"),
 * off by default. A call speaks when the item moves from one state to another and stays there for `hold` ms
 * (so flicker and the in-between steps of a power-down don't speak). Only keys on the Stream Deck's current page
 * are watched, like the alarm sounds.
 *
 * No calls for what the game already says itself (shields, missile lock, proximity, hits: removed in 0.29.0.2).
 */
import { ITEMS, shipPowered, type Display, type Option } from "../data/catalog";
import { pick, type Frame } from "../telemetry/hub";
import type { CallKind, Voice } from "./voice";

export type VoiceCall = {
	/** Setting key of the tick box. */
	key: string;
	label: string;
	phrase: string;
	kind: CallKind;
	/** The item's state for this call; undefined = no data (forgets the last state). */
	state: (d: Display | undefined, f: Frame, voice: Voice) => string | undefined;
	/** Speaks on a change from one of these states (or any, "*") to `to`. */
	from: string[] | "*";
	to: string[];
	/** How long the new state must last before it counts (ms). Per target state, or one value. */
	hold: number | Record<string, number>;
	/** Shortest time between two calls of this one (ms). */
	repeatMs?: number;
	/** A level call: "crit" wins over "warn" when both would speak at once. */
	level?: "warn" | "crit";
};

const V = "vehicle.state";

/** ON / OFF for a status light, COLD when the whole ship is off (so a power-down doesn't read as each system failing). */
const systemState = (d: Display | undefined, f: Frame) => (!d ? undefined : !shipPowered(f) ? "COLD" : d.lines[1] === "ON" ? "ON" : d.lines[1] === "OFF" ? "OFF" : d.lines[1]);
const offCall = (phrase: string, label: string): VoiceCall => ({ key: `say_${phrase}`, label, phrase, kind: "system", state: systemState, from: ["ON"], to: ["OFF"], hold: 1500 });

/** NAV, SPOOL (SCM, shields coming up) or SCM. Used by the shield level calls. */
const modeState = (_d: Display | undefined, f: Frame) => {
	const mm = pick(f, `${V}.master_mode`);
	const m = String(mm?.mode ?? "");
	if (m.endsWith("NAVIGATION")) return "NAV";
	if (m.endsWith("SCM")) return mm.spooled === false ? "SPOOL" : "SCM";
	return undefined;
};

const levelState = (d: Display | undefined) => (!d ? undefined : d.state === "bad" ? "CRIT" : d.state === "warn" ? "WARN" : "OK");
const levelCalls = (low: string | undefined, crit: string | undefined, what: string, state: VoiceCall["state"] = levelState): VoiceCall[] => [
	...(low ? [{ key: `say_${low}`, label: `Say "${PHRASE_TEXT[low]}" at the warning level`, phrase: low, kind: "level" as const, state, from: ["OK"], to: ["WARN", "CRIT"], hold: 1500, repeatMs: 60_000, level: "warn" as const }] : []),
	...(crit ? [{ key: `say_${crit}`, label: `Say "${PHRASE_TEXT[crit]}" at the critical level`, phrase: crit, kind: "level" as const, state, from: ["OK", "WARN"], to: ["CRIT"], hold: 1500, repeatMs: 60_000, level: "crit" as const }] : []),
].map((c) => ({ ...c, label: c.label + (what ? ` (${what})` : "") }));

/** Shield level only means something in SCM with shields up; in NAV they're off by design. */
const shieldLevelState = (d: Display | undefined, f: Frame) => (modeState(d, f) === "SCM" ? levelState(d) : undefined);

export const PHRASE_TEXT: Record<string, string> = {
	power_off: "Power off", plnt_off: "Power plant offline", qdrv_off: "Quantum drive offline", radr_off: "Radar offline",
	fuel_low: "Fuel low", bingo_fuel: "Bingo fuel", qt_fuel_low: "Quantum fuel low",
	hull_low: "Hull damaged", hull_critical: "Hull critical", shields_low: "Shields low", shields_critical: "Shields critical",
	health_low: "Health low", health_critical: "Health critical", oxygen_low: "Oxygen low", oxygen_critical: "Oxygen critical",
	food_low: "Food low", water_low: "Water low", medic: "Medic needed", qt_complete: "Quantum travel complete",
};

export const VOICE_CALLS: Record<string, VoiceCall[]> = {
	"ann.pwr": [offCall("plnt_off", 'Say "Power plant offline" when it goes out')],
	"ann.qdrv": [offCall("qdrv_off", 'Say "Quantum drive offline" when it goes out')],
	"ann.radr": [offCall("radr_off", 'Say "Radar offline" when it goes out')],
	"ship.power": [{ key: "say_power_off", label: 'Say "Power off" when ship power goes off', phrase: "power_off", kind: "system", state: (d) => (!d ? undefined : d.lines[1]), from: ["ON"], to: ["OFF"], hold: 1500 }],
	"ship.fuel.h2": levelCalls("fuel_low", "bingo_fuel", ""),
	"ship.fuel.qt": levelCalls("qt_fuel_low", undefined, ""),
	"ship.health": levelCalls("hull_low", "hull_critical", ""),
	"ship.hull": levelCalls("hull_low", "hull_critical", ""),
	"ship.shieldlevel": levelCalls("shields_low", "shields_critical", "SCM only", shieldLevelState),
	"vital.health": levelCalls("health_low", "health_critical", ""),
	"vital.oxygen": levelCalls("oxygen_low", "oxygen_critical", ""),
	"vital.hunger": levelCalls("food_low", undefined, ""),
	"vital.thirst": levelCalls("water_low", undefined, ""),
	deaths: [{ key: "say_medic", label: 'Say "Medic needed" when you are downed', phrase: "medic", kind: "event", state: (_d, _f, v) => (v.recentlyDowned ? "DOWN" : "UP"), from: ["UP"], to: ["DOWN"], hold: 0 }],
	"qt.state": [{ key: "say_qt_complete", label: 'Say "Quantum travel complete" on arrival', phrase: "qt_complete", kind: "event", state: (_d, _f, v) => (v.recentlyArrived ? "ARRIVED" : "NO"), from: ["NO"], to: ["ARRIVED"], hold: 0 }],
};

// Add the tick boxes to each item's settings (after its own options), under a "Voice calls" heading.
for (const item of ITEMS) {
	const calls = VOICE_CALLS[item.id];
	if (!calls || item.options?.some((o) => o.key.startsWith("say_"))) continue;
	const boxes: Option[] = calls.map((c, i) => ({ key: c.key, label: c.label, type: "checkbox", default: false, ...(i === 0 ? { section: "Voice calls" } : {}) }));
	item.options = [...(item.options ?? []), ...boxes];
}

type Track = { stable?: string; cand?: string; since: number; lastSpoke: number };

/** Watches one key's calls between frames. */
export class CallTracker {
	#t = new Map<string, Track>();

	/** Returns the calls that should speak now (already checked against hold and repeat times). */
	update(calls: VoiceCall[], enabled: (key: string) => boolean, d: Display | undefined, f: Frame | undefined, voice: Voice): VoiceCall[] {
		const now = Date.now();
		const out: VoiceCall[] = [];
		for (const c of calls) {
			if (!enabled(c.key)) { this.#t.delete(c.key); continue; }
			const s = f ? c.state(d, f, voice) : undefined;
			let t = this.#t.get(c.key);
			if (s === undefined) { this.#t.delete(c.key); continue; }
			if (!t) { this.#t.set(c.key, { stable: s, since: now, lastSpoke: 0 }); continue; }
			if (s === t.stable) { t.cand = undefined; continue; }
			if (s !== t.cand) { t.cand = s; t.since = now; }
			const hold = typeof c.hold === "number" ? c.hold : (c.hold[s] ?? 0);
			if (now - t.since < hold) continue;
			const from = t.stable!;
			t.stable = s;
			t.cand = undefined;
			if ((c.from === "*" || c.from.includes(from)) && c.to.includes(s) && now - t.lastSpoke >= (c.repeatMs ?? 0)) {
				t.lastSpoke = now;
				out.push(c);
			}
		}
		// A critical-level call replaces the warning-level one that fires at the same moment.
		return out.some((c) => c.level === "crit") ? out.filter((c) => c.level !== "warn") : out;
	}

	clear(): void {
		this.#t.clear();
	}
}
