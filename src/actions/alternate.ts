import { actions, hub } from "../shared";
import { pick } from "../telemetry/hub";

/**
 * Game toggles that SeatDeck sends as separate "open" / "close" actions, alternating per key.
 * The game's own door toggle only closes on some ships (Ironclad, 20 Dec 2026): it reports the doors as
 * "opened" even after every exterior door and ramp is shut, so each toggle press closes again.
 */
const ALTERNATE: Record<string, { open: string; close: string; state: string }> = {
	v_toggle_all_doors: { open: "v_open_all_doors", close: "v_close_all_doors", state: "vehicle.state.doors.open_state" },
};

const next = new Map<string, "open" | "close">();

/** The action to send for this key press: the open/close pair for an alternating toggle, else the action itself. */
export function alternateAction(keyId: string, action: string): string {
	const alt = ALTERNATE[action];
	if (!alt || !actions.list.has(alt.open) || !actions.list.has(alt.close)) return action;
	let dir = next.get(keyId);
	if (!dir) {
		// First press: open when the game says closed, otherwise close (the most likely wish with a door open).
		const s = hub.status.state === "live" ? String(pick(hub.latest, alt.state) ?? "") : "";
		dir = s.endsWith("CLOSED") ? "open" : "close";
	}
	next.set(keyId, dir === "open" ? "close" : "open");
	return dir === "open" ? alt.open : alt.close;
}

/** True when this toggle is sent as an alternating pair (its telemetry state can't confirm it). */
export const alternates = (action: string): boolean => !!ALTERNATE[action];
