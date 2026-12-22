/**
 * Game actions (Star Citizen 5.0). The game lists the actions apps may trigger
 * (ListTriggerableActions) and runs one by name (TriggerGameAction), whatever the player's keybinds.
 * The list is empty while Game Telemetry Actions is off. Combat actions are never on it.
 *
 * CIG's rules: trigger an action only in response to something the player does (a key press),
 * never in a loop or on a timer, and never because telemetry changed.
 */
import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TelemetryHub, TriggerableAction } from "./hub";
import type { PassphraseSource } from "./passphrase";

export type ActionInfo = { category: string; holdable: boolean };

/** Short text for a key after a press. */
export type TriggerOutcome =
	| { ok: true }
	| { ok: false; text: string; state: "warn" | "bad"; detail: string };

type Log = (level: "info" | "warn" | "error", msg: string) => void;

const NOTICE: Record<string, { text: string; state: "warn" | "bad" }> = {
	TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION: { text: "NOT OFFERED", state: "bad" },
	TRIGGER_GAME_ACTION_STATUS_MAP_INACTIVE: { text: "NOT HERE", state: "warn" },
	TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED: { text: "WAIT", state: "warn" },
	TRIGGER_GAME_ACTION_STATUS_FAILED: { text: "FAILED", state: "bad" },
	TRIGGER_GAME_ACTION_STATUS_HOLD_NOT_ALLOWED: { text: "NO HOLD", state: "warn" },
	TRIGGER_GAME_ACTION_STATUS_FILTERED: { text: "BLOCKED", state: "warn" },
};

export class GameActions extends EventEmitter {
	#list = new Map<string, ActionInfo>();
	/** True once the game has answered with a list in this connection. */
	#fresh = false;
	#refreshing = false;
	readonly #cacheFile: string;

	constructor(
		private readonly hub: TelemetryHub,
		private readonly passphrase: PassphraseSource,
		cacheDir: string,
		private readonly log: Log,
	) {
		super();
		this.#cacheFile = path.join(cacheDir, "triggerable-actions.json");
		this.#loadCache();
		hub.on("status", (s) => {
			if (s.state === "live" || s.state === "waiting") {
				if (!this.#fresh) void this.refresh();
			} else if (this.#fresh) {
				this.#fresh = false;
				this.emit("change");
			}
		});
		// Game Telemetry Actions switched on or off in the game's Options.
		passphrase.on("options", () => {
			if (hub.status.state === "live" || hub.status.state === "waiting") void this.refresh();
		});
		setInterval(() => {
			if (hub.status.state === "live" || hub.status.state === "waiting") void this.refresh();
		}, 60_000).unref();
	}

	/** Connected and the game has listed its actions (an empty list means Actions is off). */
	get connected(): boolean {
		return this.#fresh;
	}

	/** Actions are switched off in the game's Options (from the game's file, or an empty list). */
	get actionsOff(): boolean {
		if (this.passphrase.options.actions === false) return true;
		return this.#fresh && this.#list.size === 0;
	}

	/** The last list the game gave (kept on disk so settings panels work while the game is closed). */
	get list(): ReadonlyMap<string, ActionInfo> {
		return this.#list;
	}

	has(name: string): boolean {
		return this.#list.has(name);
	}

	async refresh(): Promise<void> {
		if (this.#refreshing) return;
		this.#refreshing = true;
		try {
			const actions: TriggerableAction[] = await this.hub.listActions();
			const next = new Map(actions.map((a) => [String(a.action_name), { category: String(a.category ?? ""), holdable: a.holdable === true }]));
			const changed = !this.#fresh || next.size !== this.#list.size || [...next.keys()].some((k) => !this.#list.has(k));
			this.#fresh = true;
			if (next.size > 0) {
				this.#list = next;
				this.#saveCache();
			}
			if (changed) {
				this.log("info", `game actions: ${next.size} available${next.size === 0 ? " (Game Telemetry Actions is off)" : ""}`);
				this.emit("change");
			}
		} catch (err) {
			this.log("warn", `game actions: list failed: ${String((err as Error)?.message ?? err)}`);
		} finally {
			this.#refreshing = false;
		}
	}

	/** Runs one action for a key press. holdMs only for holdable actions. */
	async trigger(name: string, holdMs?: number): Promise<TriggerOutcome> {
		const st = this.hub.status.state;
		if (st !== "live" && st !== "waiting") return { ok: false, text: "NO LINK", state: "warn", detail: `link ${st}` };
		if (this.actionsOff) return { ok: false, text: "ACTIONS OFF", state: "warn", detail: "Game Telemetry Actions is off in the game's Options" };
		const info = this.#list.get(name);
		const hold = info?.holdable && holdMs && holdMs >= 250 ? holdMs : undefined;
		// For the voice calls: the change that follows is the player's own, not something to call out.
		this.emit("sent", name);
		try {
			const res = await this.hub.trigger(name, hold);
			this.log("info", `action ${name}${hold ? ` hold ${hold} ms` : ""} -> ${res.status.replace("TRIGGER_GAME_ACTION_STATUS_", "")}${res.message ? ` (${res.message})` : ""}`);
			if (res.status === "TRIGGER_GAME_ACTION_STATUS_OK") return { ok: true };
			const n = NOTICE[res.status] ?? { text: "ERROR", state: "bad" as const };
			return { ok: false, ...n, detail: res.message };
		} catch (err) {
			const msg = String((err as any)?.details ?? (err as Error)?.message ?? err);
			this.log("warn", `action ${name}: ${msg}`);
			return { ok: false, text: "ERROR", state: "bad", detail: msg };
		}
	}

	#loadCache(): void {
		try {
			const data = JSON.parse(readFileSync(this.#cacheFile, "utf8")) as Record<string, ActionInfo>;
			this.#list = new Map(Object.entries(data));
		} catch {
			// none yet
		}
	}

	#saveCache(): void {
		try {
			mkdirSync(path.dirname(this.#cacheFile), { recursive: true });
			writeFileSync(this.#cacheFile, JSON.stringify(Object.fromEntries(this.#list)));
		} catch {
			// not important
		}
	}
}
