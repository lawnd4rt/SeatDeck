import { action, DidReceiveSettingsEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import { hub, ships } from "../shared";
import { pick, type Frame } from "../telemetry/hub";
import { shipViewKey, type ShipViewData, type ShipViewOptions } from "../ui/shipview";

type Settings = { mode?: "picture" | "shields"; showName?: boolean; rotate?: string | number };
const V = "vehicle.state";
const ratio = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? (v > 1.0001 ? v / 100 : v) : undefined);
/** A warning light (HIT, MISL, PROX) is raised only at MINOR or MAJOR; NOMINAL means no warning. */
const raised = (f: Frame, k: string) => { const s = String(pick(f, `${V}.annunciators.${k}`) ?? ""); return s.includes("MINOR") || s.includes("MAJOR"); };

/** The ship you're in: its picture (if downloaded from FleetYards.net) with shield arcs and hull health. */
@action({ UUID: "com.lawnd4rt.seatdeck.shipview" })
export class ShipViewKey extends SingletonAction<Settings> {
	readonly #settings = new Map<string, Settings>();
	readonly #last = new Map<string, string>();
	#pics = new Map<string, string>();
	#gen = 0;

	constructor() {
		super();
		hub.on("frame", () => void this.#renderAll());
		hub.on("status", () => void this.#renderAll());
		ships.on("change", () => { this.#pics.clear(); void this.#renderAll(); });
	}

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#last.delete(ev.action.id);
		void this.#renderAll();
	}
	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		this.#settings.delete(ev.action.id);
		this.#last.delete(ev.action.id);
	}
	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#last.delete(ev.action.id);
		void this.#renderAll();
	}

	async #picture(sc: string): Promise<string | undefined> {
		if (this.#pics.has(sc)) return this.#pics.get(sc) || undefined;
		const png = await ships.keyImage(sc);
		const url = png ? `data:image/png;base64,${png.toString("base64")}` : "";
		this.#pics.set(sc, url);
		return url || undefined;
	}

	async #renderAll(): Promise<void> {
		if (!this.actions.some(() => true)) return;
		const gen = ++this.#gen;
		const f = hub.status.state === "live" ? hub.latest : undefined;
		const y = f ? (pick(f, "fleetyards") as { sc?: string; name?: string; hasImage?: boolean } | null) : null;
		const shields = f ? (pick(f, `${V}.shields`) as { level?: number; faces?: number[] } | undefined) : undefined;
		const d: ShipViewData = {
			seated: !!(f && pick(f, `${V}.class_name`)),
			name: y?.name ?? (f ? (pick(f, `${V}.name`) as string | undefined) : undefined),
			picture: y?.sc && y.hasImage ? await this.#picture(y.sc) : undefined,
			faces: Array.isArray(shields?.faces) ? shields!.faces.map((v) => ratio(v) ?? 0) : [],
			shieldLevel: ratio(shields?.level),
			hull: f ? ratio(pick(f, `${V}.health`)) : undefined,
			threat: !!f && (raised(f, "hit") || raised(f, "misl") || raised(f, "prox")),
		};
		if (gen !== this.#gen) return; // a newer draw started while the picture was loading
		for (const a of this.actions) {
			if (!a.isKey()) continue;
			const s = this.#settings.get(a.id) ?? {};
			const o: ShipViewOptions = { mode: s.mode === "picture" ? "picture" : "shields", showName: s.showName !== false, rotate: s.rotate === undefined || s.rotate === "" ? 90 : Number(s.rotate) || 0 };
			// Re-draw only when something visible changed (shields in 5% steps).
			const sig = JSON.stringify([o, d.seated, d.name, y?.sc, !!d.picture, d.faces.map((v) => Math.round(v * 20)), Math.round((d.shieldLevel ?? -1) * 20), Math.round((d.hull ?? -1) * 100), d.threat]);
			if (this.#last.get(a.id) === sig) continue;
			this.#last.set(a.id, sig);
			void a.setImage(shipViewKey(d, o));
		}
	}
}
