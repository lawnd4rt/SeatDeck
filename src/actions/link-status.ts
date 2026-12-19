import { action, KeyDownEvent, SingletonAction, WillAppearEvent } from "@elgato/streamdeck";
import { hub } from "../shared";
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
