// Landing-call speaker for the Web dashboard (0.29), used when "Landing calls" is set to the Web dashboard (SeatDeck
// itself can speak them instead; the iCUE widget plays no page sound). That page shows a speaker button in its
// header: click it once to allow sound (browsers block sound until the page is clicked) and to pick the output
// device. The choice is kept in this browser. Other pages ignore the calls.
(() => {
	const q = new URLSearchParams(location.search);
	if (q.get("layout") || q.has("demo")) return; // main page previews and demo pages never speak
	const me = q.get("profile") === "icue" ? "icue-none" : "web";
	const KEY = "seatdeck.voiceSink";
	let target = "off", ctx = null, sink = "", chain = Promise.resolve();
	const cache = new Map();
	try { sink = localStorage.getItem(KEY) || ""; } catch (_) { /* storage blocked */ }

	const css = document.createElement("style");
	css.textContent = `
	#sd-voice { margin-left: 10px; background: none; border: 1px solid var(--line, #444); color: var(--dim, #999); border-radius: 4px; padding: 1px 7px; font: inherit; letter-spacing: 1px; cursor: pointer; }
	#sd-voice.off { color: var(--warn, #fa0); border-color: var(--warn, #fa0); animation: sdvb 1.2s infinite; }
	@keyframes sdvb { 50% { opacity: 0.35; } }
	#sd-voice-pop { position: fixed; top: 4vh; right: 1.2vw; z-index: 20; background: #10161d; max-width: 420px; border: 1px solid var(--line, #444); border-radius: 6px; padding: 12px 14px; color: var(--text, #ddd); font-family: var(--font-body, sans-serif); font-size: 14px; letter-spacing: 0; min-width: 300px; box-shadow: 0 6px 24px #0008; }
	#sd-voice-pop select, #sd-voice-pop button { font: inherit; margin: 6px 6px 0 0; }
	#sd-voice-pop select { width: 100%; }
	#sd-voice-pop p { margin: 8px 0 0; color: var(--dim, #999); font-size: 12px; }`;
	document.head.appendChild(css);

	const btn = document.createElement("button");
	btn.id = "sd-voice";
	btn.title = "Landing calls: click to allow sound and pick the output device";
	btn.style.display = "none";
	btn.addEventListener("click", () => { unlock(); togglePop(); });
	const place = () => { const h = document.querySelector("header"); if (h && !btn.parentNode) h.appendChild(btn); };
	place();
	document.addEventListener("DOMContentLoaded", place);

	const unlocked = () => ctx && ctx.state === "running";
	function face() {
		btn.style.display = target === me ? "" : "none";
		btn.className = unlocked() ? "" : "off";
		btn.textContent = unlocked() ? "CALLS ON" : "CLICK FOR CALLS";
	}
	function unlock() {
		try {
			if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
			if (ctx.state !== "running") ctx.resume().then(face, face);
			applySink();
		} catch (_) { /* no Web Audio */ }
		face();
	}
	async function applySink() {
		if (!ctx || typeof ctx.setSinkId !== "function") return;
		try { await ctx.setSinkId(sink || ""); } catch (_) { sink = ""; try { await ctx.setSinkId(""); } catch (__) { /* default */ } }
	}

	let pop = null;
	async function togglePop() {
		if (pop) { pop.remove(); pop = null; return; }
		pop = document.createElement("div");
		pop.id = "sd-voice-pop";
		pop.innerHTML = `<b>Landing calls</b><br><label>Play on<select id="sd-voice-dev"><option value="">Default output</option></select></label>
			<button id="sd-voice-all">Show all devices</button><button id="sd-voice-test">Test</button><button id="sd-voice-close">Close</button>
			<p>Device names show after the page is allowed to use the microphone once (the microphone itself is never used).</p>`;
		document.body.appendChild(pop);
		const sel = pop.querySelector("#sd-voice-dev");
		const fill = async () => {
			let list = [];
			try { list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput" && d.deviceId !== "default"); } catch (_) { /* not allowed */ }
			sel.length = 1;
			list.forEach((d, i) => sel.add(new Option(d.label || `Output ${i + 1}`, d.deviceId)));
			sel.value = [...sel.options].some((o) => o.value === sink) ? sink : "";
			if (typeof (ctx && ctx.setSinkId) !== "function") { sel.disabled = true; sel.title = "This browser can't choose the output device"; }
		};
		await fill();
		sel.addEventListener("change", () => { sink = sel.value; try { localStorage.setItem(KEY, sink); } catch (_) { /* ignore */ } applySink(); });
		pop.querySelector("#sd-voice-all").addEventListener("click", async () => {
			try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); } catch (_) { /* declined */ }
			fill();
		});
		pop.querySelector("#sd-voice-test").addEventListener("click", () => play({ url: "/voice/kathleen/alt_100.wav", volume: 80, at: Date.now() }));
		pop.querySelector("#sd-voice-close").addEventListener("click", togglePop);
	}

	async function clip(url) {
		if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)));
		return cache.get(url);
	}
	function play(m) {
		if (!unlocked()) { face(); return; }
		chain = chain.then(async () => {
			if (Date.now() - m.at > 5000) return; // late calls are skipped
			try {
				const buf = await clip(m.url);
				const src = ctx.createBufferSource(), gain = ctx.createGain();
				gain.gain.value = Math.max(0, Math.min(1, (m.volume ?? 80) / 100));
				src.buffer = buf;
				src.connect(gain).connect(ctx.destination);
				await new Promise((res) => { src.onended = res; src.start(); setTimeout(res, buf.duration * 1000 + 1500); });
			} catch (_) { /* clip failed */ }
		});
	}

	function attach(es) {
		es.addEventListener("voice", (e) => { target = JSON.parse(e.data).target || "off"; face(); });
		es.addEventListener("say", (e) => { const m = JSON.parse(e.data); if (m.target === me) play({ ...m, at: Date.now() }); });
	}
	if (window.__scFeed) attach(window.__scFeed);
	else addEventListener("sc-feed", () => attach(window.__scFeed), { once: true });
	// Some browsers (and the iCUE widget) allow sound without a click: try once.
	try { ctx = new (window.AudioContext || window.webkitAudioContext)(); applySink(); ctx.onstatechange = face; } catch (_) { /* no Web Audio */ }
	face();
})();
