import { EventEmitter } from "node:events";

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { toKeyPng } from "./keyimage";
import { dataPath } from "../datadir";

/**
 * Ship details from FleetYards.net's public API (https://api.fleetyards.net/v1, no key; docs.fleetyards.net).
 * Opt-in. Downloads the whole model list (so FleetYards never learns which ship you fly), keeps it on this PC
 * and refreshes it weekly. Nothing from the game is ever sent.
 *
 * Optional, separately: every ship's top view, downloaded only when the user asks, for their own use.
 * Ship renders belong to Cloud Imperium; SeatDeck ships none.
 */
export type ShipInfo = {
	sc: string;
	name: string;
	slug: string;
	maker?: string;
	makerCode?: string;
	role?: string;
	classification?: string;
	size?: string;
	crewMin?: number;
	crewMax?: number;
	cargo?: number;
	scm?: number;
	max?: number;
	length?: number;
	beam?: number;
	height?: number;
	mass?: number;
	hydrogen?: number;
	quantum?: number;
	status?: string;
	price?: number;
	pledge?: number;
	image?: string;
};

type Log = (level: "info" | "warn" | "error", msg: string) => void;
const API = "https://api.fleetyards.net/v1/models";
const WEEK = 7 * 86_400_000;
export const FY_DIR = dataPath("fleetyards");
const IMAGE_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(fleetyards\.net|fltyrd\.net)\//i;

const n = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const s = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function compact(m: any): ShipInfo | undefined {
	const sc = s(m?.scIdentifier)?.toLowerCase();
	if (!sc || !s(m?.name)) return undefined;
	const crew = m.crew ?? {};
	const top = m.media?.topView ?? m.media?.landedTopView;
	return {
		sc,
		name: m.name,
		slug: s(m.slug) ?? "",
		maker: s(m.manufacturer?.name),
		makerCode: s(m.manufacturer?.code),
		role: Array.isArray(m.fociLabels) && m.fociLabels.length ? m.fociLabels.join(" / ") : s(m.focus),
		classification: s(m.classificationLabel) ?? s(m.classification),
		size: s(m.metrics?.sizeLabel) ?? s(m.metrics?.size),
		crewMin: n(crew.min?.value ?? crew.min),
		crewMax: n(crew.max?.value ?? crew.max),
		cargo: n(m.metrics?.cargo),
		scm: n(m.speeds?.scmSpeed),
		max: n(m.speeds?.maxSpeed),
		length: n(m.metrics?.length),
		beam: n(m.metrics?.beam),
		height: n(m.metrics?.height),
		mass: n(m.metrics?.mass),
		hydrogen: n(m.metrics?.hydrogenFuelTankSize),
		quantum: n(m.metrics?.quantumFuelTankSize),
		status: s(m.productionStatus),
		price: n(m.price),
		pledge: n(m.pledgePrice),
		image: s(top?.mediumUrl) ?? s(top?.smallUrl) ?? s(top?.url),
	};
}

export class ShipCatalog extends EventEmitter {
	#enabled = false;
	#ships = new Map<string, ShipInfo>();
	#fetchedAt = 0;
	#busy = false;
	#timer: NodeJS.Timeout | undefined;
	#images = new Set<string>();
	imageJob: { running: boolean; done: number; total: number; error?: string } = { running: false, done: 0, total: 0 };

	constructor(
		private readonly version: string,
		private readonly log: Log,
		private readonly dir = FY_DIR,
	) {
		super();
	}

	get enabled(): boolean {
		return this.#enabled;
	}
	get count(): number {
		return this.#ships.size;
	}
	get fetchedAt(): number {
		return this.#fetchedAt;
	}
	get imageCount(): number {
		return this.#images.size;
	}

	async setEnabled(on: boolean): Promise<void> {
		if (on === this.#enabled) return;
		this.#enabled = on;
		clearInterval(this.#timer);
		if (!on) return;
		await this.#loadCache();
		await this.#scanImages();
		if (Date.now() - this.#fetchedAt > WEEK || !this.#ships.size) void this.refresh();
		this.#timer = setInterval(() => Date.now() - this.#fetchedAt > WEEK && void this.refresh(), 3_600_000);
		this.#timer.unref();
	}

	/** The ship for a telemetry class name ("AEGS_Gladius"); variants fall back to the base ship. */
	lookup(className: unknown): (ShipInfo & { hasImage: boolean; base: boolean }) | undefined {
		if (!this.#enabled || typeof className !== "string" || !className) return undefined;
		const parts = className.toLowerCase().split("_");
		for (let k = parts.length; k >= 2; k--) {
			const hit = this.#ships.get(parts.slice(0, k).join("_"));
			// base: no exact match, so this is the closest parent model (a variant FleetYards doesn't list).
			if (hit) return { ...hit, hasImage: this.#images.has(hit.sc), base: k < parts.length };
		}
		return undefined;
	}

	async refresh(): Promise<void> {
		if (this.#busy || !this.#enabled) return;
		this.#busy = true;
		try {
			const all: ShipInfo[] = [];
			for (let page = 1, pages = 1; page <= pages && page <= 50; page++) {
				const res = await fetch(`${API}?perPage=100&page=${page}`, { headers: { Accept: "application/json", "User-Agent": `SeatDeck/${this.version}` } });
				if (res.status === 429) throw new Error("FleetYards rate limit reached; trying again later");
				if (!res.ok) throw new Error(`FleetYards answered ${res.status}`);
				const body = (await res.json()) as { items?: unknown[]; meta?: { pagination?: { totalPages?: number } } };
				for (const m of body.items ?? []) {
					const c = compact(m);
					if (c) all.push(c);
				}
				pages = Number(body.meta?.pagination?.totalPages) || 1;
			}
			if (!all.length) throw new Error("FleetYards returned no ships");
			this.#ships = new Map(all.map((x) => [x.sc, x]));
			this.#fetchedAt = Date.now();
			await mkdir(this.dir, { recursive: true });
			await writeFile(path.join(this.dir, "models.json"), JSON.stringify({ fetchedAt: this.#fetchedAt, ships: all }));
			this.log("info", `fleetyards: ${all.length} ships downloaded`);
			this.emit("change");
		} catch (e) {
			this.log("warn", `fleetyards: ${String((e as Error)?.message ?? e)}`);
		} finally {
			this.#busy = false;
		}
	}

	async #loadCache(): Promise<void> {
		try {
			const d = JSON.parse(await readFile(path.join(this.dir, "models.json"), "utf8")) as { fetchedAt: number; ships: ShipInfo[] };
			this.#ships = new Map(d.ships.map((x) => [x.sc, x]));
			this.#fetchedAt = d.fetchedAt || 0;
		} catch {
			/* no cache yet */
		}
	}

	// ---- optional ship pictures (top views), for the user's own use
	#imgDir(): string {
		return path.join(this.dir, "images");
	}
	async #scanImages(): Promise<void> {
		try {
			this.#images = new Set((await readdir(this.#imgDir())).filter((f) => f.endsWith(".img")).map((f) => f.slice(0, -4)));
		} catch {
			this.#images = new Set();
		}
	}
	/** Path of a downloaded picture, if there is one. */
	imagePath(sc: string): string | undefined {
		if (!/^[a-z0-9_-]{1,80}$/.test(sc) || !this.#images.has(sc)) return undefined;
		return path.join(this.#imgDir(), `${sc}.img`);
	}

	/** Downloads every ship's top view that isn't on this PC yet. */
	async downloadImages(): Promise<void> {
		if (this.imageJob.running || !this.#enabled) return;
		if (!this.#ships.size) await this.refresh();
		const todo = [...this.#ships.values()].filter((x) => x.image && IMAGE_HOSTS.test(x.image) && !this.#images.has(x.sc));
		this.imageJob = { running: true, done: 0, total: todo.length };
		this.emit("images");
		await mkdir(this.#imgDir(), { recursive: true });
		try {
			for (const x of todo) {
				const res = await fetch(x.image!, { headers: { "User-Agent": `SeatDeck/${this.version}` } });
				if (res.status === 429) throw new Error("FleetYards rate limit reached; click again later to continue");
				const type = res.headers.get("content-type") ?? "";
				if (res.ok && /^image\//.test(type)) {
					const buf = Buffer.from(await res.arrayBuffer());
					if (buf.length < 5_000_000) {
						await writeFile(path.join(this.#imgDir(), `${x.sc}.img`), buf);
						await writeFile(path.join(this.#imgDir(), `${x.sc}.type`), type);
						this.#images.add(x.sc);
					}
				}
				this.imageJob.done++;
				if (this.imageJob.done % 10 === 0) this.emit("images");
				await new Promise((r) => setTimeout(r, 120)); // gentle on FleetYards' storage
			}
			this.log("info", `fleetyards: ${this.#images.size} ship pictures on this PC`);
		} catch (e) {
			this.imageJob.error = String((e as Error)?.message ?? e);
			this.log("warn", `fleetyards pictures: ${this.imageJob.error}`);
		} finally {
			this.imageJob.running = false;
			this.emit("images");
			this.emit("change");
		}
	}

	/** A small PNG of the picture for Stream Deck keys, made once from the download and kept next to it. */
	async keyImage(sc: string): Promise<Buffer | undefined> {
		const src = this.imagePath(sc);
		if (!src) return undefined;
		const png = path.join(this.#imgDir(), `${sc}.key.png`);
		try {
			return await readFile(png);
		} catch {
			try {
				const out = await toKeyPng(await readFile(src));
				await writeFile(png, out);
				return out;
			} catch (e) {
				this.log("warn", `fleetyards: key picture for ${sc}: ${String((e as Error)?.message ?? e)}`);
				return undefined;
			}
		}
	}

	async imageType(sc: string): Promise<string> {
		try {
			return (await readFile(path.join(this.#imgDir(), `${sc}.type`), "utf8")).trim() || "image/webp";
		} catch {
			return "image/webp";
		}
	}

	async deleteImages(): Promise<void> {
		await rm(this.#imgDir(), { recursive: true, force: true });
		this.#images = new Set();
		this.log("info", "fleetyards: ship pictures deleted");
		this.emit("images");
		this.emit("change");
	}

	status() {
		return { enabled: this.#enabled, ships: this.#ships.size, fetchedAt: this.#fetchedAt || null, pictures: this.#images.size, job: this.imageJob };
	}
}


