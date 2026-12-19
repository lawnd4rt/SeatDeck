/**
 * Game commands for the command keys (Ship Ops, Modes & HUD, Industrial, On Foot & Social).
 * Action names are Star Citizen's own action ids, run with TriggerGameAction (Star Citizen 5.0). The game
 * decides which ones apps may run; flight, driving and weapon fire are deliberately left out.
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
};

type Row = [action: string, name: string, label: string, value: string, icon: string, flags?: Partial<GameCommand>];

function section(group: CommandGroupId, name: string, rows: Row[]): GameCommand[] {
	return rows.map(([action, n, label, value, icon, flags]) => ({ action, group, section: name, name: n, label, value, icon, ...flags }));
}

const power = (sys: "weapons" | "engine" | "shields", label: string): Row[] => [
	[`v_engineering_assignment_${sys}_increase`, `${label} power +1`, `${label} PWR`, "+1", "triangle"],
	[`v_engineering_assignment_${sys}_decrease`, `${label} power -1`, `${label} PWR`, "-1", "triangle"],
	[`v_engineering_assignment_${sys}_max`, `${label} power max`, `${label} PWR`, "MAX", "triangle"],
	[`v_engineering_assignment_${sys}_min`, `${label} power min`, `${label} PWR`, "MIN", "triangle"],
];

export const COMMANDS: GameCommand[] = [
	// ---- Ship Ops
	...section("shipops", "Power distribution", [
		...power("weapons", "WPN"),
		...power("engine", "ENG"),
		...power("shields", "SHLD"),
		["v_engineering_assignment_reset", "Reset power distribution", "POWER", "RESET", "triangle"],
		["v_power_throttle_up", "Power throttle up", "PWR THRTL", "UP", "bolt"],
		["v_power_throttle_down", "Power throttle down", "PWR THRTL", "DOWN", "bolt"],
		["v_cooler_throttle_up", "Cooler throttle up", "COOLER", "UP", "snowflake"],
		["v_cooler_throttle_down", "Cooler throttle down", "COOLER", "DOWN", "snowflake"],
	]),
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
	...section("shipops", "Shield faces", [
		["v_shield_raise_level_forward", "Shields to front", "SHIELDS", "FRONT", "shield"],
		["v_shield_raise_level_back", "Shields to back", "SHIELDS", "BACK", "shield"],
		["v_shield_raise_level_left", "Shields to left", "SHIELDS", "LEFT", "shield"],
		["v_shield_raise_level_right", "Shields to right", "SHIELDS", "RIGHT", "shield"],
		["v_shield_raise_level_up", "Shields to top", "SHIELDS", "TOP", "shield"],
		["v_shield_raise_level_down", "Shields to bottom", "SHIELDS", "BOTTOM", "shield"],
		["v_shield_reset_level", "Shields reset", "SHIELDS", "RESET", "shield"],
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
		["v_dock_toggle_view", "Docking camera", "DOCK CAM", "TOGGLE", "eye"],
		["v_target_hail", "Hail target", "HAIL", "TARGET", "hail"],
		["v_horn", "Horn (vehicle)", "HORN", "HONK", "horn", { hold: true }],
	]),
	...section("shipops", "Lights", [
		["v_lights", "Lights toggle", "LIGHTS", "TOGGLE", "light"],
		["v_lights_on", "Lights on", "LIGHTS", "ON", "light"],
		["v_lights_off", "Lights off", "LIGHTS", "OFF", "light"],
		["v_toggle_running_lights", "Running lights", "RUN LIGHTS", "TOGGLE", "light"],
		["v_toggle_cabin_lights", "Cabin lights", "CABIN", "LIGHTS", "light"],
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
		["v_set_missile_mode", "Missile mode", "MODE", "MISSILE", "mode"],
		["v_set_quantum_mode", "Quantum mode", "MODE", "QUANTUM", "quantum"],
		["v_set_scan_mode", "Scan mode", "MODE", "SCAN", "scan"],
		["v_set_mining_mode", "Mining mode", "MODE", "MINING", "pick"],
		["v_set_salvage_mode", "Salvage mode", "MODE", "SALVAGE", "salvage"],
		["v_set_refuel_mode", "Refuel mode", "MODE", "REFUEL", "mode"],
		["v_toggle_quantum_mode", "Quantum mode toggle", "QUANTUM", "MODE", "quantum"],
		["v_toggle_scan_mode", "Scan mode toggle", "SCAN", "MODE", "scan"],
		["v_cycle_industrial_mode", "Industrial mode cycle", "INDUSTRY", "CYCLE", "pick"],
		["v_operator_mode_cycle_back", "Operator mode back", "OPERATOR", "BACK", "mode"],
	]),
	...section("modes", "Scanning", [
		["v_invoke_ping", "Radar ping (hold)", "PING", "HOLD", "radar", { hold: true }],
		["v_scanning_trigger_scan", "Scan (hold)", "SCAN", "HOLD", "scan", { hold: true }],
		["v_inc_scan_focus_level", "Scan focus +", "SCAN FOCUS", "+", "scan"],
		["v_dec_scan_focus_level", "Scan focus -", "SCAN FOCUS", "-", "scan"],
		["v_ui_prev_scan_tab", "Scan tab previous", "SCAN TAB", "PREV", "scan"],
		["v_ui_next_scan_tab", "Scan tab next", "SCAN TAB", "NEXT", "scan"],
		["v_ui_prev_scan_page", "Scan page previous", "SCAN PAGE", "PREV", "scan"],
		["v_ui_next_scan_page", "Scan page next", "SCAN PAGE", "NEXT", "scan"],
		["v_ui_prev_contact", "Contact previous", "CONTACT", "PREV", "radar"],
		["v_ui_next_contact", "Contact next", "CONTACT", "NEXT", "radar"],
		["v_ui_prev_contact_page", "Contact page previous", "CONTACTS", "PREV PG", "radar"],
		["v_ui_next_contact_page", "Contact page next", "CONTACTS", "NEXT PG", "radar"],
	]),
	...section("modes", "HUD and screens", [
		["mobiglas", "mobiGlas", "MOBIGLAS", "OPEN", "mobiglas"],
		["v_starmap", "Starmap", "STARMAP", "OPEN", "map"],
		["visor_wipe", "Wipe visor", "VISOR", "WIPE", "visor"],
		["toggle_ar_mode", "AR markers", "AR MODE", "TOGGLE", "eye"],
		["v_toggle_cursor_input", "Interaction cursor", "CURSOR", "TOGGLE", "cursor", { map: "vehicle_general" }],
		["v_view_cycle_fwd", "Camera view cycle", "CAMERA", "CYCLE", "eye", { map: "spaceship_view" }],
		["v_view_freelook_mode", "Freelook (hold)", "FREELOOK", "HOLD", "eye", { hold: true, map: "spaceship_view" }],
		["v_view_look_behind", "Look behind (hold)", "LOOK", "BEHIND", "eye", { hold: true }],
	]),
	...section("modes", "Chat and social", [
		["toggle_chat", "Chat window", "CHAT", "TOGGLE", "chat"],
		["v_comm_open_chat", "Chat open (ship)", "CHAT", "OPEN", "chat"],
		["toggle_contact", "Contacts / friends", "CONTACTS", "TOGGLE", "contacts"],
		["notification_accept", "Accept invite", "INVITE", "ACCEPT", "check"],
		["notification_decline", "Decline invite", "INVITE", "DECLINE", "cross"],
		["v_comm_open_precanned", "Quick chat menu", "QUICK", "CHAT", "chat"],
		["v_comm_select_precanned_1", "Quick chat 1", "QUICK CHAT", "1", "chat"],
		["v_comm_select_precanned_2", "Quick chat 2", "QUICK CHAT", "2", "chat"],
		["v_comm_select_precanned_3", "Quick chat 3", "QUICK CHAT", "3", "chat"],
		["v_comm_select_precanned_4", "Quick chat 4", "QUICK CHAT", "4", "chat"],
		["v_comm_select_precanned_5", "Quick chat 5", "QUICK CHAT", "5", "chat"],
	]),

	// ---- Industrial
	...section("industrial", "Mining", [
		["v_toggle_mining_laser_type", "Mining laser type", "LASER", "TYPE", "pick"],
		["v_decrease_mining_throttle", "Mining power -", "MINE PWR", "-", "pick"],
		["v_mining_use_consumable1", "Mining module 1", "MODULE", "1", "pick"],
		["v_mining_use_consumable2", "Mining module 2", "MODULE", "2", "pick"],
		["v_mining_use_consumable3", "Mining module 3", "MODULE", "3", "pick"],
		["v_mining_use_permanent_modifier", "Mining gadget / modifier", "MODIFIER", "USE", "pick"],
		["v_jettison_volatile_cargo", "Jettison volatile cargo", "JETTISON", "CARGO", "cargo"],
	]),
	...section("industrial", "Salvage", [
		["v_salvage_toggle_fire_left", "Salvage head left on/off", "SALV LEFT", "TOGGLE", "salvage"],
		["v_salvage_toggle_fire_right", "Salvage head right on/off", "SALV RIGHT", "TOGGLE", "salvage"],
		["v_salvage_toggle_fire_fracture", "Fracture beam on/off", "FRACTURE", "TOGGLE", "salvage"],
		["v_salvage_toggle_fire_disintegrate", "Disintegrate beam on/off", "DISINTEG", "TOGGLE", "salvage"],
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
		["tractor_beam_increase_distance", "Hand tractor distance +", "TRACTOR", "FARTHER", "tractor"],
		["tractor_beam_decrease_distance", "Hand tractor distance -", "TRACTOR", "CLOSER", "tractor"],
		["tractor_beam_detach", "Tractor detach", "TRACTOR", "DETACH", "tractor"],
	]),

	// ---- On Foot & Social
	...section("social", "On foot", [
		["toggle_flashlight", "Flashlight", "FLASHLIGHT", "TOGGLE", "flashlight"],
		["toggleEquipHelmet", "Helmet on / off", "HELMET", "TOGGLE", "helmet"],
		["toggleAttachHelmet", "Helmet attach to hip", "HELMET", "HIP", "helmet"],
		["visor_next_mode", "Visor mode next", "VISOR", "NEXT", "visor"],
		["visor_prev_mode", "Visor mode previous", "VISOR", "PREV", "visor"],
		["consume", "Eat / drink held item (hold)", "CONSUME", "HOLD", "food", { hold: true }],
		["thirdperson", "Third person", "3RD PERSON", "TOGGLE", "eye"],
		["downedRevivalRequest", "Call for revive", "REVIVE", "REQUEST", "health", { hold: true }],
		["dismiss_corpse_marker", "Dismiss body marker", "MARKER", "DISMISS", "cross"],
	]),
	...section("social", "Emotes", [
		...[
			["emote_cs_forward", "FORWARD"], ["emote_cs_left", "LEFT"], ["emote_cs_right", "RIGHT"], ["emote_cs_stop", "STOP"],
			["emote_cs_yes", "YES"], ["emote_cs_no", "NO"],
		].map(([a, v]) => [a, `Signal: ${v.toLowerCase()}`, "SIGNAL", v, "person"] as Row),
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
