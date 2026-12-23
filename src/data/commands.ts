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
		["v_power_toggle", "Ship power toggle", "POWER", "TOGGLE", "power"],
		["v_power_toggle_thrusters", "Engines toggle", "ENGINES", "TOGGLE", "engine"],
		["v_power_toggle_shields", "Shields toggle", "SHIELDS", "TOGGLE", "shield"],
		["v_power_toggle_weapons", "Weapons power toggle", "WEAPONS", "TOGGLE", "crosshair"],
		["v_flightready", "Flight ready", "FLIGHT", "READY", "flightready"],
	]),
	...section("shipops", "Landing gear, VTOL, transform", [
		["v_toggle_landing_system", "Landing gear toggle", "GEAR", "TOGGLE", "gear"],
		["v_deploy_landing_system", "Landing gear down", "GEAR", "DOWN", "gear"],
		["v_retract_landing_system", "Landing gear up", "GEAR", "UP", "gear"],
		["v_vtol_toggle", "VTOL toggle", "VTOL", "TOGGLE", "vtol"],
		["v_vtol_on", "VTOL on", "VTOL", "ON", "vtol"],
		["v_vtol_off", "VTOL off", "VTOL", "OFF", "vtol"],
		["v_transform_cycle", "Transform cycle", "TRANSFORM", "CYCLE", "mode"],
		["v_transform_deploy", "Transform deploy", "TRANSFORM", "DEPLOY", "mode"],
		["v_transform_retract", "Transform retract", "TRANSFORM", "RETRACT", "mode"],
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
		["v_toggle_docking_request", "Docking request (docking ports)", "DOCKING", "REQUEST", "dock"],
		["v_atc_request", "Request landing / hangar (ATC)", "LANDING", "REQUEST", "landing"],
		["v_atc_loading_area_request", "Request loading area (ATC)", "LOADING", "AREA", "cargo"],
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
		["v_operator_mode_cycle_forward", "Operator mode forward", "OPERATOR", "NEXT", "mode"],
		["v_master_mode_cycle", "Master mode NAV / SCM", "MASTER", "CYCLE", "mode"],
		["v_master_mode_set_nav", "Master mode NAV", "MASTER", "NAV", "mode"],
		["v_master_mode_set_scm", "Master mode SCM", "MASTER", "SCM", "mode"],
		["v_toggle_qdrive_engagement", "Quantum drive engage", "QUANTUM", "ENGAGE", "quantum"],
		["v_enter_remote_turret_1", "Remote turret 1", "TURRET", "1", "crosshair"],
		["v_enter_remote_turret_2", "Remote turret 2", "TURRET", "2", "crosshair"],
		["v_enter_remote_turret_3", "Remote turret 3", "TURRET", "3", "crosshair"],
	]),
	...section("modes", "Flight assists", [
		["v_ifcs_vector_decoupling_toggle", "Coupled / decoupled", "COUPLED", "TOGGLE", "coupled"],
		["v_ifcs_vector_decoupling_off", "Coupled", "COUPLED", "ON", "coupled"],
		["v_ifcs_vector_decoupling_on", "Decoupled", "COUPLED", "OFF", "coupled"],
		["v_ifcs_toggle_gforce_safety", "G-safe toggle", "G-SAFE", "TOGGLE", "gsafe"],
		["v_ifcs_gsafe_on", "G-safe on", "G-SAFE", "ON", "gsafe"],
		["v_ifcs_gsafe_off", "G-safe off", "G-SAFE", "OFF", "gsafe"],
		["v_ifcs_toggle_esp", "ESP toggle", "ESP", "TOGGLE", "esp"],
		["v_ifcs_speed_limiter_toggle", "Speed limiter toggle", "LIMITER", "TOGGLE", "limiter"],
		["v_ifcs_speed_limiter_on", "Speed limiter on", "LIMITER", "ON", "limiter"],
		["v_ifcs_speed_limiter_off", "Speed limiter off", "LIMITER", "OFF", "limiter"],
		["v_ifcs_speed_limiter_up", "Speed limit + (hold)", "LIMITER", "+", "limiter", { hold: true }],
		["v_ifcs_speed_limiter_down", "Speed limit - (hold)", "LIMITER", "-", "limiter", { hold: true }],
		["v_ifcs_proximity_assist_toggle", "Proximity assist toggle", "PROX ASST", "TOGGLE", "proximity"],
		["v_ifcs_proximity_assist_on", "Proximity assist on", "PROX ASST", "ON", "proximity"],
		["v_ifcs_proximity_assist_off", "Proximity assist off", "PROX ASST", "OFF", "proximity"],
		["v_ifcs_gravity_compensation_toggle", "Gravity compensation toggle", "GRAV COMP", "TOGGLE", "gravity"],
		["v_ifcs_gravity_compensation_on", "Gravity compensation on", "GRAV COMP", "ON", "gravity"],
		["v_ifcs_gravity_compensation_off", "Gravity compensation off", "GRAV COMP", "OFF", "gravity"],
		["v_ifcs_stability_toggle", "Stability assist toggle", "STABILITY", "TOGGLE", "coupled"],
		["v_ifcs_stability_on", "Stability assist on", "STABILITY", "ON", "coupled"],
		["v_ifcs_stability_off", "Stability assist off", "STABILITY", "OFF", "coupled"],
		["v_ifcs_wind_compensation_toggle", "Wind compensation toggle", "WIND CMP", "TOGGLE", "air"],
		["v_ifcs_wind_compensation_on", "Wind compensation on", "WIND CMP", "ON", "air"],
		["v_ifcs_wind_compensation_off", "Wind compensation off", "WIND CMP", "OFF", "air"],
		["v_ifcs_command_toggle", "Command behaviour toggle", "CMD BHV", "TOGGLE", "heading"],
		["v_ifcs_command_on", "Command behaviour on", "CMD BHV", "ON", "heading"],
		["v_ifcs_command_off", "Command behaviour off", "CMD BHV", "OFF", "heading"],
		["v_ifcs_core_toggle", "IFCS core toggle", "IFCS CORE", "TOGGLE", "ship"],
		["v_ifcs_core_on", "IFCS core on", "IFCS CORE", "ON", "ship"],
		["v_ifcs_core_off", "IFCS core off", "IFCS CORE", "OFF", "ship"],
		["v_ifcs_throttle_swap_mode", "Throttle mode swap", "THROTTLE", "SWAP", "speed"],
		["v_ifcs_throttle_set_sticky", "Throttle sticky", "THROTTLE", "STICKY", "speed"],
		["v_ifcs_throttle_set_normal", "Throttle normal", "THROTTLE", "NORMAL", "speed"],
		["v_ifcs_reset_gmeter_max", "Reset G-meter max", "G-METER", "RESET", "gload"],
	]),
	...section("modes", "Weapons and PIPs", [
		["v_weapon_gimbals_state_toggle", "Gimbals lock toggle", "GIMBALS", "TOGGLE", "gimbal"],
		["v_weapon_gimbals_state_set_locked", "Gimbals lock", "GIMBALS", "LOCK", "gimbal"],
		["v_weapon_gimbals_state_set_unlocked", "Gimbals unlock", "GIMBALS", "UNLOCK", "gimbal"],
		["v_weapon_staggered_fire_toggle", "Staggered fire toggle", "STAGGER", "TOGGLE", "crosshair"],
		["v_weapon_staggered_fire_on", "Staggered fire on", "STAGGER", "ON", "crosshair"],
		["v_weapon_staggered_fire_off", "Staggered fire off", "STAGGER", "OFF", "crosshair"],
		["v_weapon_pip_toggle_lead_lag", "PIP lead / lag toggle", "PIP", "LEAD/LAG", "crosshair"],
		["v_weapon_pip_set_lead", "PIP lead", "PIP", "LEAD", "crosshair"],
		["v_weapon_pip_set_lag", "PIP lag", "PIP", "LAG", "crosshair"],
		["v_weapon_pip_combination_type_toggle", "PIP combined / single toggle", "PIP", "COMBINE", "crosshair"],
		["v_weapon_pip_combination_type_set_combined_weapon_group", "PIP combined per group", "PIP", "COMBINED", "crosshair"],
		["v_weapon_pip_combination_type_set_single", "PIP single", "PIP", "SINGLE", "crosshair"],
		["v_weapon_pip_fade_toggle", "PIP fade toggle", "PIP FADE", "TOGGLE", "crosshair"],
		["v_weapon_pip_fade_on", "PIP fade on", "PIP FADE", "ON", "crosshair"],
		["v_weapon_pip_fade_off", "PIP fade off", "PIP FADE", "OFF", "crosshair"],
		["v_weapon_pip_prec_line_toggle", "Precision line toggle", "PREC LINE", "TOGGLE", "crosshair"],
		["v_weapon_pip_prec_line_on", "Precision line on", "PREC LINE", "ON", "crosshair"],
		["v_weapon_pip_prec_line_off", "Precision line off", "PREC LINE", "OFF", "crosshair"],
		["v_weapon_ui_scale_toggle", "Weapon UI scale toggle", "WPN UI", "SCALE", "crosshair"],
		["v_weapon_ui_scale_on", "Weapon UI scale on", "WPN UI", "SCALE ON", "crosshair"],
		["v_weapon_ui_scale_off", "Weapon UI scale off", "WPN UI", "SCALE OFF", "crosshair"],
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
		["v_flight_advanced_hud_toggle", "Advanced HUD toggle", "ADV HUD", "TOGGLE", "eye"],
		["v_flight_advanced_hud_on", "Advanced HUD on", "ADV HUD", "ON", "eye"],
		["v_flight_advanced_hud_off", "Advanced HUD off", "ADV HUD", "OFF", "eye"],
	]),
	...section("modes", "VR and head tracking", [
		["hmd_toggle", "VR headset on / off", "VR", "TOGGLE", "visor"],
		["hmd_recenter", "VR recenter", "VR", "RECENTER", "visor"],
		["hmd_theater_mode_toggle", "VR theater mode", "VR", "THEATER", "visor"],
		["headtrack_enabled", "Head tracking on / off", "HEADTRACK", "TOGGLE", "eye"],
		["headtrack_recenter_device", "Head tracking recenter", "HEADTRACK", "RECENTER", "eye"],
		["foip_viewownplayer", "FOIP: view own face (hold)", "FOIP", "SELF", "person", { hold: true }],
		["foip_cyclechannel", "FOIP: cycle channel", "FOIP", "CHANNEL", "chat"],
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
		["v_salvage_toggle_beam_spacing_axis", "Beam spacing axis", "SPACING", "AXIS", "salvage"],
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
		["pc_pit_inventory", "Personal inventory", "INVENTORY", "OPEN", "cargo"],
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
