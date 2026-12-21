/**
 * Everything an SeatDeck key can show, grouped by the action that offers it.
 * Field paths are the telemetry schema's own names (sc.game.telemetry.v1, Star Citizen 5.0 SDK).
 *
 * Items may declare options (thresholds and the like). Each option has a default; a key's
 * settings override it. Blank settings fall back to the default.
 */
import { pick, type Frame } from "../telemetry/hub";
import type { State } from "../ui/mfd";

export type Display = {
	/** Label, then value. */
	lines: string[];
	state: State;
	/** Flash between bright and dim. */
	blink?: boolean;
};

export type GroupId = "warning" | "ship" | "vital" | "combat" | "assist";

export const GROUPS: Record<GroupId, { name: string; defaultItem: string }> = {
	warning: { name: "Warning Light", defaultItem: "ann.pwr" },
	ship: { name: "Ship System", defaultItem: "deploy.gear" },
	vital: { name: "Pilot Vital", defaultItem: "vital.health" },
	combat: { name: "Combat", defaultItem: "cm.decoy" },
	assist: { name: "Flight Assist", defaultItem: "ifcs.ifcs_coupled" },
};

/** A user-adjustable option shown in the key's settings panel. */
export type Option = {
	key: string;
	label: string;
	type: "number" | "checkbox" | "select" | "text";
	/** Used when the key's setting is blank. `null` means "off" for a number option. */
	default: number | boolean | string | null;
	unit?: string;
	/** For "select": [value, label] pairs. */
	choices?: [string, string][];
	/** Heading shown above this option in the settings panel. */
	section?: string;
	placeholder?: string;
};

/** Alarm sound options, added to every Pilot Vital item that has a critical level. */
export const SOUND_OPTIONS: Option[] = [
	{ key: "sound", label: "Alarm when critical", type: "select", default: "off", section: "Alarm sound",
		choices: [["off", "Off"], ["builtin", "Built-in alarm"], ["file", "My sound file"]] },
	{ key: "soundFile", label: "Sound file", type: "text", default: "", placeholder: "C:\\Sounds\\alarm.mp3 (.wav or .mp3)" },
	{ key: "soundVolume", label: "Volume", type: "number", default: 80, unit: "%" },
];

/**
 * A game action sent when the key is pressed. `whenOn` picks a different action while the given
 * telemetry value is true (for systems with separate on/off actions). `prefer` is tried first when
 * the user has it bound on the keyboard (e.g. a toggle that is unbound by default).
 */
export type Command = { action: string; confirm?: string; whenOn?: { path: string; action: string }; prefer?: string };

export type KeySettings = { [key: string]: string | number | boolean | null };

export type Item = {
	id: string;
	group: GroupId;
	/** Short label shown on the key. */
	label: string;
	/** Icon name from ui/icons. */
	icon: string;
	/** Name shown in the settings dropdown. */
	name: string;
	options?: Option[];
	/**
	 * Game action run (TriggerGameAction) when the key is pressed, and the telemetry path
	 * whose change confirms it worked.
	 */
	command?: Command;
	/** SeatDeck's own action for a press instead of a game action (pressed twice within 2 s to confirm). */
	press?: "deathsReset";
	/** Returns undefined when the data is not available (not seated, not spawned). */
	read: (f: Frame, o: Opts) => Display | undefined;
};

/** Option values resolved against defaults. */
export type Opts = { num(key: string): number | null; bool(key: string): boolean; str(key: string): string };

export function resolveOptions(item: Item, settings: KeySettings): Opts {
	const def = new Map((item.options ?? []).map((o) => [o.key, o.default]));
	return {
		num(key) {
			const raw = settings[key];
			if (raw !== undefined && raw !== null && raw !== "") {
				const n = Number(raw);
				if (Number.isFinite(n)) return n;
			}
			const d = def.get(key);
			return typeof d === "number" ? d : null;
		},
		bool(key) {
			const raw = settings[key];
			if (typeof raw === "boolean") return raw;
			return def.get(key) === true;
		},
		str(key) {
			const raw = settings[key];
			if (typeof raw === "string" && raw !== "") return raw;
			const d = def.get(key);
			return typeof d === "string" ? d : "";
		},
	};
}

const V = "vehicle.state";
const has = (f: Frame, path: string) => pick(f, path) != null;
// Rounded down like the game shows it (99.67 is 99%, not 100%).
const pct = (g: any) => (g && g.max > 0 ? Math.floor((100 * g.current) / g.max + 1e-4) : undefined);

const FLASH: Option = { key: "flash", label: "Flash when critical", type: "checkbox", default: true };
const OFF_ORANGE: Option = { key: "offOrange", label: "Show OFF in orange while the ship is powered", type: "checkbox", default: true };

/** A warning light that is lit in any way (nominal, minor or major), i.e. its system is running. */
const lit = (f: Frame, key: string) => {
	const s = String(pick(f, `${V}.annunciators.${key}`) ?? "");
	return s !== "" && !s.endsWith("_OFF") && !s.endsWith("_UNSPECIFIED");
};

/**
 * True when the ship is powered up (the "U" power toggle). Telemetry has no direct flag for this:
 * the power plant and the PWR light stay on in a cold ship, and the per-system power flags do not
 * clear on power-down. RADR (sensors) follows it in both captured sequences (U, and flight-ready),
 * and THR covers engines; WPN can briefly report "nominal" in a cold ship at seat-in, so it is not used.
 */
// SHLD too: some ships never light RADR (Ironclad, 20 Dec 2026), so engines off looked like a dead ship. SHLD goes
// off with ship power and stays lit with engines off.
const shipPowered = (f: Frame) => ["radr", "thr", "shld"].some((k) => lit(f, k));

/** State for a system that is off: orange when the ship is powered and the option is on, else gray. */
const offState = (f: Frame, o: Opts): State => (o.bool("offOrange") && shipPowered(f) ? "warn" : "off");

/** State for a value that is bad when LOW. */
function lowState(v: number, o: Opts): { state: State; blink: boolean } {
	const crit = o.num("critBelow");
	const warn = o.num("warnBelow");
	if (crit !== null && v <= crit) return { state: "bad", blink: o.bool("flash") };
	if (warn !== null && v <= warn) return { state: "warn", blink: false };
	return { state: "ok", blink: false };
}

/** State for a value that is bad when HIGH. `base` is used when within limits. */
function highState(v: number, o: Opts, base: State = "ok"): { state: State; blink: boolean } {
	const crit = o.num("critAbove");
	const warn = o.num("warnAbove");
	if (crit !== null && v >= crit) return { state: "bad", blink: o.bool("flash") };
	if (warn !== null && v >= warn) return { state: "warn", blink: false };
	return { state: base, blink: false };
}

/** Combines low and high limits; whichever is worse wins. */
function rangeState(v: number, o: Opts, base: State): { state: State; blink: boolean } {
	const lo = lowState(v, o);
	const hi = highState(v, o, base);
	const rank = (s: State) => (s === "bad" ? 2 : s === "warn" ? 1 : 0);
	if (rank(lo.state) >= rank(hi.state) && rank(lo.state) > 0) return lo;
	return hi;
}

const lowOptions = (warn: number | null, crit: number | null, unit: string): Option[] => [
	{ key: "warnBelow", label: "Warn at or below", type: "number", default: warn, unit },
	{ key: "critBelow", label: "Critical at or below", type: "number", default: crit, unit },
	FLASH,
];
const highOptions = (warn: number | null, crit: number | null, unit: string): Option[] => [
	{ key: "warnAbove", label: "Warn at or above", type: "number", default: warn, unit },
	{ key: "critAbove", label: "Critical at or above", type: "number", default: crit, unit },
	FLASH,
];

// ---- builders --------------------------------------------------------------

/**
 * Ship warning lights. Two kinds:
 * - "system" lights (PWR, SHLD, WPN, THR, QDRV, COOL, RADR) read as ON / OFF, with the game's
 *   minor/major states shown as CAUTION (amber) / FAULT (red);
 * - "threat" lights (HIT, MISL, PROX) are dark until the game raises them, then red and flashing.
 */
/** Power flag that tells whether a warning light's system is running. */
const POWER_FLAG: Record<string, string> = { wpn: "weapons", shld: "shield_generators", cool: "coolers" };

function annunciator(key: string, label: string, icon: string, kind: "system" | "threat", alertText = "WARNING"): Item {
	return {
		id: `ann.${key}`,
		icon,
		group: "warning",
		label,
		name: `${label} ${kind === "threat" ? "warning" : "status"} light${key === "pwr" ? " (power plant)" : ""}`,
		options:
			kind === "threat"
				? [{ key: "flash", label: "Flash when raised", type: "checkbox", default: true }]
				: [key === "qdrv" ? { ...OFF_ORANGE, default: false } : OFF_ORANGE, { key: "flash", label: "Flash when the game flashes it", type: "checkbox", default: true }],
		read: (f, o) => {
			if (!has(f, `${V}.annunciators`)) return undefined;
			const s = String(pick(f, `${V}.annunciators.${key}`) ?? "");
			const flashing = s.endsWith("_FLASHING");
			const minor = s.includes("MINOR");
			const major = s.includes("MAJOR");
			if (kind === "threat") {
				if (minor || major) return { lines: [label, alertText], state: "bad", blink: o.bool("flash") };
				return { lines: [label, ""], state: "idle" };
			}
			if (major) return { lines: [label, "FAULT"], state: "bad", blink: flashing && o.bool("flash") };
			if (minor) return { lines: [label, "CAUTION"], state: "warn", blink: flashing && o.bool("flash") };
			// PLNT (power plant) and the lights that define "powered up" (RADR, ENG) show their own light.
			// Other lights also need a powered-up ship (WPN can read "nominal" in a cold ship at seat-in).
			const own = key === "pwr" || key === "radr" || key === "thr";
			// WPN, SHLD and COOL can read OFF while their system is running (COOL never seems to light):
			// fall back to the system's power flag while the ship is powered up.
			const flag = POWER_FLAG[key];
			const on = (s.endsWith("NOMINAL") && (own || shipPowered(f))) || (!!flag && shipPowered(f) && pick(f, `${V}.power.${flag}`) === true);
			return on ? { lines: [label, "ON"], state: "ok" } : { lines: [label, "OFF"], state: offState(f, o) };
		},
	};
}

/** A true/false field. `needs` is the parent that must exist for the value to mean anything. */
function flag(id: string, icon: string, group: GroupId, label: string, name: string, path: string, needs: string, on = "ON", off = "OFF"): Item {
	return {
		id,
		icon,
		group,
		label,
		name,
		read: (f) => {
			if (!has(f, needs)) return undefined;
			return pick(f, path) === true ? { lines: [label, on], state: "ok" } : { lines: [label, off], state: "off" };
		},
	};
}

/** A ship power switch (engines, shields, weapons). */
function powerFlag(id: string, icon: string, label: string, name: string, key: string): Item {
	return {
		id,
		icon,
		group: "ship",
		label,
		name,
		options: [OFF_ORANGE],
		read: (f, o) => {
			if (!has(f, `${V}.power`)) return undefined;
			// The flags stay set after a full power-down, so the ship must also be powered up.
			const on = pick(f, `${V}.power.${key}`) === true && shipPowered(f);
			return on ? { lines: [label, "ON"], state: "ok" } : { lines: [label, "OFF"], state: offState(f, o) };
		},
	};
}

/** Flight-assist settings report `enabled` (switched on) and `active` (currently in effect). */
function assist(key: string, label: string, name: string, icon: string): Item {
	return {
		id: `ifcs.${key}`,
		icon,
		group: "assist",
		label,
		name,
		options: [OFF_ORANGE],
		read: (f, o) => {
			if (!has(f, `${V}.flight.settings`)) return undefined;
			const a = pick(f, `${V}.flight.settings.${key}`);
			if (!a?.enabled) return { lines: [label, "OFF"], state: offState(f, o) };
			// Enabled but not in effect right now (e.g. G-safe during boost): informational, not a fault.
			return a.active ? { lines: [label, "ON"], state: "ok" } : { lines: [label, "STANDBY"], state: "info" };
		},
	};
}

function deployment(key: string, label: string, name: string, icon: string): Item {
	return {
		id: `deploy.${key}`,
		icon,
		group: "ship",
		label,
		name,
		options: [{ key: "flash", label: "Flash while moving", type: "checkbox", default: true }],
		read: (f, o) => {
			if (!has(f, `${V}.flight.state`)) return undefined;
			const s = String(pick(f, `${V}.flight.state.${key}`) ?? "");
			if (s.endsWith("_DEPLOYED")) return { lines: [label, "DOWN"], state: "ok" };
			if (s.endsWith("_DEPLOYING")) return { lines: [label, "LOWERING"], state: "warn", blink: o.bool("flash") };
			if (s.endsWith("_RETRACTING")) return { lines: [label, "RAISING"], state: "warn", blink: o.bool("flash") };
			if (s.endsWith("_RETRACTED")) return { lines: [label, "UP"], state: "off" };
			return { lines: [label, "—"], state: "off" };
		},
	};
}

function gaugePct(key: string, label: string, name: string, warn: number, crit: number, icon: string): Item {
	return {
		id: `vital.${key}`,
		icon,
		group: "vital",
		label,
		name,
		options: lowOptions(warn, crit, "%"),
		read: (f, o) => {
			const p = pct(pick(f, `actor.vitals.${key}`));
			if (p === undefined) return undefined;
			return { lines: [label, `${p}%`], ...lowState(p, o) };
		},
	};
}

function countermeasure(type: "DECOY" | "NOISE", label: string, name: string, warn: number, icon: string): Item {
	return {
		id: `cm.${type.toLowerCase()}`,
		icon,
		group: "combat",
		label,
		name,
		options: lowOptions(warn, 0, ""),
		read: (f, o) => {
			const list = pick(f, "weapons.countermeasures");
			if (!Array.isArray(list) || !has(f, V)) return undefined;
			const amount = list.find((c: any) => String(c.type).endsWith(type))?.amount ?? 0;
			const s = lowState(amount, o);
			return { lines: [label, String(amount)], state: s.state === "ok" ? "info" : s.state, blink: s.blink };
		},
	};
}

/** A 0..1 vehicle fuel level shown as a percentage. */
function fuel(id: string, key: string, label: string, name: string, warn: number, crit: number): Item {
	return {
		id,
		icon: key === "quantum_fuel" ? "quantum" : "boost",
		group: "ship",
		label,
		name,
		options: lowOptions(warn, crit, "%"),
		read: (f, o) => {
			if (!has(f, `${V}.flight.instruments`)) return undefined;
			const v = pick(f, `${V}.flight.instruments.${key}`);
			if (typeof v !== "number") return { lines: [label, "NONE"], state: "off" };
			const p = Math.round(100 * v);
			return { lines: [label, `${p}%`], ...lowState(p, o) };
		},
	};
}

/** A plain text field; `fmt` turns the value into the second line (undefined = no data). */
function text(id: string, icon: string, group: GroupId, label: string, name: string, path: string, fmt: (v: any, f: Frame) => string | undefined, state: State = "info"): Item {
	return {
		id,
		icon,
		group,
		label,
		name,
		read: (f) => {
			const v = pick(f, path);
			const t = fmt(v, f);
			return t === undefined ? undefined : { lines: [label, t], state };
		},
	};
}

const enumText = (prefix: string) => (v: any) => {
	const s = String(v ?? "").replace(prefix, "");
	return s && s !== "UNSPECIFIED" ? s.replace(/_/g, " ") : undefined;
};

// ---- catalog ---------------------------------------------------------------

export const ITEMS: Item[] = [
	annunciator("pwr", "PLNT", "power", "system"),
	annunciator("wpn", "WPN", "crosshair", "system"),
	annunciator("shld", "SHLD", "shield", "system"),
	annunciator("thr", "ENG", "thruster", "system"),
	annunciator("qdrv", "QDRV", "quantum", "system"),
	annunciator("cool", "COOL", "snowflake", "system"),
	annunciator("hit", "HIT", "impact", "threat", "HIT"),
	annunciator("misl", "MISL", "missile", "threat", "MISSILE"),
	annunciator("prox", "PROX", "proximity", "threat", "PROXIMITY"),
	annunciator("radr", "RADR", "radar", "system"),

	deployment("gear", "GEAR", "Landing gear", "gear"),
	deployment("vtol", "VTOL", "VTOL", "vtol"),
	deployment("transformation", "TRANSFORM", "Transformation (ship mode change)", "mode"),
	fuel("ship.fuel.h2", "hydrogen_fuel", "H2 FUEL", "Hydrogen fuel", 25, 10),
	fuel("ship.fuel.qt", "quantum_fuel", "QT FUEL", "Quantum fuel", 25, 10),
	{
		id: "ship.health",
		icon: "health",
		group: "ship",
		label: "HULL",
		name: "Hull health",
		options: lowOptions(50, 25, "%"),
		read: (f, o) => {
			const h = pick(f, `${V}.health`);
			if (typeof h !== "number") return undefined;
			const p = Math.round(100 * h);
			return { lines: ["HULL", `${p}%`], ...lowState(p, o) };
		},
	},
	text("ship.atmo", "air", "ship", "ATMO", "Atmospheric density", `${V}.flight.instruments.atmospheric_density`, (v) => (typeof v === "number" ? `${v.toFixed(3)} kg/m³` : undefined)),
	{
		id: "ship.doors",
		icon: "door",
		group: "ship",
		label: "DOORS",
		name: "Doors open / closed",
		read: (f) => {
			const s = String(pick(f, `${V}.doors.open_state`) ?? "");
			if (!has(f, `${V}.doors`)) return undefined;
			return s.endsWith("OPENED") ? { lines: ["DOORS", "OPEN"], state: "warn" } : s.endsWith("CLOSED") ? { lines: ["DOORS", "CLOSED"], state: "ok" } : { lines: ["DOORS", "—"], state: "off" };
		},
	},
	{
		id: "ship.doorlocks",
		icon: "lock",
		group: "ship",
		label: "LOCKS",
		name: "Door locks",
		read: (f) => {
			const s = String(pick(f, `${V}.doors.lock_state`) ?? "");
			if (!has(f, `${V}.doors`)) return undefined;
			return s.endsWith("UNLOCKED") ? { lines: ["LOCKS", "UNLOCKED"], state: "warn" } : s.endsWith("LOCKED") ? { lines: ["LOCKS", "LOCKED"], state: "ok" } : { lines: ["LOCKS", "—"], state: "off" };
		},
	},
	{
		id: "ship.mastermode",
		icon: "mode",
		group: "ship",
		label: "MODE",
		name: "Master mode (spooling)",
		read: (f) => {
			const mm = pick(f, `${V}.master_mode`);
			if (!mm) return undefined;
			const m = String(mm.mode ?? "").replace("VEHICLE_MASTER_MODE_", "").replace("NAVIGATION", "NAV");
			if (!m || m === "UNSPECIFIED") return undefined;
			return mm.spooled === false ? { lines: [m, "SPOOLING"], state: "warn", blink: true } : { lines: ["MODE", m], state: "info" };
		},
	},
	{
		id: "ship.landed",
		icon: "landing",
		group: "ship",
		label: "SHIP",
		name: "Landed / flying",
		read: (f) => {
			if (!has(f, `${V}.flight.state`)) return undefined;
			return pick(f, `${V}.flight.state.is_landed`) ? { lines: ["SHIP", "LANDED"], state: "ok" } : { lines: ["SHIP", "FLYING"], state: "info" };
		},
	},
	{
		id: "ship.power",
		icon: "power",
		group: "ship",
		label: "POWER",
		name: "Ship power (power toggle)",
		read: (f) => {
			if (!has(f, `${V}.annunciators`)) return undefined;
			return shipPowered(f) ? { lines: ["POWER", "ON"], state: "ok" } : { lines: ["POWER", "OFF"], state: "off" };
		},
	},
	{
		id: "ship.flightready",
		icon: "flightready",
		group: "ship",
		label: "FLIGHT",
		name: "Flight ready",
		read: (f) => {
			if (!has(f, `${V}.annunciators`)) return undefined;
			if (shipPowered(f) && lit(f, "thr") && pick(f, `${V}.power.engines`) === true) return { lines: ["FLIGHT", "READY"], state: "ok" };
			if (shipPowered(f)) return { lines: ["FLIGHT", "NOT READY"], state: "warn" };
			return { lines: ["FLIGHT", "COLD"], state: "off" };
		},
	},
	powerFlag("power.engines", "engine", "ENGINES", "Engines power", "engines"),
	powerFlag("power.shields", "shield", "SHIELDS", "Shield generators power", "shield_generators"),
	powerFlag("power.weapons", "bolt", "WEAPONS", "Weapons power", "weapons"),
	powerFlag("power.plants", "power", "PLANTS", "Power plants", "powerplants"),
	powerFlag("power.coolers", "snowflake", "COOLERS", "Coolers power", "coolers"),
	powerFlag("power.sensors", "radar", "SENSORS", "Radar and sensors power", "sensors"),
	powerFlag("power.lifesupport", "air", "LIFE SUP", "Life support power", "life_support"),
	powerFlag("power.gravity", "gravity", "GRAV GEN", "Gravity generators power", "gravity_generators"),
	powerFlag("power.emitters", "shield", "EMITTERS", "Shield emitters power", "shield_emitters"),
	flag("ship.lights", "light", "ship", "LIGHTS", "Ship lights", `${V}.lights_enabled`, V),
	{
		id: "ship.name",
		icon: "ship",
		group: "ship",
		label: "SHIP",
		name: "Ship name",
		read: (f) => {
			const cls = pick(f, `${V}.class_name`);
			if (!cls) return undefined;
			const [maker, ...rest] = String(cls).split("_");
			return { lines: [rest.length ? maker : "SHIP", rest.join(" ") || maker], state: "info" };
		},
	},

	countermeasure("DECOY", "DECOY", "Decoy count", 10, "flare"),
	countermeasure("NOISE", "NOISE", "Noise count", 1, "noise"),
	{
		id: "weapons.ready",
		icon: "crosshair",
		group: "combat",
		label: "GUNS",
		name: "Weapons ready",
		read: (f) => {
			const list = pick(f, "weapons.weapons");
			if (!Array.isArray(list) || list.length === 0 || !has(f, V)) return undefined;
			const ready = list.filter((w: any) => w.ready_to_fire).length;
			const state: State = ready === list.length ? "ok" : ready === 0 ? "off" : "warn";
			return { lines: ["GUNS", `${ready}/${list.length} READY`], state };
		},
	},
	flag("weapons.gimbals", "gimbal", "combat", "GIMBALS", "Gimbals locked", "weapons.settings.gimbals_locked", V, "LOCKED", "FREE"),
	text("weapons.preset", "crosshair", "combat", "PRESET", "Weapon preset group", "weapons", (w) => (w && (w.preset_name || w.preset_index != null) ? w.preset_name || `#${Number(w.preset_index) + 1}` : undefined)),
	{
		id: "weapons.powered",
		icon: "bolt",
		group: "combat",
		label: "WPN PWR",
		name: "Weapons powered (count)",
		read: (f) => {
			const list = pick(f, "weapons.weapons");
			if (!Array.isArray(list) || !list.length) return undefined;
			const n = list.filter((w: any) => w.is_powered).length;
			return { lines: ["WPN PWR", `${n}/${list.length}`], state: n === list.length ? "ok" : n === 0 ? "off" : "warn" };
		},
	},
	flag("weapons.stagger", "crosshair", "combat", "STAGGER", "Staggered fire", "weapons.settings.staggered_fire", "weapons.settings"),
	flag("weapons.lagpips", "crosshair", "combat", "LAG PIPS", "Lag compensation pips", "weapons.settings.use_lag_pips", "weapons.settings"),
	flag("weapons.singlepip", "crosshair", "combat", "1 PIP", "Single combined pip", "weapons.settings.use_single_pips", "weapons.settings"),
	flag("weapons.fadingpips", "crosshair", "combat", "FADE PIP", "Fading pips", "weapons.settings.use_fading_pips", "weapons.settings"),
	flag("weapons.precision", "crosshair", "combat", "PRECISN", "Precision lines", "weapons.settings.precision_lines", "weapons.settings"),
	flag("weapons.magnified", "eye", "combat", "MAGNIFY", "Magnified weapon UI", "weapons.settings.magnified_ui", "weapons.settings"),
	flag("weapons.convergence", "crosshair", "combat", "CONVERGE", "Fallback convergence distance", "weapons.settings.fallback_convergence_distance", "weapons.settings"),
	{
		id: "boost",
		icon: "boost",
		group: "combat",
		label: "BOOST",
		name: "Boost reserves",
		options: [
			{ key: "warnBelow", label: "Warn at or below", type: "number", default: 25, unit: "%" },
			{ key: "critBelow", label: "Critical at or below", type: "number", default: null, unit: "%" },
			{ key: "flash", label: "Flash when critical (or game reports critical)", type: "checkbox", default: true },
		],
		read: (f, o) => {
			const b = pick(f, `${V}.flight.instruments.boost`);
			if (!b) return undefined;
			const p = Math.round(100 * (b.reserves ?? 0));
			if (b.critical) return { lines: ["BOOST", `${p}%`], state: "bad", blink: o.bool("flash") };
			const s = lowState(p, o);
			return { lines: ["BOOST", `${p}%`], state: s.state === "ok" && b.engaged ? "info" : s.state, blink: s.blink };
		},
	},

	assist("ifcs_coupled", "COUPLED", "Coupled mode", "coupled"),
	assist("ifcs_speed_limiter", "LIMITER", "Speed limiter", "limiter"),
	assist("ifcs_g_safe", "G-SAFE", "G-safe", "gsafe"),
	assist("ifcs_esp", "ESP", "ESP", "esp"),
	assist("ifcs_proximity_assist", "PROX AST", "Proximity assist", "proximity"),
	assist("ifcs_proximity_assist_landing", "LAND AST", "Proximity assist (landing)", "landing"),
	assist("ifcs_gravity_compensation", "GRAV CMP", "Gravity compensation", "gravity"),
	assist("ifcs_cruise_mode", "CRUISE", "Cruise control", "speed"),
	assist("ifcs_stability", "STABILITY", "Stability assist", "coupled"),
	assist("ifcs_core", "IFCS", "IFCS core", "flightready"),
	assist("ifcs_wind_compensation", "WIND CMP", "Wind compensation", "air"),
	assist("ifcs_command_behaviour", "CMD BHV", "Command behaviour (control surfaces)", "heading"),
	flag("ifcs.brakeboost", "boost", "assist", "BRK BOOST", "Spacebrake engages boost", `${V}.flight.settings.ifcs_spacebreak_enables_boost`, `${V}.flight.settings`),
	flag("ifcs.gsafeboost", "gsafe", "assist", "GSAFE BST", "G-safe off while boosting", `${V}.flight.settings.ifcs_g_safe_disabled_by_boost`, `${V}.flight.settings`),
	flag("hud.scm", "eye", "assist", "ADV HUD", "Advanced HUD (SCM)", `${V}.flight.settings.advanced_hud_enabled_scm`, `${V}.flight.settings`),
	flag("hud.nav", "eye", "assist", "NAV HUD", "Advanced HUD (NAV)", `${V}.flight.settings.advanced_hud_enabled_nav`, `${V}.flight.settings`),
	flag("hud.labels", "eye", "assist", "LABELS", "HUD target / waypoint labels", `${V}.flight.settings.advanced_hud_labels`, `${V}.flight.settings`),
	flag("hud.course", "heading", "assist", "COURSE", "Course prediction", `${V}.flight.settings.course_prediction`, `${V}.flight.settings`),
	{
		id: "ship.nightvision",
		icon: "nightvision",
		group: "assist",
		label: "NIGHT VIS",
		name: "Night vision (canopy / turret)",
		read: (f) => {
			const t = pick(f, "turret.light_amplification"), c = pick(f, `${V}.flight.settings.flight_light_amplification`);
			if (t == null && c == null) return undefined;
			return t === true || c === true ? { lines: ["NIGHT VIS", "ON"], state: "ok" } : { lines: ["NIGHT VIS", "OFF"], state: "off" };
		},
	},

	gaugePct("health", "HEALTH", "Health", 60, 30, "health"),
	gaugePct("oxygen", "O2", "Oxygen", 50, 20, "oxygen"),
	gaugePct("hunger", "FOOD", "Hunger", 30, 10, "food"),
	gaugePct("thirst", "WATER", "Thirst (hydration)", 30, 10, "water"),
	{
		id: "vital.heartrate",
		icon: "heart",
		group: "vital",
		label: "HEART",
		name: "Heart rate",
		options: highOptions(null, null, "bpm"),
		read: (f, o) => {
			const bpm = pick(f, "actor.vitals.heart_rate");
			if (typeof bpm !== "number" || !has(f, "actor.vitals")) return undefined;
			return { lines: ["HEART", `${Math.round(bpm)} bpm`], ...highState(bpm, o, "info") };
		},
	},
	{
		id: "vital.bodytemp",
		icon: "thermometer",
		group: "vital",
		label: "BODY",
		name: "Body temperature",
		options: [
			{ key: "warnBelow", label: "Warn at or below", type: "number", default: 36, unit: "°C" },
			{ key: "critBelow", label: "Critical at or below", type: "number", default: 35, unit: "°C" },
			{ key: "warnAbove", label: "Warn at or above", type: "number", default: 38, unit: "°C" },
			{ key: "critAbove", label: "Critical at or above", type: "number", default: 39, unit: "°C" },
			FLASH,
		],
		read: (f, o) => {
			const t = pick(f, "actor.vitals.body_temperature.current");
			if (typeof t !== "number" || !has(f, "actor.vitals")) return undefined;
			return { lines: ["BODY", `${t.toFixed(1)}°C`], ...rangeState(t, o, "ok") };
		},
	},
	{
		id: "env.pressure",
		icon: "air",
		group: "vital",
		label: "PRESSURE",
		name: "Atmospheric pressure",
		options: lowOptions(null, null, "atm"),
		read: (f, o) => {
			const v = pick(f, "actor.vitals.pressure");
			if (typeof v !== "number") return undefined;
			return { lines: ["PRESSURE", `${v.toFixed(2)} atm`], ...lowState(v, o) };
		},
	},
	{
		id: "env.radiation",
		icon: "impact",
		group: "vital",
		label: "RADIATION",
		name: "Radiation exposure rate",
		options: highOptions(null, null, ""),
		read: (f, o) => {
			const v = pick(f, "actor.environment.ambient_radiation_rate");
			if (typeof v !== "number") return undefined;
			return { lines: ["RADIATION", v < 10 ? v.toFixed(2) : String(Math.round(v))], ...highState(v, o, v > 0 ? "warn" : "ok") };
		},
	},
	{
		id: "vital.intox",
		icon: "health",
		group: "vital",
		label: "INTOX",
		name: "Intoxication level",
		read: (f) => {
			const v = pick(f, "actor.vitals.intoxication_level");
			if (typeof v !== "number" || !has(f, "actor.vitals")) return undefined;
			const t = ["SOBER", "MILD", "INTOXICATED", "OVERDOSE"][v] ?? String(v);
			return { lines: ["INTOX", t], state: v >= 3 ? "bad" : v >= 2 ? "warn" : v === 1 ? "info" : "ok", blink: v >= 3 };
		},
	},
	text("actor.name", "person", "vital", "PLAYER", "Player name", "actor.state.player_name", (v) => (v ? String(v) : undefined)),
	text("actor.locomotion", "person", "vital", "MOVING", "On foot / EVA / seated", "actor.state.locomotion", enumText("ACTOR_LOCOMOTION_STATE_")),
	text("actor.role", "person", "vital", "ROLE", "Crew role (pilot, gunner, crew)", "actor.state.crew_role", enumText("ACTOR_CREW_ROLE_")),
	text("actor.seat", "person", "vital", "SEAT", "Seat name", "actor.state.seat_name", (v) => (v ? String(v) : undefined)),
	text("game.mode", "map", "vital", "GAME", "Game mode", "game.game_mode", (v) => (v ? String(v).toUpperCase() : undefined)),
	text("game.menu", "mobiglas", "vital", "MENU", "Game menu open", "game", (g) => (g ? (g.menu_open ? "OPEN" : "CLOSED") : undefined)),
	flag("env.air", "air", "vital", "AIR", "Breathable air", "actor.environment.breathable_atmosphere", "actor.environment", "BREATHABLE", "NONE"),
	{
		id: "env.temp",
		icon: "outside",
		group: "vital",
		label: "OUTSIDE",
		name: "Outside temperature",
		options: [
			{ key: "warnBelow", label: "Warn at or below", type: "number", default: null, unit: "°C" },
			{ key: "critBelow", label: "Critical at or below", type: "number", default: null, unit: "°C" },
			{ key: "warnAbove", label: "Warn at or above", type: "number", default: null, unit: "°C" },
			{ key: "critAbove", label: "Critical at or above", type: "number", default: null, unit: "°C" },
			FLASH,
		],
		read: (f, o) => {
			const t = pick(f, "actor.environment.external_temperature");
			if (typeof t !== "number" || !has(f, "actor.environment")) return undefined;
			return { lines: ["OUTSIDE", `${Math.round(t)}°C`], ...rangeState(t, o, "info") };
		},
	},
	{
		id: "vital.gravity",
		icon: "gravity",
		group: "vital",
		label: "GRAVITY",
		name: "Gravity",
		options: highOptions(null, null, "g"),
		read: (f, o) => {
			const g = pick(f, "actor.vitals.gravity");
			if (typeof g !== "number" || !has(f, "actor.vitals")) return undefined;
			return { lines: ["GRAVITY", `${g.toFixed(2)} g`], ...highState(g, o, "info") };
		},
	},
	// ---- Star Citizen 5.0 -----------------------------------------------------
	{
		id: "qt.state",
		icon: "quantum",
		group: "ship",
		label: "QUANTUM",
		name: "Quantum travel (state, spool, ETA)",
		read: (f) => {
			const qt = pick(f, `${V}.quantum_travel`);
			if (!qt) return undefined;
			const st = String(qt.state ?? "").replace("QUANTUM_TRAVEL_STATE_", "");
			const eta = typeof qt.eta_seconds === "number" ? qt.eta_seconds : undefined;
			const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
			switch (st) {
				case "TRAVELING":
					return { lines: ["QUANTUM", eta !== undefined ? `ETA ${mmss(eta)}` : "TRAVEL"], state: "info" };
				case "ALIGNING":
					return { lines: ["QUANTUM", `ALIGN ${Math.round(100 * (qt.calibration_ratio ?? 0))}%`], state: "warn" };
				case "IDLE":
					return (qt.spool_ratio ?? 0) > 0 && (qt.spool_ratio ?? 0) < 1
						? { lines: ["QUANTUM", `SPOOL ${Math.round(100 * qt.spool_ratio)}%`], state: "warn" }
						: { lines: ["QUANTUM", "READY"], state: "ok" };
				case "COOLDOWN":
					return { lines: ["QUANTUM", "COOLDOWN"], state: "warn" };
				default:
					return { lines: ["QUANTUM", "OFF"], state: "off" };
			}
		},
	},
	{
		id: "ship.mastermode",
		icon: "mode",
		group: "ship",
		label: "MODE",
		name: "Master mode (NAV / SCM / stealth)",
		read: (f) => {
			const m = String(pick(f, `${V}.master_mode.mode`) ?? "").replace("VEHICLE_MASTER_MODE_", "");
			if (!m || m === "UNSPECIFIED") return undefined;
			return { lines: ["MODE", m === "NAVIGATION" ? "NAV" : m], state: m === "STEALTH" ? "warn" : "info" };
		},
	},
	{
		id: "ship.hull",
		icon: "ship",
		group: "ship",
		label: "HULL",
		name: "Hull health",
		options: lowOptions(50, 25, "%"),
		read: (f, o) => {
			const h = pick(f, `${V}.health`);
			if (typeof h !== "number") return undefined;
			const p = Math.round(h <= 1 ? h * 100 : h);
			return { lines: ["HULL", `${p}%`], ...lowState(p, o) };
		},
	},
	{
		id: "ship.shieldlevel",
		icon: "shield",
		group: "ship",
		label: "SHIELDS",
		name: "Shield level",
		options: lowOptions(40, 15, "%"),
		read: (f, o) => {
			const s = pick(f, `${V}.shields.level`);
			if (typeof s !== "number") return undefined;
			const p = Math.round(s <= 1 ? s * 100 : s);
			return { lines: ["SHIELDS", `${p}%`], ...lowState(p, o) };
		},
	},
	{
		id: "player.crimestat",
		icon: "triangle",
		group: "vital",
		label: "CRIME",
		name: "CrimeStat",
		read: (f) => {
			if (!has(f, "actor.state")) return undefined;
			const c = Number(pick(f, "actor.state.crime_stat") ?? 0);
			return { lines: ["CRIME", c > 0 ? `STAT ${c}` : "CLEAR"], state: c >= 3 ? "bad" : c > 0 ? "warn" : "ok" };
		},
	},
	{
		id: "loc.armistice",
		icon: "shield",
		group: "vital",
		label: "ARMISTICE",
		name: "Armistice zone",
		read: (f) => {
			const loc = pick(f, "actor.state.location");
			if (!loc) return undefined;
			return loc.armistice_zone ? { lines: ["ARMISTICE", "YES"], state: "ok" } : { lines: ["ARMISTICE", "NO"], state: "off" };
		},
	},
	{
		id: "loc.name",
		icon: "landing",
		group: "vital",
		label: "LOCATION",
		name: "Location (nearest named place)",
		read: (f) => {
			const h = pick(f, "actor.state.location.hierarchy");
			if (!Array.isArray(h) || h.length === 0) return undefined;
			const name = String(h[h.length - 1]?.display_name ?? "").toUpperCase();
			return name ? { lines: [String(h[h.length - 2]?.display_name ?? "LOCATION").toUpperCase().slice(0, 12), name.slice(0, 14)], state: "info" } : undefined;
		},
	},
	{
		id: "player.opmode",
		icon: "mode",
		group: "vital",
		label: "OPERATOR",
		name: "Operator mode (flight, combat, mining...)",
		read: (f) => {
			const m = String(pick(f, "actor.state.operator_mode") ?? "").replace("ACTOR_OPERATOR_MODE_", "");
			if (!m || m === "UNSPECIFIED") return undefined;
			const short: Record<string, string> = { QUANTUM_NAVIGATION: "QUANTUM", INACTIVE: "—" };
			return { lines: ["OPERATOR", short[m] ?? m], state: m === "COMBAT" || m === "MISSILE" ? "warn" : "info" };
		},
	},
	// ---- Death counter (game events, kept on this PC; resets by double press or after the game is closed a while)
	{
		id: "deaths",
		icon: "vital",
		group: "vital",
		label: "DEATHS",
		name: "Death counter",
		press: "deathsReset",
		options: [
			{ key: "showDowns", label: "Also show downs (incapacitated)", type: "checkbox", default: true },
			{ key: "pressReset", label: "Press twice to reset", type: "checkbox", default: true },
		],
		read: (f, o) => {
			const d = pick(f, "sc_deaths") as { deaths?: number; downs?: number } | undefined;
			if (!d) return undefined;
			const deaths = d.deaths ?? 0, downs = d.downs ?? 0;
			return { lines: [o.bool("showDowns") ? `DEATHS · ${downs}↓` : "DEATHS", String(deaths)], state: deaths ? "bad" : "ok" };
		},
	},
	// ---- FleetYards.net ship details (opt-in in the Telemetry Link settings; public ship list, cached on this PC)
	{
		id: "fy.name",
		icon: "ship",
		group: "ship",
		label: "SHIP",
		name: "Ship model (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; return y ? { lines: [String(y.makerCode || "SHIP").toUpperCase().slice(0, 10), String(y.name).toUpperCase().slice(0, 14)], state: "info" } : undefined; },
	},
	{
		id: "fy.maker",
		icon: "ship",
		group: "ship",
		label: "MAKER",
		name: "Ship maker (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; return y && y.maker ? { lines: ["MAKER", String(y.maker).toUpperCase().slice(0, 14)], state: "info" } : undefined; },
	},
	{
		id: "fy.role",
		icon: "mode",
		group: "ship",
		label: "ROLE",
		name: "Ship role (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; const r = y && (y.role || y.classification); return r ? { lines: ["ROLE", String(r).toUpperCase().slice(0, 14)], state: "info" } : undefined; },
	},
	{
		id: "fy.crew",
		icon: "vital",
		group: "ship",
		label: "CREW",
		name: "Ship crew (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; if (!y || (y.crewMin == null && y.crewMax == null)) return undefined; const a = y.crewMin ?? y.crewMax, b = y.crewMax ?? a; return { lines: ["CREW", a === b ? String(a) : `${a}-${b}`], state: "info" }; },
	},
	{
		id: "fy.cargo",
		icon: "industrial",
		group: "ship",
		label: "CARGO",
		name: "Ship cargo capacity, SCU (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; return y && typeof y.cargo === "number" ? { lines: ["CARGO", `${Math.round(y.cargo)} SCU`], state: "info" } : undefined; },
	},
	{
		id: "fy.speed",
		icon: "speed",
		group: "ship",
		label: "SCM",
		name: "Ship SCM / max speed (FleetYards)",
		read: (f) => { const y = pick(f, "fleetyards") as any; return y && typeof y.scm === "number" ? { lines: [`SCM ${Math.round(y.scm)}`, typeof y.max === "number" ? `MAX ${Math.round(y.max)}` : "m/s"], state: "info" } : undefined; },
	},
	// ---- Sign in with FleetYards (optional; the user's own hangar, read-only, matched on this PC)
	{
		id: "fy.myship",
		icon: "ship",
		group: "ship",
		label: "MY SHIP",
		name: "My ship's name (FleetYards hangar)",
		read: (f) => {
			const a = pick(f, "fleetyards_account") as any, t = a && a.thisShip;
			if (!t) return undefined;
			if (!t.owned) return { lines: ["NOT IN", "MY HANGAR"], state: "off" };
			return { lines: [t.flagship ? "FLAGSHIP" : t.loaner ? "LOANER" : "MY SHIP", String(t.name || t.model).toUpperCase().slice(0, 14)], state: "info" };
		},
	},
	{
		id: "fy.hangar",
		icon: "ship",
		group: "ship",
		label: "HANGAR",
		name: "My hangar size (FleetYards)",
		read: (f) => { const a = pick(f, "fleetyards_account") as any; return a ? { lines: ["HANGAR", `${a.ships} SHIPS`], state: "info" } : undefined; },
	},
];

/** Game actions per item (TriggerGameAction names; an action the game does not offer shows on the key when pressed). */
const COMMANDS: Record<string, Command> = {
	// Prefer the G-safe toggle when the game offers it; otherwise send "off" when on, "on" when off.
	"ifcs.ifcs_g_safe": {
		prefer: "v_ifcs_toggle_gforce_safety",
		action: "v_ifcs_gsafe_on",
		whenOn: { path: `${V}.flight.settings.ifcs_g_safe.enabled`, action: "v_ifcs_gsafe_off" },
		confirm: `${V}.flight.settings.ifcs_g_safe`,
	},
	"ship.power": { action: "v_power_toggle", confirm: `${V}.annunciators.radr` },
	"ship.flightready": { action: "v_flightready", confirm: `${V}.annunciators.thr` },
	"deploy.gear": { action: "v_toggle_landing_system", confirm: `${V}.flight.state.gear` },
	"deploy.vtol": { action: "v_vtol_toggle", confirm: `${V}.flight.state.vtol` },
	"power.engines": { action: "v_power_toggle_thrusters", confirm: `${V}.power.engines` },
	"power.shields": { action: "v_power_toggle_shields", confirm: `${V}.power.shield_generators` },
	"power.weapons": { action: "v_power_toggle_weapons", confirm: `${V}.power.weapons` },
	"ship.lights": { action: "v_lights", confirm: `${V}.lights_enabled` },
	"ship.doors": { action: "v_toggle_all_doors", confirm: `${V}.doors.open_state` },
	"ship.doorlocks": { action: "v_toggle_all_doorlocks", confirm: `${V}.doors.lock_state` },
	"ship.nightvision": { action: "v_light_amplification_toggle", confirm: `${V}.flight.settings.flight_light_amplification` },
	"weapons.gimbals": { action: "v_weapon_gimbals_state_toggle", confirm: "weapons.settings.gimbals_locked" },
	"cm.decoy": { action: "v_weapon_countermeasure_decoy_launch", confirm: "weapons.countermeasures" },
	"cm.noise": { action: "v_weapon_countermeasure_noise_launch", confirm: "weapons.countermeasures" },
	"ifcs.ifcs_coupled": { action: "v_ifcs_vector_decoupling_toggle", confirm: `${V}.flight.settings.ifcs_coupled` },
	"ifcs.ifcs_speed_limiter": { action: "v_ifcs_speed_limiter_toggle", confirm: `${V}.flight.settings.ifcs_speed_limiter` },
	"ifcs.ifcs_esp": { action: "v_ifcs_toggle_esp", confirm: `${V}.flight.settings.ifcs_esp` },
	"ifcs.ifcs_proximity_assist": { action: "v_ifcs_proximity_assist_toggle", confirm: `${V}.flight.settings.ifcs_proximity_assist` },
};

const SEND: Option = { key: "sendCommand", label: "Pressing sends the game command", type: "checkbox", default: true };

for (const item of ITEMS) {
	const cmd = COMMANDS[item.id];
	if (!cmd) continue;
	item.command = cmd;
	item.options = [SEND, ...(item.options ?? [])];
}

for (const item of ITEMS) {
	if (item.group === "vital" && item.options?.some((o) => o.key.startsWith("crit"))) item.options = [...item.options, ...SOUND_OPTIONS];
}

export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
