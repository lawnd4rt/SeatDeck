import streamDeck from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CombatKey, FlightAssistKey, LegacyDataKey, PilotVitalKey, ShipSystemKey, WarningLightKey } from "./actions/group-key";
import { LinkStatusAction } from "./actions/link-status";
import { ShipViewKey } from "./actions/ship-view";
import { FlightInstrumentDial } from "./actions/speed-dial";
import { IndustrialKey, ModesKey, ShipOpsKey, SocialKey } from "./actions/command-key";
import { deaths, feed, hub, landing, passphrase, sound, ships, voice } from "./shared";
import { VOICES, DEFAULT_VOICE } from "./voice/voice";
import { DEFAULT_CHECK_GEAR_AT, parseApproach, parseHeights } from "./voice/landing";
import { deleteCertFiles, ensureCert, existingThumbprint, isTrusted, trust, untrust } from "./feed/tls";
import { dataPath, DATA_DIR } from "./datadir";
import { setLandingLimits } from "./feed/session";

/** Plugin-wide settings, edited in the Telemetry Link key's settings panel. */
type GlobalSettings = { gameFolder?: string; dashboardFeed?: boolean; passphrase?: string; dashboardLayout?: JsonValue; dashboardHttps?: boolean; fleetyards?: boolean; deathResetMinutes?: string | number; landingRating?: string; landingCustom?: string; httpsDeclined?: string;
	voiceOn?: boolean; voice?: string; voiceVolume?: number | string; voiceDevice?: string;
	landingCalls?: string; landingHeights?: string; approachAlert?: string | number; checkGearAt?: string | number; sinkRateCall?: boolean; checkGearCall?: boolean; landingRatingCall?: boolean };

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new LinkStatusAction());
streamDeck.actions.registerAction(new FlightInstrumentDial());
streamDeck.actions.registerAction(new ShipViewKey());
for (const key of [new WarningLightKey(), new ShipSystemKey(), new PilotVitalKey(), new CombatKey(), new FlightAssistKey(), new LegacyDataKey(), new ShipOpsKey(), new ModesKey(), new IndustrialKey(), new SocialKey()]) {
	streamDeck.actions.registerAction(key);
}

let globals: GlobalSettings = {};

// Dashboard layouts live in a file (%APPDATA%\SeatDeck\dashboard.json): they can grow to tens of KB, more than
// belongs in Stream Deck's settings. Layouts saved by 0.17-0.22 in the settings are moved to the file once.
const LAYOUT_FILE = dataPath("dashboard.json");
let layoutLoaded = false;
function loadLayout(s: GlobalSettings): void {
	if (layoutLoaded) return;
	layoutLoaded = true;
	try {
		feed.setLayout(JSON.parse(readFileSync(LAYOUT_FILE, "utf8")));
		return;
	} catch {
		/* no file yet */
	}
	if (s.dashboardLayout === undefined) return;
	feed.setLayout(s.dashboardLayout);
	try {
		mkdirSync(path.dirname(LAYOUT_FILE), { recursive: true });
		writeFileSync(LAYOUT_FILE, JSON.stringify(s.dashboardLayout));
		const next: GlobalSettings = { ...s };
		delete next.dashboardLayout;
		globals = next;
		void streamDeck.settings.setGlobalSettings(next);
		streamDeck.logger.info("dashboard layouts moved from the plugin settings to dashboard.json");
	} catch (e) {
		streamDeck.logger.warn(`dashboard layouts: ${String(e)}`);
	}
}

function applyGlobal(s: GlobalSettings): void {
	loadLayout(s);
	// Never write layouts back into the settings (they live in dashboard.json now).
	globals = { ...s };
	delete globals.dashboardLayout;
	passphrase.setManual(s.passphrase);
	hub.setGameFolder(s.gameFolder);
	feed.setEnabled(s.dashboardFeed === true);
	void applyHttps(s.dashboardHttps === true);
	void ships.setEnabled(s.fleetyards === true);
	deaths.setResetAfter(s.deathResetMinutes === undefined || s.deathResetMinutes === "" ? 60 : Number(s.deathResetMinutes));
	setLandingLimits(s.landingRating, s.landingCustom);
	const vol = Number(s.voiceVolume);
	voice.settings = {
		on: s.voiceOn !== false,
		voice: typeof s.voice === "string" && s.voice in VOICES ? s.voice : DEFAULT_VOICE,
		volume: s.voiceVolume === undefined || s.voiceVolume === "" || !Number.isFinite(vol) ? 80 : Math.max(0, Math.min(100, vol)),
		device: typeof s.voiceDevice === "string" && s.voiceDevice !== "default" ? s.voiceDevice : "",
	};
	const gearAt = Number(s.checkGearAt);
	landing.settings = {
		target: s.landingCalls === "web" ? "web" : s.landingCalls === "plugin" || s.landingCalls === "icue" ? "plugin" : "off", // iCUE (0.29.0.1-2) played nothing: now SeatDeck
		heights: parseHeights(s.landingHeights),
		approach: parseApproach(s.approachAlert),
		sinkRate: s.sinkRateCall === true,
		checkGear: s.checkGearCall === true,
		checkGearAt: s.checkGearAt !== undefined && s.checkGearAt !== "" && Number.isFinite(gearAt) && gearAt > 0 && gearAt <= 1000 ? gearAt : DEFAULT_CHECK_GEAR_AT,
		rating: s.landingRatingCall === true,
	};
	feed.setVoiceTarget(landing.settings.target);
}

// ---- Voice settings on the main page: the same plugin-wide settings as the Telemetry Link key's panel.
const VOICE_KEYS = ["voiceOn", "voice", "voiceVolume", "voiceDevice", "landingCalls", "landingHeights", "approachAlert", "checkGearAt", "sinkRateCall", "checkGearCall", "landingRatingCall"] as const;
feed.voiceApi = {
	get: async () => {
		const settings: Record<string, unknown> = {};
		for (const k of VOICE_KEYS) settings[k] = globals[k] ?? null;
		return { settings, devices: await voice.devices(), voices: VOICES };
	},
	save: (body) => {
		const next: GlobalSettings = { ...globals };
		const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);
		for (const k of VOICE_KEYS) {
			if (!(k in body)) continue;
			const v = body[k];
			if (k === "voiceOn" || k === "sinkRateCall" || k === "checkGearCall" || k === "landingRatingCall") { if (typeof v === "boolean") next[k] = v; continue; }
			if (k === "voiceVolume") { const n = Number(v); if (Number.isFinite(n)) next.voiceVolume = Math.max(0, Math.min(100, Math.round(n))); continue; }
			if (k === "voice") { if (typeof v === "string" && v in VOICES) next.voice = v; continue; }
			if (k === "landingCalls") { if (v === "off" || v === "plugin" || v === "web") next.landingCalls = v; continue; }
			const t = str(v);
			if (t !== undefined) (next as Record<string, unknown>)[k] = t;
		}
		globals = next;
		void streamDeck.settings.setGlobalSettings(next);
		applyGlobal(next);
		return true;
	},
	test: (what) => {
		if (what === "landing") return landing.test();
		voice.say("test", "main page test button", true);
		return true;
	},
};

// ---- optional https copy of the dashboard pages (for the iCUE web widget)
let httpsOn: boolean | undefined;
let httpsBusy: Promise<void> = Promise.resolve();
let askedFor = ""; // a certificate the user was already asked to trust this session

/** Shows the Windows "trust this certificate" prompt; remembers a decline so start-ups don't ask again. */
async function askTrust(force: boolean): Promise<void> {
	const cert = await ensureCert();
	if (await isTrusted(cert)) return;
	if (!force && (askedFor === cert.thumbprint || globals.httpsDeclined === cert.thumbprint)) return;
	askedFor = cert.thumbprint;
	streamDeck.logger.info("https: asking Windows to trust the SeatDeck localhost certificate");
	const ok = await trust(cert);
	streamDeck.logger.info(ok ? "https: certificate trusted" : "https: certificate not trusted (declined or failed); https pages will show a warning. Use the main page's button to ask again.");
	const next: GlobalSettings = { ...globals };
	if (ok) delete next.httpsDeclined;
	else next.httpsDeclined = cert.thumbprint;
	if (next.httpsDeclined !== globals.httpsDeclined) {
		globals = next;
		void streamDeck.settings.setGlobalSettings(next);
	}
}
feed.onTrustRequest = () => { httpsBusy = httpsBusy.then(() => askTrust(true)).catch((e) => { streamDeck.logger.warn(`https: ${String(e)}`); }); };

function applyHttps(on: boolean): Promise<void> {
	const was = httpsOn;
	httpsOn = on;
	if (was === on) return httpsBusy;
	httpsBusy = httpsBusy.then(async () => {
		try {
			if (on) {
				const cert = await ensureCert();
				feed.setHttps(true, cert);
				await askTrust(false);
			} else {
				feed.setHttps(false);
				// Only when switched off by the user (not at start-up): take the certificate back out and delete it.
				const thumbprint = was === true ? await existingThumbprint() : undefined;
				if (thumbprint) {
					if (await isTrusted({ thumbprint })) streamDeck.logger.info((await untrust(thumbprint)) ? "https: certificate removed" : "https: certificate not removed");
					await deleteCertFiles();
					askedFor = "";
					if (globals.httpsDeclined) { const next = { ...globals }; delete next.httpsDeclined; globals = next; void streamDeck.settings.setGlobalSettings(next); }
				}
			}
		} catch (e) {
			streamDeck.logger.warn(`https: ${String(e)}`);
		}
	});
	return httpsBusy;
}

// The main page's dashboard layouts are kept in a file outside the plugin folder (survives reinstalls).
feed.onLayoutSaved = (layout) => {
	try {
		mkdirSync(path.dirname(LAYOUT_FILE), { recursive: true });
		if (layout) writeFileSync(LAYOUT_FILE, JSON.stringify(layout));
		else rmSync(LAYOUT_FILE, { force: true });
	} catch (e) {
		streamDeck.logger.warn(`dashboard layouts: could not save: ${String(e)}`);
	}
};

streamDeck.settings.onDidReceiveGlobalSettings<GlobalSettings>((ev) => applyGlobal(ev.settings));

await streamDeck.connect();
applyGlobal(await streamDeck.settings.getGlobalSettings<GlobalSettings>());
hub.start();
// Start the sound helper now so the first alarm plays at once.
if (process.platform === "win32") void sound.start().catch(() => undefined);
