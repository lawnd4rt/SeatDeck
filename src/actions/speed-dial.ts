import { action, DialDownEvent, DialRotateEvent, DidReceiveSettingsEvent, SingletonAction, WillAppearEvent } from "@elgato/streamdeck";
import { hub } from "../shared";
import { pick, type Frame } from "../telemetry/hub";
import { mfdIcon } from "../ui/mfd";

type Units = "metric" | "alt";
type InstrumentSettings = { instrument?: string; units?: Units };

const I = "vehicle.state.flight.instruments";
/** Returned by the game when there is no reading (float max). */
const NO_READING = 1e30;

type Instrument = { id: string; title: string; icon: string; read: (f: Frame, alt: boolean) => string | undefined };

const num = (f: Frame, path: string): number | undefined => {
	const v = pick(f, path);
	return typeof v === "number" && Math.abs(v) < NO_READING ? v : undefined;
};

const distance = (m: number) => (Math.abs(m) >= 10_000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

export const INSTRUMENTS: Instrument[] = [
	{
		id: "speed",
		icon: "speed",
		title: "SPEED",
		read: (f, alt) => {
			const v = num(f, `${I}.speed`);
			if (v === undefined) return undefined;
			const s = alt ? v * 3.6 : v;
			return `${s < 10 ? s.toFixed(1) : Math.round(s)} ${alt ? "km/h" : "m/s"}`;
		},
	},
	{
		id: "radar_altitude",
		icon: "altitude",
		title: "RADAR ALT",
		read: (f) => {
			const v = num(f, `${I}.radar_altitude`);
			return v === undefined ? undefined : distance(v);
		},
	},
	{
		id: "altitude",
		icon: "altitude",
		title: "SEA LVL ALT",
		read: (f) => {
			const v = num(f, `${I}.altitude`);
			return v === undefined ? undefined : distance(v);
		},
	},
	{
		id: "vertical_speed",
		icon: "vsi",
		title: "VERT SPEED",
		read: (f) => {
			const v = num(f, `${I}.vertical_speed_indicator`);
			return v === undefined ? undefined : `${v > 0 ? "+" : ""}${Math.abs(v) < 10 ? v.toFixed(1) : Math.round(v)} m/s`;
		},
	},
	{
		id: "heading",
		icon: "heading",
		title: "HEADING",
		read: (f) => {
			const v = num(f, `${I}.heading`);
			return v === undefined ? undefined : `${String(Math.round(v) % 360).padStart(3, "0")}°`;
		},
	},
	{
		id: "g",
		icon: "gload",
		title: "G-LOAD",
		read: (f) => {
			const cur = num(f, `${I}.g_meter.current`);
			if (cur === undefined) return undefined;
			const max = num(f, `${I}.g_meter.max`);
			return max ? `${cur.toFixed(1)} / ${max.toFixed(1)} g` : `${cur.toFixed(1)} g`;
		},
	},
	{
		id: "boost",
		icon: "boost",
		title: "BOOST",
		read: (f) => {
			const r = num(f, `${I}.boost.reserves`);
			return r === undefined ? undefined : `${Math.round(r * 100)}%`;
		},
	},
	{
		id: "hydrogen_fuel",
		icon: "boost",
		title: "H2 FUEL",
		read: (f) => {
			const r = num(f, `${I}.hydrogen_fuel`);
			return r === undefined ? undefined : `${Math.round(r * 100)}%`;
		},
	},
	{
		id: "quantum_fuel",
		icon: "quantum",
		title: "QT FUEL",
		read: (f) => {
			const r = num(f, `${I}.quantum_fuel`);
			return r === undefined ? undefined : `${Math.round(r * 100)}%`;
		},
	},
	{
		id: "atmospheric_density",
		icon: "altitude",
		title: "ATMO",
		read: (f) => {
			const r = num(f, `${I}.atmospheric_density`);
			return r === undefined ? undefined : `${r.toFixed(3)} kg/m³`;
		},
	},
];

/**
 * A Stream Deck + dial showing one flight instrument.
 * Turn to change instrument; press to switch speed units (m/s, km/h).
 * Kept on the original "speed" UUID so dials placed with v0.1 keep working.
 */
@action({ UUID: "com.lawnd4rt.seatdeck.speed" })
export class FlightInstrumentDial extends SingletonAction<InstrumentSettings> {
	readonly #settings = new Map<string, InstrumentSettings>();
	readonly #last = new Map<string, string>();

	constructor() {
		super();
		hub.on("frame", () => this.#renderAll());
		hub.on("status", () => this.#renderAll());
	}

	override async onWillAppear(ev: WillAppearEvent<InstrumentSettings>): Promise<void> {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#last.delete(ev.action.id);
		this.#renderOne(ev.action.id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<InstrumentSettings>): void {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#renderOne(ev.action.id);
	}

	override async onDialRotate(ev: DialRotateEvent<InstrumentSettings>): Promise<void> {
		const s = ev.payload.settings;
		const i = Math.max(0, INSTRUMENTS.findIndex((x) => x.id === (s.instrument ?? "speed")));
		const next = INSTRUMENTS[(i + Math.sign(ev.payload.ticks) + INSTRUMENTS.length) % INSTRUMENTS.length];
		const updated = { ...s, instrument: next.id };
		this.#settings.set(ev.action.id, updated);
		await ev.action.setSettings(updated);
		this.#renderOne(ev.action.id);
	}

	override async onDialDown(ev: DialDownEvent<InstrumentSettings>): Promise<void> {
		const s = ev.payload.settings;
		const updated: InstrumentSettings = { ...s, units: s.units === "alt" ? "metric" : "alt" };
		this.#settings.set(ev.action.id, updated);
		await ev.action.setSettings(updated);
		this.#renderOne(ev.action.id);
	}

	#renderAll(): void {
		for (const id of this.#settings.keys()) this.#renderOne(id);
	}

	#renderOne(id: string): void {
		const s = this.#settings.get(id) ?? {};
		const inst = INSTRUMENTS.find((x) => x.id === (s.instrument ?? "speed")) ?? INSTRUMENTS[0];
		const live = hub.status.state === "live" && hub.latest && pick(hub.latest, "vehicle.state") != null;
		const value = (live && inst.read(hub.latest!, s.units === "alt")) || "—";
		const state = value === "—" ? "idle" : "info";
		const key = `${inst.title}|${value}|${state}`;
		if (this.#last.get(id) === key) return;
		this.#last.set(id, key);
		const a = this.actions.find((x) => x.id === id);
		if (a?.isDial()) void a.setFeedback({ title: inst.title, value, icon: mfdIcon(inst.icon, state) });
	}
}
