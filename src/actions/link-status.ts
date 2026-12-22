import streamDeck, { action, KeyDownEvent, SendToPluginEvent, SingletonAction, WillAppearEvent } from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { hub, landing, voice } from "../shared";
import { mfdKey } from "../ui/mfd";
import type { LinkStatus } from "../telemetry/hub";

/** Shows the state of the connection to the game. Press to force a reconnect attempt. */
@action({ UUID: "com.lawnd4rt.seatdeck.link" })
export class LinkStatusAction extends SingletonAction {
	constructor() {
		super();
		hub.on("status", () => this.#renderAll());
	}

	override async onWillAppear(ev: WillAppearEvent): Promise<void> {
		if (ev.action.isKey()) await ev.action.setImage(render(hub.status));
	}

	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		hub.stop();
		hub.start();
		await ev.action.showOk();
	}

	/** The settings panel: playback device list (sdpi datasource) and the test buttons. */
	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Record<string, never>>): Promise<void> {
		const p = ev.payload as { event?: string; request?: string } | null;
		if (p?.event === "voiceDevices") {
			const names = await voice.devices();
			const items = [{ value: "default", label: "Windows default playback device" }, ...names.map((n) => ({ value: n, label: n }))];
			if (!names.length) items.push({ value: "default", label: "(device list unavailable: default only)" } as { value: string; label: string });
			await streamDeck.ui.sendToPropertyInspector({ event: "voiceDevices", items });
			return;
		}
		if (p?.request === "testVoice") voice.say("test", "test button", true);
		if (p?.request === "testLanding" && !landing.test()) streamDeck.logger.info("voice: landing test skipped (Landing calls is Off)");
	}

	#renderAll(): void {
		const image = render(hub.status);
		this.actions.forEach((a) => {
			if (a.isKey()) void a.setImage(image);
		});
	}
}

function render(s: LinkStatus): string {
	const ch = s.channel ?? "";
	const key = (label: string, value: string, state: Parameters<typeof mfdKey>[0]["state"]) => mfdKey({ icon: "link", label, value, state });
	switch (s.state) {
		case "live":
			return key(`LINK ${ch}`, "LIVE", "ok");
		case "waiting":
			return key(`LINK ${ch}`, s.detail === "loading" ? "LOADING" : "SPAWN IN", "warn");
		case "api-off":
			return key(`LINK ${ch}`, "TELEM OFF", "warn");
		case "no-pass":
			return key(`LINK ${ch}`, "NO PASS", "warn");
		case "bad-pass":
			return key(`LINK ${ch}`, "BAD PASS", "bad");
		case "throttled":
			return key(`LINK ${ch}`, "WAIT", "warn");
		case "unsupported":
			return key(`LINK ${ch}`, "NOT IN BUILD", "bad");
		case "setup":
			return key("LINK", "SET FOLDER", "info");
		case "error":
			return key("LINK", "ERROR", "bad");
		default:
			return key("LINK", "NO GAME", "off");
	}
}
