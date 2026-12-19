/**
 * Cockpit-MFD key style: dark glass, glowing state-colored frame, line icon, label and value.
 * The glow is built from layered translucent strokes rather than SVG filters, and text is sized
 * by calculation, so keys render the same in any SVG renderer.
 */
import { ICONS } from "./icons";

export type State = "ok" | "warn" | "bad" | "off" | "info" | "idle";

/** Bright color for icon, frame and value. */
export const STATE_COLOR: Record<State, string> = {
	ok: "#2ecc71",
	warn: "#f5a623",
	bad: "#ff4d4d",
	off: "#6b6b6b",
	info: "#4fb3ff",
	idle: "#3d4852",
};

const FONT = "Segoe UI, Arial, sans-serif";

function esc(s: string): string {
	return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** Font size that keeps `text` within `width` px (bold capitals average about 0.7 em). */
function fitSize(text: string, max: number, width = 112): number {
	return Math.max(10, Math.min(max, Math.floor(width / (Math.max(1, text.length) * 0.7))));
}

function glowStroke(content: string, color: string, width: number, extra = ""): string {
	return (
		`<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" ${extra}>` +
		`<g stroke-width="${width + 6}" stroke-opacity=".12">${content}</g>` +
		`<g stroke-width="${width + 3}" stroke-opacity=".22">${content}</g>` +
		`<g stroke-width="${width}">${content}</g></g>`
	);
}

export type KeyOptions = {
	icon: string;
	label: string;
	value: string;
	state: State;
	/** Dims the frame and value (used for the blink "off" phase). */
	dim?: boolean;
};

/** A 144x144 MFD key as an SVG data URL. */
export function mfdKey(o: KeyOptions): string {
	const c = STATE_COLOR[o.state];
	const frameOpacity = o.dim ? 0.25 : 0.95;
	const valueColor = o.state === "idle" ? "#7d8a96" : c;
	const icon = ICONS[o.icon] ?? "";
	const vSize = fitSize(o.value, 28);
	const lSize = fitSize(o.label, 17);
	const frame = `<rect x="6" y="6" width="132" height="132" rx="12"/>`;
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
		`<defs><radialGradient id="g" cx="50%" cy="38%" r="72%"><stop offset="0" stop-color="#101c25"/><stop offset="1" stop-color="#04070a"/></radialGradient></defs>` +
		`<rect width="144" height="144" rx="16" fill="url(#g)"/>` +
		glowStroke(frame, c, 2.5, `opacity="${frameOpacity}"`) +
		`<path d="M15 15 h13 M15 15 v13 M129 129 h-13 M129 129 v-13" fill="none" stroke="${c}" stroke-width="2" stroke-opacity=".45"/>` +
		`<g transform="translate(47,10) scale(1.04)" opacity="${o.dim ? 0.45 : 1}">${glowStroke(icon, c, 3.2)}</g>` +
		`<text x="72" y="91" font-family="${FONT}" font-size="${lSize}" font-weight="600" fill="#9fb3c2" text-anchor="middle" letter-spacing="1.5">${esc(o.label)}</text>` +
		`<text x="72" y="123" font-family="${FONT}" font-size="${vSize}" font-weight="700" fill="${valueColor}" fill-opacity="${o.dim ? 0.4 : 1}" text-anchor="middle">${esc(o.value)}</text>` +
		`</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

/** A 48x48 icon for a dial's touch-strip segment. */
export function mfdIcon(icon: string, state: State): string {
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">` +
		glowStroke(ICONS[icon] ?? "", STATE_COLOR[state], 3) +
		`</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}
