// Writes com.lawnd4rt.seatdeck.sdPlugin/THIRD-PARTY-NOTICES.txt from package-lock.json: every production
// (non-dev) package bundled into bin/plugin.js, with its licence text. Run: node tools/third-party-notices.mjs
import fs from "node:fs";
import path from "node:path";

const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const out = ["SeatDeck bundles the following third-party software in bin/plugin.js. Each package keeps its own licence.", "node-forge is used under its BSD-3-Clause option.", "Fonts (SIL OFL 1.1) are in overlay/fonts and the WebP decoder licences in wasm/, each with its licence file.", ""];
const entries = Object.entries(lock.packages).filter(([p, m]) => p.startsWith("node_modules/") && !m.dev && !m.devOptional);
const seen = new Set();
for (const [p, m] of entries.sort(([a], [b]) => a.localeCompare(b))) {
	const name = p.replace(/^.*node_modules\//, "");
	const key = `${name}@${m.version}`;
	if (seen.has(key)) continue;
	seen.add(key);
	const dir = path.join(p);
	const file = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f)) : undefined;
	const text = file ? fs.readFileSync(path.join(dir, file), "utf8").trim() : `(No licence file in the package; declared licence: ${m.license ?? "unknown"}.)`;
	out.push("=".repeat(100), `${name} ${m.version}  (${m.license ?? "see below"})`, "=".repeat(100), text, "");
}
fs.writeFileSync("com.lawnd4rt.seatdeck.sdPlugin/THIRD-PARTY-NOTICES.txt", out.join("\n"));
console.log(`${seen.size} packages`);
