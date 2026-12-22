/**
 * Landing calls: height callouts on the way down, approach alerts, SINK RATE, CHECK GEAR and the spoken landing
 * rating. SeatDeck decides when to call (here, from the cleaned height above ground, see telemetry/clean.ts). Spoken by
 * either SeatDeck itself (the same player and Play on device as the key calls) or the Web dashboard (on the output
 * picked on that page), never both. Off by default. (The iCUE widget plays no page sound, so it isn't offered.)
 *
 * Terrain: over hills and buildings the height above ground can jump by hundreds of metres from one reading to the
 * next. A height only counts as passed when the drop fits the vertical speed; a jump passes it silently. Calls arm
 * only after 2 s above their arming height, and a call already made (or passed in a jump) re-arms only while actually
 * climbing (vertical speed over 0.5 m/s, as pinadesign's callouts do), so a jump back up doesn't re-arm it.
 *
 * - Heights: only with the gear down or coming down, descending, not landed. Each height is called once on the way
 *   down and armed again only after climbing back well above it. When several heights are passed at once, only the
 *   lowest is called.
 * - Approach alerts: once each when descending through each chosen height (any gear position), saying the height
 *   ("Three thousand") when SeatDeck has a clip for it (APPROACH_HEIGHTS and CALL_HEIGHTS), else "Approaching".
 * - CHECK GEAR: descending through the chosen height (default 35 m) with the gear up.
 * - SINK RATE: below 20 m with the gear down, descending faster than the FIRM landing limit.
 * - Landing rating: the rating SeatDeck gives the touchdown (BUTTER ... CALL A MEDIC, belly landing).
 */
import type { DashboardFeed } from "../feed/server";
import { currentLimits } from "../feed/session";
import { pick, type Frame } from "../telemetry/hub";
import type { Voice } from "./voice";

export type LandingSettings = { target: "off" | "plugin" | "web"; heights: number[]; approach: number[]; sinkRate: boolean; checkGear: boolean; checkGearAt: number; rating: boolean };

/** Heights that have a clip. */
export const CALL_HEIGHTS = [1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5];
export const DEFAULT_HEIGHTS = [500, 100, 50, 40, 30, 20, 10];
/** Approach heights with their own clip (any other height says "Approaching"). */
export const APPROACH_HEIGHTS = [10000, 7500, 5000, 4000, 3000, 2500, 2000, 1500, 1000, 750, 500, 400, 300, 200, 100];
export const DEFAULT_CHECK_GEAR_AT = 35;

const RATING_PHRASE: Record<string, string> = {
	BUTTER: "land_butter", SMOOTH: "land_smooth", FIRM: "land_firm", HARD: "land_hard", "CALL A MEDIC": "land_medic",
	"BELLY LANDING": "land_belly", LITHOBRAKING: "land_belly",
};

type Log = (level: "info" | "warn", msg: string) => void;

export function parseHeights(text: unknown): number[] {
	if (typeof text !== "string" || !text.trim()) return DEFAULT_HEIGHTS;
	const n = text.split(/[\s,;]+/).filter(Boolean).map(Number).filter((v) => CALL_HEIGHTS.includes(v));
	return [...new Set(n)].sort((a, b) => b - a);
}

/** Approach alert heights: "3000, 2000" (any positive heights up to 100 km), highest first. Blank = none. */
export function parseApproach(text: unknown): number[] {
	const raw = typeof text === "number" ? String(text) : typeof text === "string" ? text : "";
	const n = raw.split(/[\s,;]+/).filter(Boolean).map(Number).filter((v) => Number.isFinite(v) && v > 0 && v <= 100_000);
	return [...new Set(n)].sort((a, b) => b - a).slice(0, 8);
}

export class LandingCalls {
	settings: LandingSettings = { target: "off", heights: DEFAULT_HEIGHTS, approach: [], sinkRate: false, checkGear: false, checkGearAt: DEFAULT_CHECK_GEAR_AT, rating: false };
	#prev: number | undefined;
	#armed = new Set<number>();
	#approachArmed = new Set<number>();
	#gearArmed = false;
	#prevAt = 0;
	/** When each call's height was first seen above its arming height (it arms after 2 s). */
	#above = new Map<string, number>();
	/** Calls made (or passed in a jump) on this approach: they re-arm only while climbing. */
	#done = new Set<string>();
	#sinkAt = 0;
	#lastSaid = new Map<string, number>();
	#ship = "";

	constructor(private readonly feed: DashboardFeed, private readonly voice: Voice, private readonly log: Log) {
		feed.session.on("event", (e: { type: string; text: string }) => {
			if (!this.settings.rating || (e.type !== "landed" && e.type !== "crash")) return;
			const phrase = RATING_PHRASE[e.text];
			if (phrase) this.#say(phrase, `landing rated ${e.text}`);
		});
	}

	frame(f: Frame): void {
		if (this.settings.target === "off") return;
		const ship = String(pick(f, "vehicle.state.class_name") ?? "");
		const alt = pick(f, "vehicle.state.flight.instruments.radar_altitude");
		const pilot = String(pick(f, "actor.state.crew_role") ?? "").endsWith("PILOT");
		if (ship !== this.#ship || typeof alt !== "number" || !pilot) {
			this.#ship = ship;
			this.#prev = undefined;
			this.#armed.clear();
			this.#approachArmed.clear();
			this.#gearArmed = false;
			this.#above.clear();
			this.#done.clear();
			return;
		}
		const landed = pick(f, "vehicle.state.flight.state.is_landed") === true;
		const gear = String(pick(f, "vehicle.state.flight.state.gear") ?? "");
		const gearDown = gear.endsWith("_DEPLOYED") || gear.endsWith("_DEPLOYING");
		const gearUp = gear.endsWith("_RETRACTED") || gear.endsWith("_RETRACTING");
		const vs = Number(pick(f, "vehicle.state.flight.instruments.vertical_speed_indicator") ?? 0);
		const now = Date.now();
		const prev = this.#prev;
		const dt = Math.max(0.02, Math.min(2, (now - this.#prevAt) / 1000));
		this.#prev = alt;
		this.#prevAt = now;

		// Arm each call after 2 s well above its height.
		const steady = (key: string, above: boolean) => {
			if (!above || (this.#done.has(key) && vs <= 0.5)) { this.#above.delete(key); return false; }
			if (!this.#above.has(key)) this.#above.set(key, now);
			if (now - this.#above.get(key)! < 2000) return false;
			this.#done.delete(key);
			return true;
		};
		for (const h of this.settings.heights) if (steady(`h${h}`, alt > h * 1.3 + 5)) this.#armed.add(h);
		for (const a of this.settings.approach) if (steady(`a${a}`, alt > a * 1.2 + 20)) this.#approachArmed.add(a);
		const G = this.settings.checkGearAt;
		if (steady("g", alt > Math.max(G * 1.7, G + 25))) this.#gearArmed = true;
		if (prev === undefined || landed) return;
		const down = (h: number) => prev > h && alt <= h;
		// A real descent: the drop fits the vertical speed (with room for lag); a bigger drop is the terrain changing.
		const real = prev - alt <= Math.max(0, -vs) * dt * 3 + 15;
		if (!real) {
			const jumped = [...this.settings.heights.filter((h) => this.#armed.has(h) && down(h)), ...this.settings.approach.filter((a) => this.#approachArmed.has(a) && down(a))];
			for (const h of jumped) {
				if (this.#armed.delete(h)) this.#done.add(`h${h}`);
				if (this.#approachArmed.delete(h)) this.#done.add(`a${h}`);
			}
			if (this.#gearArmed && down(G)) { this.#gearArmed = false; this.#done.add("g"); }
			if (jumped.length) this.log("info", `landing calls: height jumped ${prev.toFixed(0)} -> ${alt.toFixed(0)} m (terrain), ${jumped.join(", ")} m not called`);
			return;
		}

		const passedA = this.settings.approach.filter((a) => this.#approachArmed.has(a) && down(a));
		if (passedA.length && vs < -1) {
			for (const a of passedA) { this.#approachArmed.delete(a); this.#done.add(`a${a}`); }
			const a = Math.min(...passedA);
			this.#say(APPROACH_HEIGHTS.includes(a) || CALL_HEIGHTS.includes(a) ? `alt_${a}` : "approaching", `approach alert, descending through ${a} m`);
		}
		if (this.settings.checkGear && this.#gearArmed && down(G) && gearUp && vs < -0.5) {
			this.#gearArmed = false;
			this.#done.add("g");
			this.#say("check_gear", `below ${G} m with the gear up`);
		}
		if (gearDown && vs < -0.3) {
			const passed = this.settings.heights.filter((h) => this.#armed.has(h) && down(h));
			if (passed.length) {
				for (const h of passed) { this.#armed.delete(h); this.#done.add(`h${h}`); }
				const h = Math.min(...passed);
				this.#say(`alt_${h}`, `${h} m`);
			}
		}
		if (this.settings.sinkRate && gearDown && alt < 20 && -vs > currentLimits()[2] && Date.now() - this.#sinkAt > 4000) {
			this.#sinkAt = Date.now();
			this.#say("sink_rate", `${(-vs).toFixed(1)} m/s at ${alt.toFixed(0)} m`);
		}
	}

	/** Test button: plays a clip where landing calls are spoken. */
	test(): boolean {
		if (this.settings.target === "off") return false;
		this.#say("alt_100", "test button", true);
		return true;
	}

	#say(phrase: string, why: string, force = false): void {
		const v = this.voice.settings;
		if (!force && !v.on) return;
		const now = Date.now();
		if (!force && now - (this.#lastSaid.get(phrase) ?? 0) < 1500) return;
		this.#lastSaid.set(phrase, now);
		const target = this.settings.target;
		if (target === "off") return;
		if (target === "plugin") {
			this.log("info", `voice (landing, SeatDeck): "${phrase}" (${why})`);
			this.voice.say(phrase, `landing: ${why}`, true);
			return;
		}
		const voice = this.voice.clip(phrase) ? v.voice : "kathleen";
		this.log("info", `voice (landing, web dashboard${this.feed.pages ? "" : ", none open"}): "${phrase}" (${why})`);
		this.feed.say({ url: `/voice/${voice}/${phrase}.wav`, phrase, target, volume: v.volume });
	}
}
