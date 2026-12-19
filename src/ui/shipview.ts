/**
 * Ship view key: the current ship's picture (downloaded from FleetYards.net by the user, if any) with
 * shield arcs per face and hull health. Without a picture, a plain SeatDeck outline stands in (own art).
 */
import { STATE_COLOR, type State } from "./mfd";

export type ShipViewData = {
	name?: string;
	picture?: string; // data: URL of the downloaded picture
	faces: number[]; // shield face ratios 0..1 (Front, Back, Left, Right; or 1-2 faces)
	shieldLevel?: number;
	hull?: number; // 0..1
	threat: boolean; // HIT / MISL / PROX lit
	seated: boolean;
};
export type ShipViewOptions = { mode: "picture" | "shields"; showName: boolean; rotate: number };

const FONT = "Segoe UI, Arial, sans-serif";
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

export function levelState(v: number | undefined): State {
	if (v === undefined) return "off";
	return v > 0.6 ? "ok" : v > 0.25 ? "warn" : v > 0.001 ? "bad" : "off";
}

/** SVG arc path on a circle (degrees, 0 = up, clockwise). */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
	const p = (a: number) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
	const [x0, y0] = p(a0), [x1, y1] = p(a1);
	return `M${x0!.toFixed(1)} ${y0!.toFixed(1)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1!.toFixed(1)} ${y1!.toFixed(1)}`;
}

/** Arcs for each shield face: [startDeg, endDeg] around the ship (front = up). */
export function faceArcs(n: number): [number, number][] {
	const g = 6; // gap between faces
	if (n <= 1) return [[0 + g, 360 - g]];
	if (n === 2) return [[-90 + g, 90 - g], [90 + g, 270 - g]];
	// Front, Back, Left, Right
	return [[-45 + g, 45 - g], [135 + g, 225 - g], [225 + g, 315 - g], [45 + g, 135 - g]];
}

function outline(cx: number, cy: number, s: number, color: string): string {
	// A plain arrowhead silhouette (SeatDeck's own placeholder, not a game ship).
	const pts = [[0, -1], [0.55, 0.75], [0.18, 0.5], [0, 0.85], [-0.18, 0.5], [-0.55, 0.75]].map(([x, y]) => `${(cx + x! * s).toFixed(1)},${(cy + y! * s).toFixed(1)}`).join(" ");
	return `<polygon points="${pts}" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
}

export function shipViewKey(d: ShipViewData, o: ShipViewOptions): string {
	const W = 144, cx = 72, cy = o.showName ? 64 : 72, R = o.showName ? 50 : 58;
	let body = "";
	const hullState = levelState(d.hull);
	const frame = d.threat ? STATE_COLOR.bad : d.seated ? STATE_COLOR.info : STATE_COLOR.idle;
	const k = o.mode === "picture" ? 1.05 : 0.8; // picture-only keys use more of the key
	const img = d.picture
		? `<g transform="rotate(${o.rotate} ${cx} ${cy})"><image href="${d.picture}" xlink:href="${d.picture}" x="${cx - R * k}" y="${cy - R * k}" width="${R * k * 2}" height="${R * k * 2}" preserveAspectRatio="xMidYMid meet"/></g>`
		: outline(cx, cy, R * 0.6, d.seated ? STATE_COLOR[hullState === "off" ? "info" : hullState] : STATE_COLOR.idle);
	body += img;
	if (o.mode === "shields" && d.seated) {
		const arcs = faceArcs(d.faces.length || 1);
		arcs.forEach(([a0, a1], i) => {
			const v = d.faces.length ? d.faces[i] : d.shieldLevel;
			const col = STATE_COLOR[levelState(v)];
			body += `<path d="${arc(cx, cy, R, a0, a1)}" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="9" stroke-linecap="round"/>`;
			if (v !== undefined && v > 0.001) body += `<path d="${arc(cx, cy, R, a0, a0 + (a1 - a0) * Math.min(1, v))}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`;
		});
		if (d.hull !== undefined) {
			const pct = Math.round(d.hull * 100);
			body += `<rect x="${cx - 22}" y="${cy + R * 0.5}" width="44" height="18" rx="4" fill="#05090d" fill-opacity=".8"/>` +
				`<text x="${cx}" y="${cy + R * 0.5 + 14}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="14" fill="${STATE_COLOR[hullState]}">${pct}%</text>`;
		}
	}
	if (o.showName) {
		const name = (d.name ?? (d.seated ? "SHIP" : "NO SHIP")).toUpperCase();
		const size = Math.max(10, Math.min(18, Math.floor(126 / (Math.max(1, name.length) * 0.66))));
		body += `<text x="${cx}" y="136" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${size}" fill="#d7e6f2">${esc(name)}</text>`;
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">` +
		`<rect width="144" height="144" rx="18" fill="#05090d"/><rect x="3" y="3" width="138" height="138" rx="16" fill="none" stroke="${frame}" stroke-width="3" stroke-opacity="${d.threat ? 1 : 0.6}"/>` +
		body + `</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}
