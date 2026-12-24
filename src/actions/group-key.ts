import { action, DidReceiveSettingsEvent, KeyDownEvent, SendToPluginEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { BUILT_IN_ALARM, playSound } from "../audio/player";
import { GROUPS, ITEM_BY_ID, ITEMS, resolveOptions, type Display, type GroupId, type Item, type KeySettings } from "../data/catalog";
import streamDeck from "@elgato/streamdeck";
import { actions, deaths, hub, voice } from "../shared";
import { CallTracker, VOICE_CALLS } from "../voice/calls";
import { pick } from "../telemetry/hub";
import { borderColor, playSweep, sweeping } from "../ui/sweep";
import { mfdKey } from "../ui/mfd";
import { alternateAction, alternates } from "./alternate";

/**
 * A key that shows one catalog item. Subclasses fix the group, which limits the items offered in
 * the settings panel. The item's icon, colors and flashing come from the catalog, not the user.
 */
abstract class CatalogKey extends SingletonAction<KeySettings> {
	readonly #settings = new Map<string, KeySettings>();
	readonly #lastImage = new Map<string, string>();
	/** Temporary message shown on a key after a press (e.g. UNBOUND), until the time given. */
	readonly #notice = new Map<string, { until: number; value: string; state: "bad" | "warn" | "info" }>();
	/** Whether each key was critical last time, so the alarm plays once per alert. */
	readonly #critical = new Map<string, boolean>();
	/** Voice calls being watched on each key (reset when the key shows another item). */
	readonly #calls = new Map<string, { item: string; tracker: CallTracker }>();

	constructor(private readonly group: GroupId | undefined) {
		super();
		hub.on("frame", () => this.#renderAll());
		hub.on("status", () => this.#renderAll());
		// Keeps flashing keys flashing between frames.
		setInterval(() => this.#renderAll(), 500).unref();
	}

	#item(settings: KeySettings): Item {
		const chosen = ITEM_BY_ID.get(String(settings.item ?? ""));
		if (chosen && (!this.group || chosen.group === this.group)) return chosen;
		return ITEM_BY_ID.get(this.group ? GROUPS[this.group].defaultItem : "") ?? ITEMS[0];
	}

	override onWillAppear(ev: WillAppearEvent<KeySettings>): void {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#lastImage.delete(ev.action.id);
		this.#renderOne(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent<KeySettings>): void {
		this.#settings.delete(ev.action.id);
		this.#critical.delete(ev.action.id);
		this.#calls.delete(ev.action.id);
		this.#lastImage.delete(ev.action.id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<KeySettings>): void {
		streamDeck.logger.info(`settings ${ev.action.manifestId}: ${JSON.stringify(ev.payload.settings)}`);
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#renderOne(ev.action.id);
	}

	#armed = new Map<string, number>();

	override async onKeyDown(ev: KeyDownEvent<KeySettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		const settings = ev.payload.settings;
		const item = this.#item(settings);
		const opts = resolveOptions(item, settings);
		const pressColor = borderColor(this.#lastImage.get(ev.action.id));
		if (item.press === "deathsReset") {
			if (!opts.bool("pressReset")) return;
			const id = ev.action.id, now = Date.now();
			if (now - (this.#armed.get(id) ?? 0) > 2000) {
				this.#armed.set(id, now);
				return this.#showNotice(id, "PRESS AGAIN", "warn");
			}
			this.#armed.delete(id);
			deaths.reset("user");
			return void (await this.#confirmed(ev.action.id, pressColor));
		}
		if (!item.command || !opts.bool("sendCommand")) return;
		const id = ev.action.id;
		const { confirm, whenOn, prefer } = item.command;
		// A toggle the game offers is used first; otherwise "off" while on, "on" while off.
		const gameAction = prefer && actions.has(prefer)
			? prefer
			: whenOn && hub.status.state === "live" && pick(hub.latest, whenOn.path) === true
				? whenOn.action
				: alternateAction(id, item.command.action);
		if (alternates(item.command.action)) {
			const r = await actions.trigger(gameAction);
			return r.ok ? void (await this.#confirmed(ev.action.id, pressColor)) : this.#showNotice(id, r.text, r.state === "bad" ? "bad" : "warn");
		}
		const before = hub.status.state === "live" ? JSON.stringify(pick(hub.latest, confirm ?? "")) : undefined;
		const res = await actions.trigger(gameAction);
		if (!res.ok) return this.#showNotice(id, res.text, res.state === "bad" ? "bad" : "warn");
		if (!confirm || before === undefined) return void (await this.#confirmed(ev.action.id, pressColor));
		// Confirm with telemetry: the watched value should change within 3 s.
		for (let waited = 0; waited < 3000; waited += 100) {
			await new Promise((r) => setTimeout(r, 100));
			if (hub.status.state === "live" && JSON.stringify(pick(hub.latest, confirm)) !== before) {
				streamDeck.logger.info(`action ${gameAction}: confirmed after ${waited + 100} ms`);
				return void (await this.#confirmed(ev.action.id, pressColor));
			}
		}
		streamDeck.logger.warn(`action ${gameAction}: no change seen in telemetry`);
		this.#showNotice(id, "NO CHANGE", "warn");
	}

	/** Plays the key's alarm sound, if one is chosen. Returns false when no sound is set up. */
	#playAlarm(item: Item, settings: KeySettings): boolean {
		if (!item.options?.some((o) => o.key === "sound")) return false;
		const o = resolveOptions(item, settings);
		const mode = o.str("sound");
		const file = mode === "builtin" ? BUILT_IN_ALARM : mode === "file" ? o.str("soundFile").trim().replace(/^"|"$/g, "") : "";
		if (!file) return false;
		streamDeck.logger.info(`alarm ${item.id}: playing ${file}`);
		void playSound(file, o.num("soundVolume") ?? 80, (level, msg) => streamDeck.logger[level](msg));
		return true;
	}

	override onSendToPlugin(ev: SendToPluginEvent<JsonValue, KeySettings>): void {
		const p = ev.payload as { request?: string; settings?: KeySettings } | null;
		if (p?.request === "testVoice") {
			// The first ticked call of this key, else a plain voice check, in the chosen voice and output.
			const settings = p.settings ?? this.#settings.get(ev.action.id) ?? {};
			const item = this.#item(settings);
			const o = resolveOptions(item, settings);
			const c = (VOICE_CALLS[item.id] ?? []).find((x) => o.bool(x.key));
			voice.say(c?.phrase ?? "test", "test button", true);
			return;
		}
		if (p?.request !== "testSound") return;
		const settings = p.settings ?? this.#settings.get(ev.action.id) ?? {};
		// With "Off" (or no file entered), the test plays the built-in alarm so the audio path can still be checked.
		if (!this.#playAlarm(this.#item(settings), settings)) {
			streamDeck.logger.info("alarm test: no sound selected, playing the built-in alarm");
			void playSound(BUILT_IN_ALARM, 80, (level, msg) => streamDeck.logger[level](msg));
		}
	}

	/** Speaks this key's ticked voice calls when their state changes (see voice/calls.ts). */
	#voiceCalls(id: string, item: Item, settings: KeySettings, d: Display | undefined): void {
		const calls = VOICE_CALLS[item.id];
		if (!calls) return void this.#calls.delete(id);
		let w = this.#calls.get(id);
		if (!w || w.item !== item.id) this.#calls.set(id, (w = { item: item.id, tracker: new CallTracker() }));
		const o = resolveOptions(item, settings);
		const live = hub.status.state === "live" ? hub.latest : undefined;
		for (const c of w.tracker.update(calls, (k) => o.bool(k), d, live, voice)) voice.call(c.phrase, c.kind, `${item.label} key`);
	}

	#showNotice(id: string, value: string, state: "bad" | "warn" | "info", alert?: Promise<void>): void {
		void alert;
		this.#notice.set(id, { until: Date.now() + 2500, value, state });
		this.#renderOne(id);
		setTimeout(() => this.#renderOne(id), 2600);
	}

	/** Press confirmation: the border sweep (see ui/sweep.ts), or Stream Deck's check if it can't play. */
	async #confirmed(id: string, pressColor?: string): Promise<void> {
		const a = this.actions.find((x) => x.id === id);
		if (!a?.isKey()) return;
		if (await playSweep(id, a, this.#lastImage.get(id), pressColor)) {
			this.#lastImage.delete(id);
			this.#renderOne(id);
		} else await a.showOk();
	}

	#renderAll(): void {
		for (const id of this.#settings.keys()) this.#renderOne(id);
	}

	#renderOne(id: string): void {
		const settings = this.#settings.get(id) ?? {};
		const item = this.#item(settings);
		const live = hub.status.state === "live" && hub.latest;
		let d: Display | undefined;
		try {
			d = live ? item.read(hub.latest!, resolveOptions(item, settings)) : undefined;
		} catch {
			d = undefined;
		}
		// Alarm sound: once each time the item turns critical (red).
		const critical = d?.state === "bad";
		if (critical && !this.#critical.get(id)) this.#playAlarm(item, settings);
		this.#critical.set(id, critical);
		this.#voiceCalls(id, item, settings, d);
		const dim = !!d?.blink && Math.floor(Date.now() / 500) % 2 === 1;
		const notice = this.#notice.get(id);
		if (notice && notice.until <= Date.now()) this.#notice.delete(id);
		const image = notice && notice.until > Date.now()
			? mfdKey({ icon: item.icon, label: item.label, value: notice.value, state: notice.state })
			: d
			? mfdKey({ icon: item.icon, label: d.lines[0], value: d.lines.slice(1).join(" "), state: d.state, dim })
			: mfdKey({ icon: item.icon, label: item.label, value: "—", state: "idle" });
		if (sweeping(id) || this.#lastImage.get(id) === image) return;
		this.#lastImage.set(id, image);
		const a = this.actions.find((x) => x.id === id);
		if (a?.isKey()) void a.setImage(image);
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.warning" })
export class WarningLightKey extends CatalogKey {
	constructor() {
		super("warning");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.ship" })
export class ShipSystemKey extends CatalogKey {
	constructor() {
		super("ship");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.vital" })
export class PilotVitalKey extends CatalogKey {
	constructor() {
		super("vital");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.combat" })
export class CombatKey extends CatalogKey {
	constructor() {
		super("combat");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.assist" })
export class FlightAssistKey extends CatalogKey {
	constructor() {
		super("assist");
	}
}

/** v0.2/v0.3 Data Key: any item. Hidden from the action list; kept so placed keys keep working. */
@action({ UUID: "com.lawnd4rt.seatdeck.data" })
export class LegacyDataKey extends CatalogKey {
	constructor() {
		super(undefined);
	}
}
