/**
 * Locates the active Star Citizen channel from the install folder the user entered, using only
 * files on disk. The channel whose Game.log was written most recently is the one in use.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export type GameChannel = {
	/** LIVE, PTU, EPTU, TECH-PREVIEW, ... (folder name). */
	channel: string;
	/** The channel folder, e.g. ...\StarCitizen\PTU. */
	dir: string;
	/** Full path to <channel>\Bin64\StarCitizen.exe. */
	exePath: string;
	/** Last write time of <channel>\Game.log in ms, or 0 when there is none. */
	logMtimeMs: number;
};

function channelAt(dir: string): GameChannel | undefined {
	const exePath = path.join(dir, "Bin64", "StarCitizen.exe");
	if (!existsSync(exePath)) return undefined;
	let logMtimeMs = 0;
	try {
		logMtimeMs = statSync(path.join(dir, "Game.log")).mtimeMs;
	} catch {
		// no log yet
	}
	return { channel: path.basename(dir).toUpperCase(), dir, exePath, logMtimeMs };
}

/**
 * Lists installed channels. Accepts either the StarCitizen folder or a channel folder such as
 * ...\StarCitizen\LIVE.
 */
export function listChannels(folder: string): GameChannel[] {
	const root = folder.trim().replace(/^"|"$/g, "");
	if (!root || !existsSync(root)) return [];
	// A channel folder (…\StarCitizen\LIVE) also counts its sibling channels, so the one being played
	// (newest Game.log) is still found when the player switches between LIVE and PTU.
	const direct = channelAt(root);
	if (direct) {
		const parent = path.dirname(root);
		const siblings = parent !== root ? listChannels(parent) : [];
		return siblings.length ? siblings : [direct];
	}
	const found: GameChannel[] = [];
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const ch = channelAt(path.join(root, entry.name));
		if (ch) found.push(ch);
	}
	return found;
}

/** The channel with the newest Game.log, or undefined when none is installed under the folder. */
export function activeChannel(folder: string): GameChannel | undefined {
	return listChannels(folder).sort((a, b) => b.logMtimeMs - a.logMtimeMs)[0];
}
