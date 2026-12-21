/**
 * SeatDeck's user data folder: %APPDATA%\\SeatDeck (layouts, deaths, FleetYards cache, certificate, user pages).
 */
import os from "node:os";
import path from "node:path";

const ROOT = process.env.APPDATA ?? os.homedir();
export const DATA_DIR = path.join(ROOT, "SeatDeck");

/** A path inside the data folder. */
export const dataPath = (...parts: string[]): string => path.join(DATA_DIR, ...parts);
