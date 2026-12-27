"""Makes SeatDeck's voice callout clips with Piper (https://github.com/rhasspy/piper).

    pip install piper-tts numpy
    python tools/make_voice.py <folder with the Piper voice models> [phrase ids to remake]

The models (.onnx + .onnx.json) come from the rhasspy/piper GitHub releases (voices v0.0.2):
en_US-kathleen-low, en_US-ryan-high, en_US-libritts-high. Phrases and voices: tools/voice-phrases.json.
Writes com.lawnd4rt.seatdeck.sdPlugin/sounds/voice/<voice>/<phrase>.wav (16-bit mono PCM): silence before the
words is cut, the end is kept as Piper made it plus 150 ms of silence (so short words like "Ten" aren't clipped), and
every clip is brought to the same peak level.
"""
import json, os, sys, wave
import numpy as np
from piper import PiperVoice, SynthesisConfig

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "com.lawnd4rt.seatdeck.sdPlugin", "sounds", "voice")
spec = json.load(open(os.path.join(ROOT, "tools", "voice-phrases.json")))
models = sys.argv[1] if len(sys.argv) > 1 else "."


def find(model):
    for dirpath, _, files in os.walk(models):
        for f in files:
            if f.lower() == f"{model}.onnx".lower() or f.lower() == f"{model.replace('_', '-').lower()}.onnx".lower():
                return os.path.join(dirpath, f)
    raise SystemExit(f"model {model}.onnx not found under {models}")


def tidy(pcm, rate):
    a = np.frombuffer(pcm, dtype=np.int16).astype(np.float32)
    loud = np.nonzero(np.abs(a) > 400)[0]
    if len(loud):
        a = a[max(0, loud[0] - int(0.01 * rate)):]
    a = np.concatenate([a, np.zeros(int(0.15 * rate), dtype=np.float32)])
    peak = np.max(np.abs(a)) or 1
    a = a * (0.8 * 32767 / peak)  # about -2 dBFS
    return np.clip(a, -32768, 32767).astype(np.int16).tobytes()


for vid, v in spec["voices"].items():
    voice = PiperVoice.load(find(v["model"]))
    folder = os.path.join(OUT, vid)
    os.makedirs(folder, exist_ok=True)
    only = sys.argv[2:]  # optional: phrase ids to remake, e.g. check_gear
    for pid, text in spec["phrases"].items():
        if only and pid not in only:
            continue
        extra = spec.get("phraseSettings", {}).get(pid, {})  # crisper takes for phrases that blur (noiseScale, noiseW)
        cfg = SynthesisConfig(speaker_id=v["speaker"], length_scale=v["lengthScale"],
                              noise_scale=extra.get("noiseScale"), noise_w_scale=extra.get("noiseW"))
        tmp = os.path.join(folder, f"{pid}.tmp.wav")
        with wave.open(tmp, "wb") as w:
            voice.synthesize_wav(text, w, syn_config=cfg)
        with wave.open(tmp, "rb") as r:
            rate, pcm = r.getframerate(), r.readframes(r.getnframes())
        os.remove(tmp)
        with wave.open(os.path.join(folder, f"{pid}.wav"), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(tidy(pcm, rate))
    print(vid, len(only) if only else len(spec["phrases"]), "clips")
