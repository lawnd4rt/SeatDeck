/**
 * Plays .wav alarms through one small, long-lived PowerShell helper, so an alarm starts without the
 * PowerShell start-up delay. It only plays sound (System.Media.SoundPlayer); it sends no keys and never
 * touches the game or any other window.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const HELPER_PS1 = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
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
			const [cmd, args] = this.launch(script);
			const proc = spawn(cmd, args, { windowsHide: true });
			this.#proc = proc;
			const timer = setTimeout(() => reject(new Error("sound helper did not start within 20 s")), 20_000);
			createInterface({ input: proc.stdout }).on("line", (line) => {
				if (line === "ready") {
					clearTimeout(timer);
					this.log("info", "sound: helper ready");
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

	/** Plays a .wav; resolves true when the helper accepted it. */
	async playWav(file: string): Promise<boolean> {
		try {
			await this.start();
			const id = String(this.#nextId++);
			const reply = await new Promise<string>((resolve) => {
				const timer = setTimeout(() => { this.#pending.delete(id); resolve("error timeout"); }, 5000);
				this.#pending.set(id, (line) => { clearTimeout(timer); resolve(line); });
				this.#proc!.stdin.write(`${id} play ${file}\n`);
			});
			return reply.startsWith("ok");
		} catch {
			return false;
		}
	}

	stop(): void {
		this.#proc?.kill();
	}
}
