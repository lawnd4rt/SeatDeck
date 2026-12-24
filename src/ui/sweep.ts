/**
 * Press confirmation: a bright comet runs once around the key's border, in the border's own colour,
 * with a fading tail (Vince, 23 Dec 2026). Replaces Stream Deck's green check on SeatDeck keys.
 * Display only: it plays after the game has accepted a command and never sends anything to the game.
 */
import type { KeyAction } from "@elgato/streamdeck";

const PREFIX = "data:image/svg+xml;charset=utf8,";
const FRAMES = 14;
const FRAME_MS = 45;
/** Keys with a sweep playing; their normal redraws wait until it ends. */
const active = new Set<string>();

/** The key's border colour, read from one of SeatDeck's SVG key images. */
export function borderColor(image: string | undefined): string | undefined {
	if (!image || !image.startsWith(PREFIX)) return undefined;
	return /<g fill="none" stroke="(#[0-9a-fA-F]{6})"/.exec(decodeURIComponent(image.slice(PREFIX.length)))?.[1];
}

export function sweeping(id: string): boolean {
	return active.has(id);
}

/** Mixes a #rrggbb colour with white (amount 0..1). */
function lighten(hex: string, amount: number): string {
	const n = parseInt(hex.slice(1), 16);
	const ch = (s: number) => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * amount);
	return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/** One frame: segments of the frame path (pathLength 100) ending at the comet's head. */
function overlay(color: string, head: number): string {
	const light = lighten(color, 0.7);
	const seg = (len: number, end: number, w: number, c: string, op: number) =>
		`<rect x="6" y="6" width="132" height="132" rx="12" pathLength="100" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${op}" stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${-(end - len)}"/>`;
	return (
		seg(26, head - 3, 7, color, 0.3) + seg(18, head - 1.5, 9, color, 0.6) + seg(11, head, 16, color, 0.25) +
		seg(11, head, 9, color, 1) + seg(6, head + 0.6, 4.5, light, 1) + seg(3, head + 0.8, 2, "#ffffff", 0.9)
	);
}

/**
 * Plays the sweep on a key over its current image. Resolves when done; the caller then redraws
 * the key normally. Returns false (nothing played) if the image isn't one of SeatDeck's SVG keys.
 */
export async function playSweep(id: string, a: KeyAction<any>, base: string | undefined, pressColor?: string): Promise<boolean> {
	if (!base || !base.startsWith(PREFIX) || active.has(id)) return false;
	const svg = decodeURIComponent(base.slice(PREFIX.length));
	const end = svg.lastIndexOf("</svg>");
	if (end < 0) return false;
	// The colour the key had when it was pressed (Vince: green key, green sweep), else its colour now.
	const color = pressColor ?? /<g fill="none" stroke="(#[0-9a-fA-F]{6})"/.exec(svg)?.[1] ?? "#2ecc71";
	active.add(id);
	try {
		for (let i = 1; i <= FRAMES; i++) {
			// The head goes once round (0 -> 100) and on by the tail's length, so the comet ends where it started.
			const head = (i / FRAMES) * 124;
			const frame = svg.slice(0, end) + overlay(color, head) + svg.slice(end);
			await a.setImage(PREFIX + encodeURIComponent(frame)).catch(() => undefined);
			await new Promise((r) => setTimeout(r, FRAME_MS));
		}
	} finally {
		active.delete(id);
	}
	return true;
}
