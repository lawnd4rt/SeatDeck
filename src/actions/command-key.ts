import streamDeck, { action, DidReceiveSettingsEvent, KeyDownEvent, KeyUpEvent, PropertyInspectorDidAppearEvent, SendToPluginEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { COMMAND_BY_ACTION, COMMAND_GROUPS, COMMANDS, type CommandGroupId, type GameCommand } from "../data/commands";
import { ITEMS } from "../data/catalog";
import { actions } from "../shared";
import { borderColor, playSweep, sweeping } from "../ui/sweep";
import { mfdKey, type State } from "../ui/mfd";
import { alternateAction } from "./alternate";

type CommandSettings = { command?: string; [key: string]: string | number | boolean | null | undefined };

/** Every action name SeatDeck already has a curated key for (command keys and status keys). */
const KNOWN = new Set<string>([
	...COMMANDS.map((c) => c.action),
	...ITEMS.flatMap((i) => (i.command ? [i.command.action, i.command.whenOn?.action, i.command.prefer].filter((x): x is string => !!x) : [])),
]);

/** "v_toggle_quantum_mode" -> label/value for an action SeatDeck has no curated entry for. */
function generic(name: string, group: CommandGroupId): GameCommand {
	const words = name.replace(/^v_/, "").split("_").filter(Boolean);
	const label = (words.slice(0, 2).join(" ") || name).toUpperCase().slice(0, 10);
	const value = (words.slice(2).join(" ") || "GO").toUpperCase().slice(0, 10);
	return { action: name, group, section: "More game actions", name, label, value, icon: "triangle" };
}

/**
 * A key that runs one Star Citizen game action (TriggerGameAction), picked in the key's settings.
 * Subclasses fix the group offered in the settings panel. The action runs only when the key is pressed.
 */
abstract class CommandKey extends SingletonAction<CommandSettings> {
	readonly #settings = new Map<string, CommandSettings>();
	readonly #lastImage = new Map<string, string>();
	readonly #notice = new Map<string, { until: number; value: string; state: State }>();
	/** Keys armed by a first press of a command that needs confirming. */
	readonly #armed = new Map<string, number>();
	/** Key-down time for holdable commands (the game action is sent on release with the hold time). */
	readonly #down = new Map<string, number>();

	constructor(private readonly group: CommandGroupId) {
		super();
		actions.on("change", () => this.#renderAll());
		setInterval(() => this.#renderAll(), 3000).unref();
	}

	#command(settings: CommandSettings): GameCommand {
		const name = String(settings.command ?? "");
		const c = COMMAND_BY_ACTION.get(name);
		if (c && c.group === this.group) return c;
		if (name && !c && actions.has(name)) return generic(name, this.group);
		// A command SeatDeck no longer offers (removed in 0.29: the game doesn't let apps send it). Never fall back
		// to another command, so an old key can't do something different from what its owner set up.
		if (name && !c) return { ...generic(name, this.group), label: "COMMAND", value: "NOT OFFERED", gone: true };
		return COMMAND_BY_ACTION.get(COMMAND_GROUPS[this.group].defaultCommand) ?? COMMANDS[0]!;
	}

	override onWillAppear(ev: WillAppearEvent<CommandSettings>): void {
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#lastImage.delete(ev.action.id);
		this.#renderOne(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent<CommandSettings>): void {
		this.#settings.delete(ev.action.id);
		this.#lastImage.delete(ev.action.id);
		this.#down.delete(ev.action.id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<CommandSettings>): void {
		streamDeck.logger.info(`settings ${ev.action.manifestId}: ${JSON.stringify(ev.payload.settings)}`);
		this.#settings.set(ev.action.id, ev.payload.settings);
		this.#renderOne(ev.action.id);
	}

	/** Tells the settings panel which actions the game offers, so it can mark them. */
	override async onPropertyInspectorDidAppear(_ev: PropertyInspectorDidAppearEvent<CommandSettings>): Promise<void> {
		await this.#sendActions();
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, CommandSettings>): Promise<void> {
		const p = ev.payload as { request?: string } | null;
		if (p && p.request === "actions") await this.#sendActions();
	}

	async #sendActions(): Promise<void> {
		const names = [...actions.list.keys()];
		const ready = names.length > 0 || actions.connected;
		const extra = names.filter((n) => !KNOWN.has(n)).sort();
		await streamDeck.ui.sendToPropertyInspector({ event: "actions", ready, available: names, extra });
	}

	override async onKeyDown(ev: KeyDownEvent<CommandSettings>): Promise<void> {
		if (!ev.action.isKey()) return;
		const id = ev.action.id;
		const cmd = this.#command(ev.payload.settings);
		if (cmd.gone) return this.#showNotice(id, "NOT OFFERED", "bad");
		if (cmd.confirm) {
			const armedAt = this.#armed.get(id);
			if (!armedAt || Date.now() - armedAt > 2000) {
				this.#armed.set(id, Date.now());
				return this.#showNotice(id, "PRESS AGAIN", "bad", 2000);
			}
			this.#armed.delete(id);
		}
		if (cmd.hold || actions.list.get(cmd.action)?.holdable) {
			// Holdable: a quick tap is a tap; a longer press becomes hold_ms when the key is let go.
			this.#down.set(id, Date.now());
			return;
		}
		await this.#run(id, cmd);
	}

	override async onKeyUp(ev: KeyUpEvent<CommandSettings>): Promise<void> {
		const since = this.#down.get(ev.action.id);
		if (since === undefined) return;
		this.#down.delete(ev.action.id);
		const held = Date.now() - since;
		await this.#run(ev.action.id, this.#command(ev.payload.settings), held >= 250 ? held : undefined);
	}

	async #run(id: string, cmd: GameCommand, holdMs?: number): Promise<void> {
		const pressColor = borderColor(this.#lastImage.get(id));
		const res = await actions.trigger(holdMs === undefined ? alternateAction(id, cmd.action) : cmd.action, holdMs);
		if (!res.ok) return this.#showNotice(id, res.text, res.state);
		await this.#confirmed(id, pressColor);
	}

	#showNotice(id: string, value: string, state: State, ms = 2500): void {
		this.#notice.set(id, { until: Date.now() + ms, value, state });
		this.#renderOne(id);
		setTimeout(() => this.#renderOne(id), ms + 100);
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
		const cmd = this.#command(settings);
		const notice = this.#notice.get(id);
		if (notice && notice.until <= Date.now()) this.#notice.delete(id);
		let image: string;
		if (notice && notice.until > Date.now()) {
			image = mfdKey({ icon: cmd.icon, label: cmd.label, value: notice.value, state: notice.state });
		} else if (cmd.gone) {
			image = mfdKey({ icon: cmd.icon, label: cmd.label, value: "NOT OFFERED", state: "off" });
		} else if (!actions.connected) {
			image = mfdKey({ icon: cmd.icon, label: cmd.label, value: cmd.value, state: "idle" });
		} else if (actions.actionsOff) {
			image = mfdKey({ icon: cmd.icon, label: cmd.label, value: "ACTIONS OFF", state: "off" });
		} else {
			const offered = actions.has(cmd.action);
			image = mfdKey({ icon: cmd.icon, label: cmd.label, value: cmd.value, state: offered ? (cmd.confirm ? "bad" : "info") : "off" });
		}
		if (sweeping(id) || this.#lastImage.get(id) === image) return;
		this.#lastImage.set(id, image);
		const a = this.actions.find((x) => x.id === id);
		if (a?.isKey()) void a.setImage(image);
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.shipops" })
export class ShipOpsKey extends CommandKey {
	constructor() {
		super("shipops");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.modes" })
export class ModesKey extends CommandKey {
	constructor() {
		super("modes");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.industrial" })
export class IndustrialKey extends CommandKey {
	constructor() {
		super("industrial");
	}
}

@action({ UUID: "com.lawnd4rt.seatdeck.social" })
export class SocialKey extends CommandKey {
	constructor() {
		super("social");
	}
}
