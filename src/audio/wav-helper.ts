/**
 * Plays .wav alarms and voice callouts through one small, long-lived PowerShell helper, so a sound starts without
 * the PowerShell start-up delay. Alarms use System.Media.SoundPlayer; voice callouts use SeatDeck's small waveOut
 * player (winmm-player.ts, compiled by Windows PowerShell's own Add-Type), which can play on a chosen output device.
 * Both are part of Windows. It only plays sound; it sends no keys and never touches the game or any other window.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { WINMM_PLAYER_CS } from "./winmm-player";

const HELPER_PS1 = String.raw`
$ErrorActionPreference = 'Stop'
# UTF-8 both ways, so file paths (a user name with accents) and device names (any language) arrive intact.
try {
	$utf8 = New-Object System.Text.UTF8Encoding $false
	[Console]::InputEncoding = $utf8
	[Console]::OutputEncoding = $utf8
} catch { }
$script:voiceOk = $false
$script:voiceErr = ''
try {
	Add-Type -TypeDefinition ([IO.File]::ReadAllText($env:SCD_VOICE_CS)) -Language CSharp
	$script:voiceOk = $true
} catch {
	$script:voiceErr = $_.Exception.Message.Replace([Environment]::NewLine, ' ')
}
if ($script:voiceOk) { [Console]::Out.WriteLine('ready voice') } else { [Console]::Out.WriteLine('ready novoice ' + $script:voiceErr) }
[Console]::Out.Flush()
while ($true) {
	$line = [Console]::In.ReadLine()
	if ($null -eq $line) { break }
	$parts = $line.Split(' ', 3)
	$id = $parts[0]
	try {
		if ($parts[1] -eq 'play') {
			# Plays on a background thread and returns at once.
			$script:alarm = New-Object System.Media.SoundPlayer $parts[2]
			$script:alarm.Load()
			$script:alarm.Play()
			[Console]::Out.WriteLine("$id ok play")
		} elseif ($parts[1] -eq 'devices') {
			if (-not $script:voiceOk) { throw ('voice player unavailable: ' + $script:voiceErr) }
			[Console]::Out.WriteLine("$id ok " + [SeatDeckVoice]::DevicesJson())
		} elseif ($parts[1] -eq 'say') {
			# volume TAB device TAB file
			$a = $parts[2].Split([char]9)
			if ($script:voiceOk) {
				[SeatDeckVoice]::Say($a[2], [int]$a[0], $a[1])
				[Console]::Out.WriteLine("$id ok say")
			} else {
				# Without the voice player: Windows' default device, full volume.
				$script:voice = New-Object System.Media.SoundPlayer $a[2]
				$script:voice.Load()
				$script:voice.Play()
				[Console]::Out.WriteLine("$id ok soundplayer")
			}
		} elseif ($parts[1] -eq 'status') {
			if ($script:voiceOk) { [Console]::Out.WriteLine("$id ok " + [SeatDeckVoice]::LastDevice + ' | ' + [SeatDeckVoice]::LastError) } else { [Console]::Out.WriteLine("$id ok unavailable | " + $script:voiceErr) }
		} else {
			[Console]::Out.WriteLine("$id error unknown command")
		}
	} catch {
		[Console]::Out.WriteLine("$id error " + $_.Exception.Message.Replace([Environment]::NewLine, ' '))
	}
	[Console]::Out.Flush()
}
`;

export class WavHelper {
	#proc: ChildProcessWithoutNullStreams | undefined;
	#ready: Promise<void> | undefined;
	#nextId = 1;
	#pending = new Map<string, (line: string) => void>();

	constructor(
		private readonly workDir: string,
		private readonly log: (level: "info" | "warn" | "error", msg: string) => void,
		/** Replaceable for testing: command and arguments that start the helper. */
		private readonly launch: (script: string) => [string, string[]] = (script) => ["powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script]],
	) {}

	/** Starts the helper. Safe to call repeatedly. */
	start(): Promise<void> {
		if (this.#ready) return this.#ready;
		this.#ready = new Promise<void>((resolve, reject) => {
			mkdirSync(this.workDir, { recursive: true });
			const script = path.join(this.workDir, "seatdeck-sound.ps1");
			writeFileSync(script, HELPER_PS1);
			const cs = path.join(this.workDir, "seatdeck-voice.cs");
			writeFileSync(cs, WINMM_PLAYER_CS);
			const [cmd, args] = this.launch(script);
			const proc = spawn(cmd, args, { windowsHide: true, env: { ...process.env, SCD_VOICE_CS: cs } });
			this.#proc = proc;
			const timer = setTimeout(() => reject(new Error("sound helper did not start within 20 s")), 20_000);
			createInterface({ input: proc.stdout }).on("line", (line) => {
				if (line.startsWith("ready")) {
					clearTimeout(timer);
					this.voiceReady = line === "ready voice";
					this.log(this.voiceReady ? "info" : "warn", this.voiceReady ? "sound: helper ready (voice player on)" : `sound: helper ready, voice player off (${line.slice(14)}); voice calls use the default device`);
					return resolve();
				}
				const id = line.split(" ", 1)[0];
				const cb = this.#pending.get(id);
				if (cb) {
					this.#pending.delete(id);
					cb(line.slice(id.length + 1));
				}
			});
			createInterface({ input: proc.stderr }).on("line", (line) => this.log("warn", `sound helper: ${line}`));
			proc.on("exit", (code) => {
				this.log("warn", `sound: helper exited (${code})`);
				clearTimeout(timer);
				this.#proc = undefined;
				this.#ready = undefined;
				for (const cb of this.#pending.values()) cb("error helper exited");
				this.#pending.clear();
				reject(new Error(`sound helper exited (${code})`));
			});
		});
		this.#ready.catch((err) => this.log("error", `sound: ${err}`));
		return this.#ready;
	}

	/** Whether the voice player (output device choice) compiled; false means voice calls use SoundPlayer. */
	voiceReady = false;

	async #ask(command: string): Promise<string> {
		try {
			await this.start();
			const id = String(this.#nextId++);
			return await new Promise<string>((resolve) => {
				const timer = setTimeout(() => { this.#pending.delete(id); resolve("error timeout"); }, 5000);
				this.#pending.set(id, (line) => { clearTimeout(timer); resolve(line); });
				this.#proc!.stdin.write(`${id} ${command}\n`);
			});
		} catch (e) {
			return `error ${String(e)}`;
		}
	}

	/** Plays a .wav; resolves true when the helper accepted it. */
	async playWav(file: string): Promise<boolean> {
		return (await this.#ask(`play ${file}`)).startsWith("ok");
	}

	/** Queues a voice clip (one at a time) on the named output device ("" = Windows default). */
	async say(file: string, volume: number, device: string): Promise<boolean> {
		const clean = (s: string) => s.replace(/[\t\r\n]/g, " ");
		const reply = await this.#ask(`say ${Math.max(0, Math.min(100, Math.round(volume)))}\t${clean(device)}\t${clean(file)}`);
		if (!reply.startsWith("ok")) this.log("warn", `voice: ${reply}`);
		return reply.startsWith("ok");
	}

	/** Names of the Windows playback devices; empty when the voice player isn't available. */
	async devices(): Promise<string[]> {
		const reply = await this.#ask("devices");
		if (!reply.startsWith("ok ")) return [];
		try {
			const list = JSON.parse(reply.slice(3));
			return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
		} catch {
			return [];
		}
	}

	/** Last device used and last error, for the log. */
	async status(): Promise<string> {
		return (await this.#ask("status")).replace(/^ok /, "");
	}

	stop(): void {
		this.#proc?.kill();
	}
}
