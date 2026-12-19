/**
 * Plays an alarm sound on the PC's default audio device (Windows only), in a short-lived hidden
 * PowerShell process. The file path and volume go through environment variables, never the
 * command line, so a path can't inject commands.
 *
 * - .wav: volume is applied here (16-bit PCM samples scaled into a temporary copy), then played with
 *   System.Media.SoundPlayer, which is built into every Windows and needs nothing else.
 * - other formats (.mp3, .wma, ...): WPF MediaPlayer (Media Foundation) with its dispatcher pumped so
 *   it actually plays; the Windows Media Player component is the fallback.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The plugin's own original alarm tone. */
export const BUILT_IN_ALARM = fileURLToPath(new URL("../sounds/alarm.wav", import.meta.url));

const WAV_SCRIPT = `
$ErrorActionPreference = 'Stop'
$p = New-Object System.Media.SoundPlayer $env:SCD_SOUND_FILE
$p.Load()
$p.PlaySync()
[Console]::Out.WriteLine('soundplayer')
`;

const MEDIA_SCRIPT = `
$ErrorActionPreference = 'Stop'
$file = $env:SCD_SOUND_FILE
$vol = [int]$env:SCD_SOUND_VOLUME
try {
	Add-Type -AssemblyName PresentationCore, WindowsBase
	$d = [System.Windows.Threading.Dispatcher]::CurrentDispatcher
	$pump = { $d.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Background) }
	$p = New-Object System.Windows.Media.MediaPlayer
	$p.Volume = $vol / 100.0
	$p.Open([Uri]::new($file))
	$t = 0
	while (-not $p.NaturalDuration.HasTimeSpan -and $t -lt 5000) { & $pump; Start-Sleep -Milliseconds 50; $t += 50 }
	if (-not $p.NaturalDuration.HasTimeSpan) { throw 'MediaPlayer could not open the file' }
	$p.Play()
	$end = [Math]::Min(30000, [int]$p.NaturalDuration.TimeSpan.TotalMilliseconds + 300)
	$t = 0
	while ($t -lt $end) { & $pump; Start-Sleep -Milliseconds 50; $t += 50 }
	$p.Close()
	[Console]::Out.WriteLine('mediaplayer')
} catch {
	$first = $_.Exception.Message
	$w = New-Object -ComObject WMPlayer.OCX
	$w.settings.volume = $vol
	$w.URL = $file
	$w.controls.play()
	$t = 0
	do { Start-Sleep -Milliseconds 200; $t += 200 } while (($w.playState -eq 9 -or $w.playState -eq 3 -or $w.playState -eq 6 -or $w.playState -eq 0) -and $t -lt 30000)
	$w.close()
	[Console]::Out.WriteLine('wmp (mediaplayer failed: ' + $first + ')')
}
`;

export type PlayResult = { ok: true; how: string } | { ok: false; detail: string };
type Log = (level: "info" | "warn", msg: string) => void;

/** A copy of a 16-bit PCM .wav with its samples scaled to the volume; the original file if it can't be scaled. */
export function wavAtVolume(file: string, volume: number): string {
	if (volume >= 100) return file;
	try {
		const buf = Buffer.from(readFileSync(file));
		if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return file;
		let pos = 12, bits = 0, dataAt = -1, dataLen = 0;
		while (pos + 8 <= buf.length) {
			const id = buf.toString("ascii", pos, pos + 4), len = buf.readUInt32LE(pos + 4);
			if (id === "fmt ") bits = buf.readUInt16LE(pos + 22);
			if (id === "data") { dataAt = pos + 8; dataLen = Math.min(len, buf.length - dataAt); break; }
			pos += 8 + len + (len % 2);
		}
		if (bits !== 16 || dataAt < 0) return file;
		const k = Math.max(0, volume) / 100;
		for (let i = dataAt; i + 1 < dataAt + dataLen; i += 2) buf.writeInt16LE(Math.round(buf.readInt16LE(i) * k), i);
		const out = path.join(tmpdir(), `seatdeck-alarm-${Math.round(volume)}-${path.basename(file)}`);
		writeFileSync(out, buf);
		return out;
	} catch {
		return file;
	}
}

/** Optional fast path for .wav files: a player that is already running (the key helper). */
let fastWav: ((file: string) => Promise<boolean>) | undefined;
export function setFastWavPlayer(fn: (file: string) => Promise<boolean>): void {
	fastWav = fn;
}

export async function playSound(file: string, volume = 80, log?: Log): Promise<PlayResult> {
	if (fastWav && process.platform === "win32" && file.toLowerCase().endsWith(".wav") && existsSync(file)) {
		const vol = Math.max(0, Math.min(100, Math.round(volume)));
		if (await fastWav(wavAtVolume(file, vol))) {
			log?.("info", `sound: played via helper (${file} at ${vol}%)`);
			return { ok: true, how: "helper" };
		}
		log?.("warn", "sound: helper could not play it, starting a separate player");
	}
	return playSoundProcess(file, volume, log);
}

function playSoundProcess(file: string, volume: number, log?: Log): Promise<PlayResult> {
	return new Promise((resolve) => {
		if (process.platform !== "win32") return resolve({ ok: false, detail: "sound playback is Windows only" });
		if (!existsSync(file)) {
			log?.("warn", `sound: file not found: ${file}`);
			return resolve({ ok: false, detail: "file not found" });
		}
		const vol = Math.max(0, Math.min(100, Math.round(volume)));
		const isWav = file.toLowerCase().endsWith(".wav");
		const target = isWav ? wavAtVolume(file, vol) : file;
		log?.("info", `sound: starting ${isWav ? "wav" : "media"} player for ${file} at ${vol}%`);
		const started = Date.now();
		const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", isWav ? WAV_SCRIPT : MEDIA_SCRIPT], {
			windowsHide: true,
			env: { ...process.env, SCD_SOUND_FILE: target, SCD_SOUND_VOLUME: String(vol) },
			stdio: ["ignore", "pipe", "pipe"],
		});
		let err = "", out = "";
		child.stdout.on("data", (d) => (out += String(d)));
		child.stderr.on("data", (d) => (err += String(d)));
		const kill = setTimeout(() => child.kill(), 45000);
		child.on("error", (e) => {
			clearTimeout(kill);
			log?.("warn", `sound: could not start PowerShell: ${String(e)}`);
			resolve({ ok: false, detail: String(e) });
		});
		child.on("exit", (code) => {
			clearTimeout(kill);
			const ms = Date.now() - started;
			if (code === 0) {
				log?.("info", `sound: played via ${out.trim() || "?"} (${ms} ms)`);
				return resolve({ ok: true, how: out.trim() });
			}
			const detail = (err.trim() || out.trim() || `exit ${code}`).replace(/\s+/g, " ").slice(0, 400);
			log?.("warn", `sound: playback failed after ${ms} ms (exit ${code}): ${detail}`);
			resolve({ ok: false, detail });
		});
	});
}
