/**
 * Session tracker for overlays: turns the telemetry stream into events (missile lock, hit, landed,
 * gear down, ...) and running session stats (flight time, top speed, peak G, landings, ...).
 * Everything lives in memory; a session starts when the plugin starts or when reset.
 */
import { EventEmitter } from "node:events";
import { pick, type Frame } from "../telemetry/hub";

const V = "vehicle.state";
const I = `${V}.flight.instruments`;

export type SessionEvent = { type: string; text: string; detail?: string; level: "info" | "warn" | "bad" | "ok"; at: number; score?: number };

export type Landing = { at: number; vs: number; rating: string; score: number; ship: string };

export type SessionStats = {
	startedAt: number;
	flightSeconds: number;
	topSpeed: number;
	peakG: number;
	minG: number;
	hits: number;
	missileLocks: number;
	decoysUsed: number;
	noiseUsed: number;
	landings: number;
	takeoffs: number;
	crashes: number;
	ejections: number;
	lastLanding?: Landing;
	bestLanding?: Landing;
	uecStart?: number;
	uecNow?: number;
	ships: string[];
};

const num = (f: Frame, p: string): number | undefined => {
	const v = pick(f, p);
	return typeof v === "number" && Math.abs(v) < 1e30 ? v : undefined;
};
const raised = (f: Frame, k: string) => {
	const s = String(pick(f, `${V}.annunciators.${k}`) ?? "");
	return s.includes("MINOR") || s.includes("MAJOR");
};
const major = (f: Frame, k: string) => String(pick(f, `${V}.annunciators.${k}`) ?? "").includes("MAJOR");
const lit = (f: Frame, k: string) => {
	const s = String(pick(f, `${V}.annunciators.${k}`) ?? "");
	return s !== "" && !s.endsWith("_OFF") && !s.endsWith("_UNSPECIFIED");
};
const cm = (f: Frame, type: string): number | undefined => {
	const list = pick(f, "weapons.countermeasures");
	if (!Array.isArray(list)) return undefined;
	return list.find((c: any) => String(c.type).endsWith(type))?.amount ?? 0;
};
const pct = (g: any) => (g && g.max > 0 ? (100 * g.current) / g.max : undefined);

/** Touchdown rating from the sink rate just before contact (m/s, positive = down). */
/** Sink-rate limits in m/s for BUTTER, SMOOTH, FIRM and HARD (anything faster: CALL A MEDIC). */
/**
 * A takeoff or landing counts only after this long off the ground. As the gear settles, the game briefly reports
 * "not landed" and then "landed" again (19 Dec 2026: 2 s and less, 0 m/s descent), which counted extra BUTTER landings.
 */
export const MIN_AIRBORNE_MS = 3000;
/** ...and a landing also needs at least this much descent (m/s) while off the ground. */
export const MIN_DESCENT = 0.2;

/** How far back from the moment the game reports "landed" SeatDeck looks for the moment of contact. */
const TOUCHDOWN_MS = 1200;

/**
 * Sink rate at contact from the descent rates (m/s, positive = down, oldest first, ~20 per second) just before the game
 * said "landed". The game reports "landed" a few tenths of a second after contact, and pilots slow down hard in the
 * last second, so neither the fastest nor the last value is the touchdown. Contact is the first sudden stop: a sample
 * that falls below half the one before by at least 0.5 m/s, or to under 0.5 m/s from 1 m/s or more. The rate just before
 * it (the faster of the last two) is the touchdown. Without a clear stop: the fastest descent in the last half second.
 */
export function touchdownSink(d: number[]): number {
	for (let i = 1; i < d.length; i++) {
		const a = d[i - 1], b = d[i];
		// The faster of the two rates before the stop (~0.1 s), since contact can fall between samples.
		if (a > 0 && ((b < a / 2 && a - b >= 0.5) || (a >= 1 && b < 0.5))) return Math.max(a, d[i - 2] ?? 0);
	}
	return Math.max(0, ...d.slice(-10));
}

export type LandingLimits = [number, number, number, number];
export const LANDING_PRESETS: Record<string, LandingLimits> = {
	// Set from real landings (19 Dec 2026): touchdowns that felt fine were 1.5 to 4.5 m/s at contact.
	strict: [1, 2, 3.5, 6],
	normal: [1.5, 3, 5, 8],
	relaxed: [2, 4, 6, 10],
};
let limits: LandingLimits = LANDING_PRESETS.normal;

/** From the Telemetry Link settings: a preset name, or "custom" with "a, b, c, d" in m/s (rising). */
export function setLandingLimits(preset: unknown, custom: unknown): LandingLimits {
	if (preset === "custom" && typeof custom === "string") {
		const n = custom.split(/[\s,;]+/).filter(Boolean).map(Number);
		if (n.length === 4 && n.every((v, i) => Number.isFinite(v) && v > 0 && (i === 0 || v > n[i - 1]))) return (limits = n as LandingLimits);
	}
	return (limits = LANDING_PRESETS[typeof preset === "string" ? preset : ""] ?? LANDING_PRESETS.normal);
}

/** The landing limits in use (m/s): BUTTER, SMOOTH, FIRM, HARD upper bounds. */
export function currentLimits(): LandingLimits {
	return limits;
}

export function rateLanding(sink: number, l: LandingLimits = limits): { rating: string; score: number } {
	if (sink < l[0]) return { rating: "BUTTER", score: 100 };
	if (sink < l[1]) return { rating: "SMOOTH", score: 85 };
	if (sink < l[2]) return { rating: "FIRM", score: 65 };
	if (sink < l[3]) return { rating: "HARD", score: 40 };
	return { rating: "CALL A MEDIC", score: 10 };
}

/** Touchdown with the gear up. */
export function rateBellyLanding(sink: number): { rating: string; detail: string; score: number } {
	return sink < 3 ? { rating: "BELLY LANDING", detail: "GEAR? WHAT GEAR?", score: 20 } : { rating: "LITHOBRAKING", detail: "GEAR WAS UP", score: 5 };
}

const CRASH = { rating: "UNSCHEDULED DISASSEMBLY", detail: "THE GROUND WON", score: 0 };

export class SessionTracker extends EventEmitter {
	#stats!: SessionStats;
	#prev: Frame | undefined;
	#lastAt = 0;
	/** Recent vertical speeds (time, m/s) for the landing rating. */
	#vs: [number, number][] = [];
	/** Vertical speed and radar altitude history, for the landing trace in the plugin log. */
	#trace: [number, number, number][] = [];
	/** Last moment we saw the pilot in a vehicle: for telling a crash from a normal exit. */
	#lastFlight: { at: number; cls: string; speed: number; landed: boolean } | undefined;
	/** Left the seat in flight: a crash if death/downed or 0 health follows, else an ejection. */
	#pendingExit: { at: number; cls: string; speed: number } | undefined;
	#crashedAt = 0;
	/** Current time off the ground: when it started and the fastest descent since. See MIN_AIRBORNE_MS. */
	#air: { at: number; maxSink: number; counted: boolean } | undefined;

	constructor() {
		super();
		this.reset();
	}

	get stats(): SessionStats {
		return this.#stats;
	}

	reset(): void {
		this.#stats = { startedAt: Date.now(), flightSeconds: 0, topSpeed: 0, peakG: 0, minG: 0, hits: 0, missileLocks: 0, decoysUsed: 0, noiseUsed: 0, landings: 0, takeoffs: 0, crashes: 0, ejections: 0, ships: [] };
		this.#prev = undefined;
		this.#vs = [];
		this.#lastFlight = undefined;
		this.#pendingExit = undefined;
		this.#air = undefined;
		this.emit("stats", this.#stats);
	}

	#event(e: Omit<SessionEvent, "at">): void {
		this.emit("event", { ...e, at: Date.now() });
	}

	/** Every frame from the game (unthrottled): keeps the sink-rate history fine-grained. */
	sample(f: Frame, now = Date.now()): void {
		const vs = num(f, `${I}.vertical_speed_indicator`);
		if (vs === undefined || pick(f, `${V}.class_name`) == null) return;
		this.#vs.push([now, vs]);
		this.#vs = this.#vs.filter(([t]) => now - t < 2500);
		this.#trace.push([now, vs, num(f, `${I}.radar_altitude`) ?? NaN]);
		this.#trace = this.#trace.filter(([t]) => now - t < 2500);
	}

	/** Sink rate at the moment of contact (m/s, positive = down); see touchdownSink(). */
	#touchdownSink(now: number): number {
		return touchdownSink(this.#vs.filter(([t]) => now - t <= TOUCHDOWN_MS).map(([, v]) => -v));
	}

	/** The last landing's sink rate and the 2.5 s peak, for the plugin log (tuning the rating). */
	landingDebug: { sink: number; peak25: number; trace: string; ignored?: string } | undefined;

	/** Vertical speed / radar altitude every ~100 ms for the 2 s before `now`: "-1.9s vs -3.2 ra 4.10; ...". */
	#traceText(now: number): string {
		const out: string[] = [];
		let next = now - 2000;
		for (const [t, vs, ra] of this.#trace) {
			if (t < next) continue;
			out.push(`${((t - now) / 1000).toFixed(1)}s vs ${vs.toFixed(2)} ra ${Number.isFinite(ra) ? ra.toFixed(2) : "-"}`);
			next = t + 100;
		}
		return out.join("; ");
	}

	/** A one-off game event (GAME_EVENT_TYPE_ACTOR_DEAD, ..._DOWNED, ...). */
	gameEvent(type: string, now = Date.now()): void {
		if (!type.endsWith("_DEAD") && !type.endsWith("_DOWNED")) return;
		const inFlight = this.#lastFlight && !this.#lastFlight.landed && now - this.#lastFlight.at < 5000;
		if (inFlight || this.#pendingExit) this.#crash(this.#pendingExit?.cls ?? this.#lastFlight!.cls, now);
		else this.#event({ type: "downed", text: type.endsWith("_DEAD") ? "KIA" : "DOWNED", detail: "MEDIC!", level: "bad" });
	}

	#crash(cls: string, now: number): void {
		if (now - this.#crashedAt < 10000) return;
		this.#crashedAt = now;
		this.#pendingExit = undefined;
		const s = this.#stats;
		s.crashes++;
		const sink = Math.max(0, ...this.#vs.map(([, v]) => -v));
		s.lastLanding = { at: now, vs: Math.round(sink * 10) / 10, rating: CRASH.rating, score: CRASH.score, ship: cls };
		this.#event({ type: "crash", text: CRASH.rating, detail: CRASH.detail, level: "bad", score: 0 });
		this.emit("stats", s);
	}

	update(f: Frame, now = Date.now()): void {
		const p = this.#prev;
		const s = this.#stats;
		const dt = this.#lastAt ? Math.min(2, (now - this.#lastAt) / 1000) : 0;
		this.#lastAt = now;
		const cls = String(pick(f, `${V}.class_name`) ?? "");
		const prevCls = p ? String(pick(p, `${V}.class_name`) ?? "") : "";
		const inV = cls !== "";

		// Balance (string from the int64 field)
		const uec = Number(pick(f, "actor.state.uec_balance"));
		if (Number.isFinite(uec)) {
			if (s.uecStart === undefined) s.uecStart = uec;
			s.uecNow = uec;
		}

		// Vehicle enter / leave
		if (inV && cls !== prevCls) {
			if (!s.ships.includes(cls)) s.ships.push(cls);
			this.#event({ type: "seat", text: "SEATED", detail: cls.replace(/_/g, " "), level: "info" });
		}
		if (!inV && prevCls) {
			const lf = this.#lastFlight;
			if (lf && !lf.landed && lf.speed > 30) this.#pendingExit = { at: now, cls: prevCls, speed: lf.speed };
			else this.#event({ type: "unseat", text: "LEFT SEAT", detail: prevCls.replace(/_/g, " "), level: "info" });
		}
		// Left the seat in flight: crash if health hits 0 soon after, else an ejection.
		if (this.#pendingExit) {
			const hp = pct(pick(f, "actor.vitals.health"));
			if (hp !== undefined && hp <= 0) this.#crash(this.#pendingExit.cls, now);
			else if (now - this.#pendingExit.at > 5000) {
				this.#stats.ejections++;
				this.#event({ type: "eject", text: "PUNCH OUT", detail: "PILOT EJECTED", level: "warn" });
				this.#pendingExit = undefined;
			}
		}
		// Health hits 0 while flying.
		if (inV) {
			const hp = pct(pick(f, "actor.vitals.health")), php = p ? pct(pick(p, "actor.vitals.health")) : undefined;
			const flying = pick(f, `${V}.flight.state.is_landed`) !== true;
			if (flying && hp !== undefined && hp <= 0 && (php === undefined || php > 0)) this.#crash(cls, now);
		}

		if (inV) {
			const landed = pick(f, `${V}.flight.state.is_landed`) === true;
			const wasLanded = p && prevCls === cls ? pick(p, `${V}.flight.state.is_landed`) === true : landed;
			const speed = num(f, `${I}.speed`);
			const g = num(f, `${I}.g_meter.current`);
			this.#lastFlight = { at: now, cls, speed: speed ?? 0, landed };
			if (!landed && (!p || prevCls !== cls)) this.#air = { at: now, maxSink: 0, counted: true };
			if (!landed) {
				s.flightSeconds += dt;
				if (speed !== undefined) s.topSpeed = Math.max(s.topSpeed, speed);
				if (g !== undefined) { s.peakG = Math.max(s.peakG, g); s.minG = Math.min(s.minG, g); }
			}
			if (p && prevCls === cls) {
				// Landing / takeoff
				const air = this.#air;
				if (!landed && air) {
					air.maxSink = Math.max(air.maxSink, -(num(f, `${I}.vertical_speed_indicator`) ?? 0));
					if (!air.counted && now - air.at >= MIN_AIRBORNE_MS) {
						air.counted = true;
						s.takeoffs++;
						this.#event({ type: "takeoff", text: "LIFTOFF", level: "info" });
					}
				}
				if (air) air.maxSink = Math.max(air.maxSink, ...this.#vs.filter(([t]) => t >= air.at).map(([, v]) => -v));
				const settle = landed && !wasLanded && (!air || now - air.at < MIN_AIRBORNE_MS || air.maxSink < MIN_DESCENT);
				if (settle) {
					this.landingDebug = { sink: 0, peak25: 0, trace: "", ignored: `${air ? ((now - air.at) / 1000).toFixed(1) : "?"} s off the ground, ${air ? air.maxSink.toFixed(2) : "?"} m/s descent` };
					this.emit("ignoredLanding", this.landingDebug.ignored);
				}
				if (landed && !wasLanded && !settle) {
					// Sink rate at contact: the fastest descent in the last second only. The whole 2.5 s history (used before
					// 0.27.1) also caught the approach, so a pilot who slowed from 6 m/s to a gentle touchdown got HARD.
					const sink = this.#touchdownSink(now);
					this.landingDebug = { sink, peak25: Math.max(0, ...this.#vs.map(([, v]) => -v)), trace: this.#traceText(now) };
					const gearNow = String(pick(f, `${V}.flight.state.gear`) ?? "");
					const gearUp = gearNow.endsWith("_RETRACTED") || gearNow.endsWith("_RETRACTING");
					const r = gearUp ? rateBellyLanding(sink) : { ...rateLanding(sink), detail: "" };
					const l: Landing = { at: now, vs: Math.round(sink * 10) / 10, rating: r.rating, score: r.score, ship: cls };
					s.landings++;
					s.lastLanding = l;
					if (!s.bestLanding || l.score > s.bestLanding.score || (l.score === s.bestLanding.score && l.vs < s.bestLanding.vs)) s.bestLanding = l;
					this.#event({ type: "landed", text: r.rating, detail: r.detail || `TOUCHDOWN ${l.vs.toFixed(1)} m/s`, level: r.score >= 65 ? "ok" : r.score >= 40 ? "warn" : "bad", score: r.score });
				}
				if (!landed && wasLanded) this.#air = { at: now, maxSink: 0, counted: false };
				if (landed) this.#air = undefined;
				// Threats (rising edges)
				if (raised(f, "misl") && !raised(p, "misl")) { s.missileLocks++; this.#event({ type: "missile", text: "MISSILE", detail: "INCOMING", level: "bad" }); }
				if (raised(f, "hit") && !raised(p, "hit")) { s.hits++; this.#event({ type: "hit", text: "HIT", detail: "TAKING FIRE", level: "bad" }); }
				if (raised(f, "prox") && !raised(p, "prox")) this.#event({ type: "prox", text: "PROXIMITY", detail: "COLLISION WARNING", level: "warn" });
				if (major(f, "shld") && !major(p, "shld")) this.#event({ type: "shields", text: "SHIELDS", detail: "FAULT", level: "bad" });
				// Gear
				const gear = String(pick(f, `${V}.flight.state.gear`) ?? "");
				const pg = String(pick(p, `${V}.flight.state.gear`) ?? "");
				if (gear !== pg && gear.endsWith("_DEPLOYED")) this.#event({ type: "gear", text: "GEAR DOWN", level: "ok" });
				if (gear !== pg && gear.endsWith("_RETRACTED")) this.#event({ type: "gear", text: "GEAR UP", level: "info" });
				// Power
				const on = lit(f, "radr") || lit(f, "thr") || lit(f, "shld"), was = lit(p, "radr") || lit(p, "thr") || lit(p, "shld");
				if (on && !was) this.#event({ type: "power", text: "POWER ON", detail: cls.split("_").slice(1).join(" ").toUpperCase(), level: "ok" });
				if (!on && was) this.#event({ type: "power", text: "POWER OFF", level: "info" });
				// Countermeasures used
				for (const [type, key] of [["DECOY", "decoysUsed"], ["NOISE", "noiseUsed"]] as const) {
					const a = cm(f, type), b = cm(p, type);
					if (a !== undefined && b !== undefined && a < b) {
						s[key] += b - a;
						this.#event({ type: "cm", text: type === "DECOY" ? "DECOYS" : "NOISE", detail: `${a} LEFT`, level: a === 0 ? "bad" : "info" });
					}
				}
			}
		}
		// Oxygen low (rising edge below 20%)
		const o2 = pct(pick(f, "actor.vitals.oxygen")), po2 = p ? pct(pick(p, "actor.vitals.oxygen")) : undefined;
		if (o2 !== undefined && po2 !== undefined && o2 <= 20 && po2 > 20) this.#event({ type: "oxygen", text: "LOW OXYGEN", detail: `${Math.round(o2)}%`, level: "bad" });

		this.#prev = f;
		this.emit("stats", s);
	}
}
