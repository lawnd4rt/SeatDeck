import streamDeck from "@elgato/streamdeck";
import { fileURLToPath } from "node:url";
import { WavHelper } from "./audio/wav-helper";
import { setFastWavPlayer } from "./audio/player";
import { TelemetryHub } from "./telemetry/hub";
import { PassphraseSource } from "./telemetry/passphrase";
import { GameActions } from "./telemetry/actions";
import { DashboardFeed } from "./feed/server";
import { COMMANDS, COMMAND_BY_ACTION } from "./data/commands";
import { ShipCatalog } from "./fleetyards/ships";
import { FleetYardsAccount } from "./fleetyards/account";
import { DeathCounter } from "./feed/deaths";
import { readFileSync } from "node:fs";
import { pick } from "./telemetry/hub";
import { Voice } from "./voice/voice";
import { LandingCalls } from "./voice/landing";
import { cleanFrame } from "./telemetry/clean";

const log = (level: "info" | "warn" | "error", msg: string) => streamDeck.logger[level](msg);
const cacheDir = fileURLToPath(new URL("../cache/", import.meta.url));

/** The game's telemetry passphrase (read from the game's options, or pasted in the Telemetry Link settings). */
export const passphrase = new PassphraseSource(log);

/** The single telemetry connection shared by every action. */
export const hub = new TelemetryHub({
	protoDir: fileURLToPath(new URL("../proto/", import.meta.url)),
	passphrase,
	frameIntervalMs: 250,
	log,
});

/** Game actions (TriggerGameAction), used by key presses only. */
export const actions = new GameActions(hub, passphrase, cacheDir, log);

/** A small PowerShell helper that plays .wav alarms without a start-up delay (sound only). */
export const sound = new WavHelper(cacheDir, log);

/** Optional local data feed for dashboard pages (off unless enabled in the Telemetry Link settings). */
export const feed = new DashboardFeed(hub, log, fileURLToPath(new URL("../overlay/", import.meta.url)));

// Touch buttons on the local dashboard run the same game actions as the command keys.
feed.actions = {
	// SeatDeck's command list first (marked available when the game offers it), then any other actions the game offers.
	state: () => {
		const game = actions.list;
		const known = COMMANDS.map((c) => ({ name: c.action, holdable: game.get(c.action)?.holdable ?? c.hold === true, available: game.has(c.action) }));
		const extra = [...game].filter(([n]) => !COMMAND_BY_ACTION.has(n)).map(([name, i]) => ({ name, holdable: i.holdable, available: true }));
		return { connected: actions.connected, off: actions.actionsOff, list: [...known, ...extra] };
	},
	trigger: (name, holdMs) => actions.trigger(name, holdMs),
};
feed.actionInfo = (name) => {
	const c = COMMAND_BY_ACTION.get(name);
	return c ? { name: c.name, label: c.label, value: c.value, section: c.section, confirm: c.confirm === true } : undefined;
};

const version = (() => { try { return String(JSON.parse(readFileSync(fileURLToPath(new URL("../manifest.json", import.meta.url)), "utf8")).Version ?? "dev"); } catch { return "dev"; } })();

/** Ship details from FleetYards.net (opt-in): the public ship list, cached on this PC. */
export const ships = new ShipCatalog(version, log);
/** Death counter (GAME_EVENT_TYPE_ACTOR_DEAD / _DOWNED), kept on this PC. */
export const deaths = new DeathCounter(log);
/** Voice callouts (sound helper on this PC; landing calls go to a dashboard). */
export const voice = new Voice(sound, log);
actions.on("sent", (name: string) => voice.commandSent(name));
let downs = deaths.state.downs;
deaths.on("change", (st: { downs: number }) => {
	if (st.downs > downs) voice.downed();
	downs = st.downs;
});
hub.on("gameEvent", (t: string) => {
	log("info", `game event: ${t}`); // one-off events only (spawn, seat, death, downed); rare, so always logged
	deaths.gameEvent(t);
	voice.gameEvent(t);
});
hub.on("raw", (f) => {
	voice.frame(f);
	deaths.health(f);
});
hub.on("status", (st: { state: string }) => deaths.link(st.state));
feed.deaths = deaths;

/** Sign in with FleetYards (optional): the user's own hangar and fleets, read-only, matched on this PC. */
export const fyAccount = new FleetYardsAccount(version, log);
void fyAccount.load();

hub.enrich = (f) => {
	cleanFrame(f);
	(f as Record<string, unknown>).sc_deaths = deaths.state;
	const acct = fyAccount.data;
	if (acct) {
		const mine = fyAccount.match(pick(f, "vehicle.state.class_name"));
		const flag = acct.ships.find((x) => x.flagship);
		(f as Record<string, unknown>).fleetyards_account = {
			username: acct.username,
			ships: acct.ships.length,
			wishlist: acct.wishlist,
			fleets: acct.fleets.map((x) => x.name),
			flagship: flag ? { name: flag.name ?? null, model: flag.model } : null,
			thisShip: mine ? { owned: true, name: mine.name ?? null, model: mine.model, serial: mine.serial ?? null, flagship: mine.flagship, loaner: mine.loaner } : pick(f, "vehicle.state.class_name") ? { owned: false } : null,
		};
	} else (f as Record<string, unknown>).fleetyards_account = null;
	const y = ships.lookup(pick(f, "vehicle.state.class_name"));
	(f as Record<string, unknown>).fleetyards = y ? { ...y, image: undefined, picture: y.hasImage ? `/ship-image/${y.sc}` : null } : null;
};
feed.ships = ships;
feed.account = fyAccount;

/** Landing calls: decided here, spoken by the chosen dashboard page. */
export const landing = new LandingCalls(feed, voice, log);
hub.on("raw", (f) => landing.frame(f));

setFastWavPlayer((file) => sound.playWav(file));
