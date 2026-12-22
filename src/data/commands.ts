/**
 * Game commands for the command keys (Ship Ops, Modes & HUD, Industrial, On Foot & Social).
 * Action names are Star Citizen's own action ids, run with TriggerGameAction (Star Citizen 5.0). The game
 * decides which ones apps may run; only actions on the game's list (ListTriggerableActions, 5.0.4: 191 actions) are
 * offered here. Flight, driving and weapon fire are never on it. Anything else can be set up with Stream Deck's own
 * Hotkey action (see the User Guide).
 */

export type CommandGroupId = "shipops" | "modes" | "industrial" | "social";

export const COMMAND_GROUPS: Record<CommandGroupId, { name: string; defaultCommand: string }> = {
	shipops: { name: "Ship Ops", defaultCommand: "v_toggle_all_doors" },
	modes: { name: "Modes & HUD", defaultCommand: "mobiglas" },
	industrial: { name: "Industrial", defaultCommand: "v_jettison_volatile_cargo" },
	social: { name: "On Foot & Social", defaultCommand: "emote_wave" },
};

export type GameCommand = {
	/** Star Citizen action name; also the command's id. */
	action: string;
	group: CommandGroupId;
	/** Section in the settings dropdown. */
	section: string;
	/** Name in the settings dropdown. */
	name: string;
	/** Top line on the key. */
	label: string;
	/** Bottom line on the key. */
	value: string;
	icon: string;
	/** Action map, when the action name exists in several maps with different bindings. */
	map?: string;
	/** The game key stays down while the Stream Deck key is held. */
	hold?: boolean;
	/** Needs a second press within 2 s (eject, self-destruct, ...). */
	confirm?: boolean;
	/** A saved command SeatDeck no longer offers; the key does nothing. */
	gone?: boolean;
};

type Row = [action: string, name: string, label: string, value: string, icon: string, flags?: Partial<GameCommand>];

function section(group: CommandGroupId, name: string, rows: Row[]): GameCommand[] {
	return rows.map(([action, n, label, value, icon, flags]) => ({ action, group, section: name, name: n, label, value, icon, ...flags }));
}

export const COMMANDS: GameCommand[] = [
	// ---- Ship Ops
	...section("shipops", "Power on / off", [
		["v_power_set_on", "Ship power on", "POWER", "ON", "power"],
		["v_power_set_off", "Ship power off", "POWER", "OFF", "power"],
		["v_power_set_thrusters_on", "Engines on", "ENGINES", "ON", "engine"],
		["v_power_set_thrusters_off", "Engines off", "ENGINES", "OFF", "engine"],
		["v_power_set_shields_on", "Shields on", "SHIELDS", "ON", "shield"],
		["v_power_set_shields_off", "Shields off", "SHIELDS", "OFF", "shield"],
		["v_power_set_weapons_on", "Weapons power on", "WEAPONS", "ON", "crosshair"],
		["v_power_set_weapons_off", "Weapons power off", "WEAPONS", "OFF", "crosshair"],
	]),
	...section("shipops", "Doors and ports", [
		["v_toggle_all_doors", "Doors open / close", "DOORS", "TOGGLE", "door"],
		["v_open_all_doors", "Doors open", "DOORS", "OPEN", "door"],
		["v_close_all_doors", "Doors close", "DOORS", "CLOSE", "door"],
		["v_toggle_all_doorlocks", "Door locks toggle", "DOOR LOCK", "TOGGLE", "lock"],
		["v_lock_all_doors", "Doors lock", "DOORS", "LOCK", "lock"],
		["v_unlock_all_doors", "Doors unlock", "DOORS", "UNLOCK", "unlock"],
		["v_toggle_all_portlocks", "Port locks toggle", "PORT LOCK", "TOGGLE", "port"],
		["v_lock_all_ports", "Ports lock", "PORTS", "LOCK", "port"],
		["v_unlock_all_ports", "Ports unlock", "PORTS", "UNLOCK", "port"],
	]),
	...section("shipops", "Docking and comms", [
		["v_toggle_docking_request", "Request landing / docking", "DOCKING", "REQUEST", "dock"],
		["v_target_hail", "Hail target", "HAIL", "TARGET", "hail"],
	]),
	...section("shipops", "Lights", [
		["v_lights", "Lights toggle", "LIGHTS", "TOGGLE", "light"],
		["v_lights_on", "Lights on", "LIGHTS", "ON", "light"],
		["v_lights_off", "Lights off", "LIGHTS", "OFF", "light"],
		["v_light_amplification_toggle", "Night vision toggle", "NIGHT VIS", "TOGGLE", "nightvision"],
		["v_light_amplification_on", "Night vision on", "NIGHT VIS", "ON", "nightvision"],
		["v_light_amplification_off", "Night vision off", "NIGHT VIS", "OFF", "nightvision"],
	]),
	...section("shipops", "Emergency (press twice)", [
		["v_emergency_exit", "Emergency exit seat", "EMERGENCY", "EXIT", "eject", { confirm: true }],
		["v_eject", "Eject", "EJECT", "EJECT", "eject", { confirm: true }],
		["v_self_destruct", "Self-destruct", "SELF", "DESTRUCT", "skull", { confirm: true }],
	]),

	// ---- Modes & HUD
	...section("modes", "Seat modes", [
		["v_set_flight_mode", "Flight mode", "MODE", "FLIGHT", "mode"],
		["v_set_guns_mode", "Guns mode", "MODE", "GUNS", "mode"],
		["v_set_quantum_mode", "Quantum mode", "MODE", "QUANTUM", "quantum"],
		["v_set_scan_mode", "Scan mode", "MODE", "SCAN", "scan"],
		["v_set_mining_mode", "Mining mode", "MODE", "MINING", "pick"],
		["v_set_salvage_mode", "Salvage mode", "MODE", "SALVAGE", "salvage"],
		["v_set_refuel_mode", "Refuel mode", "MODE", "REFUEL", "mode"],
		["v_operator_mode_cycle_back", "Operator mode back", "OPERATOR", "BACK", "mode"],
	]),
	...section("modes", "Scanning", [
		["v_invoke_ping", "Radar ping (hold)", "PING", "HOLD", "radar", { hold: true }],
		["v_scanning_trigger_scan", "Scan (hold)", "SCAN", "HOLD", "scan", { hold: true }],
		["v_inc_scan_focus_level", "Scan focus +", "SCAN FOCUS", "+", "scan"],
		["v_dec_scan_focus_level", "Scan focus -", "SCAN FOCUS", "-", "scan"],
	]),
	...section("modes", "HUD and screens", [
		["mobiglas", "mobiGlas", "MOBIGLAS", "OPEN", "mobiglas"],
		["v_starmap", "Starmap", "STARMAP", "OPEN", "map"],
		["visor_wipe", "Wipe visor", "VISOR", "WIPE", "visor"],
	]),

	// ---- Industrial
	...section("industrial", "Mining", [
		["v_toggle_mining_laser_type", "Mining laser type", "LASER", "TYPE", "pick"],
		["v_mining_use_consumable1", "Mining module 1", "MODULE", "1", "pick"],
		["v_mining_use_consumable2", "Mining module 2", "MODULE", "2", "pick"],
		["v_mining_use_consumable3", "Mining module 3", "MODULE", "3", "pick"],
		["v_mining_use_permanent_modifier", "Mining gadget / modifier", "MODIFIER", "USE", "pick"],
		["v_jettison_volatile_cargo", "Jettison volatile cargo", "JETTISON", "CARGO", "cargo"],
	]),
	...section("industrial", "Salvage", [
		["v_salvage_focus_all_heads", "Focus all heads", "FOCUS", "ALL", "salvage"],
		["v_salvage_focus_left", "Focus left head", "FOCUS", "LEFT", "salvage"],
		["v_salvage_focus_right", "Focus right head", "FOCUS", "RIGHT", "salvage"],
		["v_salvage_focus_fracture", "Focus fracture", "FOCUS", "FRACTURE", "salvage"],
		["v_salvage_focus_disintegrate", "Focus disintegrate", "FOCUS", "DISINTEG", "salvage"],
		["v_salvage_cycle_modifiers_focused", "Modifier cycle (focused)", "MODIFIER", "CYCLE", "salvage"],
		["v_salvage_cycle_modifiers_left", "Modifier cycle left", "MOD LEFT", "CYCLE", "salvage"],
		["v_salvage_cycle_modifiers_right", "Modifier cycle right", "MOD RIGHT", "CYCLE", "salvage"],
		["v_salvage_cycle_modifiers_structural", "Modifier cycle structural", "MOD STRUCT", "CYCLE", "salvage"],
		["v_salvage_increase_beam_spacing", "Beam spacing +", "SPACING", "+", "salvage"],
		["v_salvage_decrease_beam_spacing", "Beam spacing -", "SPACING", "-", "salvage"],
		["v_salvage_toggle_gimbal_mode", "Salvage gimbal mode", "SALV GMBL", "TOGGLE", "gimbal"],
		["v_salvage_reset_gimbal", "Salvage gimbal reset", "SALV GMBL", "RESET", "gimbal"],
	]),
	...section("industrial", "Tractor beam", [
		["tractor_beam_vehicle_increase_distance", "Ship tractor distance +", "TRACTOR", "FARTHER", "tractor"],
		["tractor_beam_vehicle_decrease_distance", "Ship tractor distance -", "TRACTOR", "CLOSER", "tractor"],
	]),

	// ---- On Foot & Social
	...section("social", "On foot", [
		["toggle_flashlight", "Flashlight", "FLASHLIGHT", "TOGGLE", "flashlight"],
		["toggleEquipHelmet", "Helmet on / off", "HELMET", "TOGGLE", "helmet"],
	]),
	...section("social", "Emotes", [
		...("agree angry atease attention blah bored bow burp cheer chicken clap come cry dance disagree failure flex flirt gasp gloat " +
			"greet laugh launch point rude salute sit sleep smell taunt threaten wait wave whistle")
			.split(" ")
			.map((e) => {
				const v = e === "atease" ? "AT EASE" : e.toUpperCase();
				return [`emote_${e}`, `Emote: ${v.toLowerCase()}`, "EMOTE", v, "person"] as Row;
			}),
	]),
];

export const COMMAND_BY_ACTION = new Map(COMMANDS.map((c) => [c.action, c]));
