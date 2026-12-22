// Rewrites the item list (const META = ...) in the key settings panel (ui/group.html) from the catalog, so the panel
// always offers the same items and options as the plugin. Run after changing src/data/catalog.ts or src/voice/calls.ts:
//   node tools/gen-ui-meta.mjs
import { rollup } from "rollup";
import typescript from "@rollup/plugin-typescript";
import nodeResolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import json from "@rollup/plugin-json";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const out = path.join(mkdtempSync(path.join(tmpdir(), "sdmeta-")), "meta.mjs");
const b = await rollup({ input: "tools/meta-entry.ts", plugins: [typescript({ include: ["src/**/*.ts", "tools/*.ts"], noEmitOnError: false }), nodeResolve({ preferBuiltins: true }), json(), commonjs()], onwarn: () => {} });
await b.write({ file: out, format: "es" });
const { META } = await import(pathToFileURL(out).href);
const file = "com.lawnd4rt.seatdeck.sdPlugin/ui/group.html";
const html = readFileSync(file, "utf8");
const next = html.replace(/const META = .*;\n/, () => `const META = ${JSON.stringify(META)};\n`);
if (next === html) console.log("group.html: no change");
else { writeFileSync(file, next); console.log(`group.html: ${META.items.length} items written`); }
