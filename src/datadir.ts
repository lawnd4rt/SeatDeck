/**
 * SeatDeck's user data folder: %APPDATA%\\SeatDeck (layouts, deaths, FleetYards cache, certificate, user pages).
 * On first start after the rename from "SC Deck", the old %APPDATA%\\SC Deck folder is copied across once, so
 * saved layouts, the death counter, downloaded ship pictures and the trusted localhost certificate carry over.
 * The old folder is left in place (the user can delete it).
 */
import { cpSync, existsSync, mkdirSync, renameSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.env.APPDATA ?? os.homedir();
export const DATA_DIR = path.join(ROOT, "SeatDeck");
const OLD_DIR = path.join(ROOT, "SC Deck");

/** Copies the old "SC Deck" folder once. Never throws: a failed copy just means a fresh start. */
export function migrateDataDir(): "migrated" | "none" | "failed" {
	try {
		if (existsSync(DATA_DIR) || !existsSync(OLD_DIR)) return "none";
		mkdirSync(DATA_DIR, { recursive: true });
		cpSync(OLD_DIR, DATA_DIR, { recursive: true, errorOnExist: false });
		const oldCer = path.join(DATA_DIR, "tls", "SC-Deck-localhost.cer"), newCer = path.join(DATA_DIR, "tls", "SeatDeck-localhost.cer");
		if (existsSync(oldCer) && !existsSync(newCer)) renameSync(oldCer, newCer);
		return "migrated";
	} catch {
		return "failed";
	}
}

/** A path inside the data folder. */
export const dataPath = (...parts: string[]): string => path.join(DATA_DIR, ...parts);

/** Runs once, the first time any module asks for the data folder (before layouts, deaths or the cache load). */
export const MIGRATION = migrateDataDir();
