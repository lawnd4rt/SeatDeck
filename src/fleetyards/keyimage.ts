import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import decode, { init } from "@jsquash/webp/decode.js";
import { PNG } from "pngjs";

/**
 * Turns a downloaded WebP ship picture into a small PNG for Stream Deck keys (key images are safest as PNG).
 * The WebP decoder (jSquash, Apache-2.0) runs as WebAssembly from the plugin's wasm folder.
 */
let ready: Promise<void> | undefined;
function load(): Promise<void> {
	ready ??= (async () => {
		const wasm = await (globalThis as any).WebAssembly.compile(await readFile(fileURLToPath(new URL("../wasm/webp_dec.wasm", import.meta.url))));
		await init(wasm);
	})();
	return ready;
}

/** Decodes a WebP (or passes a PNG through) and scales it to fit max x max, keeping transparency. */
export async function toKeyPng(src: Buffer, max = 220): Promise<Buffer> {
	if (src.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return src;
	await load();
	const img = await decode(new Uint8Array(src).buffer);
	const { width: w, height: h, data } = img;
	const k = Math.min(1, max / Math.max(w, h));
	const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
	const out = new PNG({ width: W, height: H });
	// Box filter: average the source pixels each target pixel covers (alpha-weighted colours).
	for (let y = 0; y < H; y++) {
		const y0 = Math.floor(y / k), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) / k)));
		for (let x = 0; x < W; x++) {
			const x0 = Math.floor(x / k), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) / k)));
			let r = 0, g = 0, b = 0, a = 0, n = 0;
			for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
				const i = (sy * w + sx) * 4, al = data[i + 3]!;
				r += data[i]! * al; g += data[i + 1]! * al; b += data[i + 2]! * al; a += al; n++;
			}
			const o = (y * W + x) * 4;
			out.data[o] = a ? Math.round(r / a) : 0; out.data[o + 1] = a ? Math.round(g / a) : 0; out.data[o + 2] = a ? Math.round(b / a) : 0;
			out.data[o + 3] = Math.round(a / n);
		}
	}
	return PNG.sync.write(out);
}
