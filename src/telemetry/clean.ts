/**
 * Cleans a few telemetry values before anything reads them (keys, dial, dashboard, OBS, landing rating, voice calls).
 * Runs on every frame from the game, in place.
 *
 * Height above ground (vehicle.state.flight.instruments.radar_altitude):
 * - "no reading" (3.4e38, in space) and impossible values: removed, so it shows blank;
 * - a single bad frame (0 or no reading in flight): the last good value is kept for up to 1.5 s;
 * - dropouts: over high ground the game can report the height above sea level instead for 5-20 s. Seen as a jump of
 *   100 m or more to (nearly) the sea-level altitude. During one, the last good height is carried forward by the change
 *   in sea-level altitude, until the reading comes back to it (or 30 s pass);
 * - parked offset: with the gear up the game measures from the ship's reference point, not the gear, so a parked ship
 *   reads a few metres (or below 0). The parked reading is learned per ship and gear position and taken off;
 * - never below 0, and 0 while landed.
 * The game's own value is kept in `sc_radar_raw` for the log and debugging.
 *
 * Health: after an injury the game lowers the health maximum too, so current / max read 100% while the game shows 95%.
 * Health is on a fixed scale of 100 (as SC Telemetry Deck found, 0.5.3): the max is set to 100 and the game's own
 * max kept in `sc_health_cap`.
 *
 * Countermeasures: turret and gunner seats don't send the amounts, and the protocol turns "not sent" into 0, which
 * read as EMPTY. In a gunner seat with every amount 0 the list is removed, so keys and panels show "—".
 */
import type { Frame } from "./hub";

const NO_READING = 1e30;
const GLITCH_HOLD_MS = 1500;
const DROPOUT_JUMP = 100;
const DROPOUT_MAX_MS = 30_000;
const PARKED_LEARN_MS = 2000;

type RadarState = {
	ship: string;
	good?: number;
	goodAt: number;
	seaAtGood?: number;
	dropout?: { since: number };
	landedSince?: number;
};
let st: RadarState = { ship: "", goodAt: 0 };
/** Learned parked reading per "ship|gear". */
const parked = new Map<string, number>();

export function cleanFrame(f: Frame, now = Date.now()): void {
	const fr = f as any;
	cleanCountermeasures(fr);
	cleanHealth(fr);
	const vs = fr?.vehicle?.state;
	const ins = vs?.flight?.instruments;
	if (!ins) {
		st = { ship: "", goodAt: 0 };
		return;
	}
	const ship = String(vs.class_name ?? "");
	if (ship !== st.ship) st = { ship, goodAt: 0 };
	const raw = ins.radar_altitude;
	const sea = typeof ins.altitude === "number" && Math.abs(ins.altitude) < NO_READING ? ins.altitude : undefined;
	const landed = vs.flight?.state?.is_landed === true;
	const gear = String(vs.flight?.state?.gear ?? "");
	const gearKey = `${ship}|${gear.endsWith("_DEPLOYED") || gear.endsWith("_DEPLOYING") ? "down" : "up"}`;
	fr.sc_radar_raw = typeof raw === "number" ? raw : null;

	const valid = typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) < NO_READING;
	// The protocol turns "not sent" into 0: a 0 in flight well above the ground is a missing value, not the ground.
	const missing = !valid || (raw === 0 && !landed && (st.good ?? 0) > 5);
	const carried = () => (st.good !== undefined && sea !== undefined && st.seaAtGood !== undefined ? st.good + (sea - st.seaAtGood) : st.good);

	let h: number | undefined;
	if (missing) {
		h = st.good !== undefined && now - st.goodAt <= GLITCH_HOLD_MS ? carried() : undefined;
	} else if (st.dropout) {
		const est = carried();
		const back = est === undefined || Math.abs(raw - est) <= Math.max(20, 0.1 * Math.abs(est));
		if (back || now - st.dropout.since > DROPOUT_MAX_MS) {
			st.dropout = undefined;
			h = raw;
		} else h = est;
	} else if (st.good !== undefined && raw - st.good >= DROPOUT_JUMP && sea !== undefined && Math.abs(raw - sea) <= Math.max(30, 0.02 * Math.abs(sea))) {
		st.dropout = { since: now };
		h = carried();
	} else h = raw;

	// Remember good readings (not estimates) to carry forward from.
	if (!missing && !st.dropout) {
		st.good = raw;
		st.goodAt = now;
		st.seaAtGood = sea;
	}

	// Parked offset, learned after 2 s on the ground.
	if (landed && valid && !missing) {
		st.landedSince ??= now;
		if (now - st.landedSince >= PARKED_LEARN_MS && Math.abs(raw) < 30) parked.set(gearKey, raw);
	} else if (!landed) st.landedSince = undefined;

	if (h === undefined) {
		delete ins.radar_altitude;
		return;
	}
	if (landed) h = 0;
	else h -= parked.get(gearKey) ?? 0;
	ins.radar_altitude = Math.max(0, h);
}

function cleanHealth(fr: any): void {
	const h = fr?.actor?.vitals?.health;
	if (!h || typeof h.max !== "number" || h.max <= 0 || h.max >= 100) return;
	fr.sc_health_cap = h.max;
	h.max = 100;
}

function cleanCountermeasures(fr: any): void {
	const role = String(fr?.actor?.state?.crew_role ?? "");
	const list = fr?.weapons?.countermeasures;
	if (!role.endsWith("GUNNER") || !Array.isArray(list)) return;
	if (list.every((c: any) => !c?.amount)) delete fr.weapons.countermeasures;
}

/** For tests. */
export function resetClean(): void {
	st = { ship: "", goodAt: 0 };
	parked.clear();
}
