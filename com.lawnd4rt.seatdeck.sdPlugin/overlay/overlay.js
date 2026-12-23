// SeatDeck OBS overlays. One widget per page: overlay.html?w=<widget>[&bg=green|dark][&panel=0][&demo]
// Data comes from SeatDeck's dashboard feed on the same server (WebSocket /ws).
(() => {
	const q = new URLSearchParams(location.search);
	// Idle while the game isn't sending telemetry: drawing loops stop and the panels are hidden, so open pages
	// (browser, iCUE, OBS) use next to no CPU or GPU. They wake as soon as the link goes live. &awake turns this off.
	const idle = { on: false, timer: 0, sleepers: [], allowed: !q.has("demo") && !q.has("awake") };
	window.__scIdle = idle;
	/**
	 * The live feed over a WebSocket, with an EventSource-like interface (addEventListener(name, cb) with e.data as
	 * JSON text; onerror; readyState 1 = open). Browsers allow only 6 HTTP connections per address, so with
	 * EventSource a 7th OBS widget never connected; WebSockets don't count towards that. Reconnects by itself.
	 */
	function openFeed() {
		const L = {}, api = { readyState: 0, onerror: null, addEventListener: (n, f) => (L[n] = L[n] || []).push(f) };
		let retry = 1000;
		const connect = () => {
			let ws;
			try { ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`); } catch { setTimeout(connect, 3000); return; }
			ws.onopen = () => { api.readyState = 1; retry = 1000; };
			ws.onmessage = (m) => { let o; try { o = JSON.parse(m.data); } catch { return; } const data = JSON.stringify(o.data); (L[o.event] || []).forEach((f) => f({ data })); };
			ws.onclose = () => { api.readyState = 0; if (api.onerror) api.onerror(); setTimeout(connect, retry); retry = Math.min(retry * 2, 10000); };
		};
		connect();
		return api;
	}
	/** Runs `step` every animation frame while awake; parks it while idle. `step` returns false to stop for good. */
	function frameLoop(step) {
		const run = () => { if (step() === false) return; if (idle.on) idle.sleepers.push(run); else requestAnimationFrame(run); };
		requestAnimationFrame(run);
	}
	function setIdle(on, label) {
		const box = document.getElementById("sc-idle-msg");
		if (box && label) box.querySelector("span").textContent = label;
		if (idle.on === on) return;
		idle.on = on; document.documentElement.classList.toggle("sc-idle", on);
		if (!on) idle.sleepers.splice(0).forEach((f) => requestAnimationFrame(f));
	}
	const IDLE_TEXT = { "no-game": "Waiting for Star Citizen", setup: "Set the game folder in SeatDeck", "api-off": "Turn on Game Telemetry in the game's options", unreachable: "SeatDeck is not running", waiting: "Waiting to spawn", "no-pass": "Waiting for the telemetry passphrase", "bad-pass": "Telemetry passphrase rejected", unsupported: "This game build has no telemetry", throttled: "Waiting for the game", error: "Telemetry error" };
	/** Link state from the feed: live wakes at once; anything else goes idle after 5 s (no flicker on short drops). */
	function linkState(state) {
		if (!idle.allowed) return;
		if (state === idle.state && (idle.on || idle.timer)) return; // the same state again (feed retries): keep the timer running
		idle.state = state;
		clearTimeout(idle.timer); idle.timer = 0;
		if (state === "live") return setIdle(false);
		if (idle.on) return setIdle(true, IDLE_TEXT[state] || "Waiting for Star Citizen");
		idle.timer = setTimeout(() => { idle.timer = 0; setIdle(true, IDLE_TEXT[state] || "Waiting for Star Citizen"); }, 5000);
	}
	// Colours come from the active theme (CSS variables in overlay.css / themes.css).
	const C = Object.fromEntries(["ok", "warn", "bad", "off", "info", "idle", "text", "dim"].map((k) => [k, `var(--${k})`]));
	// Canvas drawing needs real colours: resolved from the theme, refreshed when the theme changes.
	let cssCache = {};
	const css = (v) => {
		const m = /^var\((--[a-z0-9-]+)\)$/.exec(v); if (!m) return v;
		if (!(m[1] in cssCache)) cssCache[m[1]] = getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || "#888888";
		return cssCache[m[1]];
	};
	const font = (w, px) => `${w} ${px}px ${css("var(--font-head)")}`;
	const hex6 = (c) => { const m = /^#([0-9a-f]{3})$/i.exec(c); return m ? "#" + [...m[1]].map((d) => d + d).join("") : c; };

	// ---- themes (themes.css). Main theme plus an optional second theme for a situation, per output (dashboard / OBS).
	const THEMES = [["mfd", "MFD (default)"], ["bureau", "Bureau (minimal office)"], ["bureau-dark", "Bureau Dark"], ["vector", "Vector (wireframe)"], ["command", "Command (bridge console)"],
		["amber", "Amber CRT"], ["blueprint", "Blueprint"], ["kneeboard", "Kneeboard (paper)"], ["redlight", "Red Light (night vision)"], ["glass", "Glass"],
		["hazard", "Hazard (industrial)"], ["neon", "Neon (synthwave)"], ["contrast", "High Contrast"], ["phosphor", "Phosphor (green terminal)"], ["tactical", "Tactical (red-orange HUD)"], ["soundings", "Soundings (navy and cyan)"]];
	const WHEN = [["", "Never"], ["combat", "Under fire (hit, missile or proximity warning)"], ["combatmode", "In combat mode or under fire (guns / missile operator mode too)"], ["quantum", "During quantum travel"], ["onfoot", "On foot"], ["ground", "In a ground vehicle"], ["gravlev", "On a gravlev"], ["boat", "In a boat"], ["armistice", "In an armistice zone"], ["hours", "Between set hours"]];
	window.SC_THEMES = THEMES; window.SC_THEME_WHEN = WHEN;
	const THEME_IDS = new Set(THEMES.map((t) => t[0]));
	const theme = { cfg: {}, role: /dashboard/.test(location.pathname) ? "dash" : "obs", manual: null, until: 0, current: "" };
	window.__scTheme = theme; window.__scThemeTick = () => themeTick(undefined);
	function setTheme(id) {
		if (!THEME_IDS.has(id)) id = "mfd";
		if (theme.current === id) return;
		theme.current = id; cssCache = {};
		if (id === "mfd") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = id;
	}
	function situation(f, when) {
		const hour = new Date().getHours(), from = theme.cfg.from ?? 20, to = theme.cfg.to ?? 6;
		if (when === "hours") return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
		if (!f) return false;
		const underFire = () => raised(f, "hit") || raised(f, "misl") || raised(f, "prox");
		if (when === "combat") return underFire();
		if (when === "combatmode") return underFire() || /COMBAT|MISSILE/.test(String(pick(f, "actor.state.operator_mode") || ""));
		if (when === "quantum") { const st = String(pick(f, `${V}.quantum_travel.state`) || ""); return /SPOOL|CALIBRAT|TRAVEL|ALIGN/.test(st) && !/IDLE|OFF|UNSPECIFIED/.test(st); }
		if (when === "onfoot") return f.actor != null && !seatedIn(f);
		if (when === "ground" || when === "gravlev" || when === "boat") return vehicleType(f) === when;
		if (when === "armistice") return pick(f, "actor.state.location.armistice_zone") === true;
		return false;
	}
	function themeTick(f) {
		const main = theme.cfg[theme.role] || "mfd", alt = theme.cfg[theme.role + "Alt"], when = theme.cfg.when;
		let useAlt = false;
		if (alt && when) {
			// Stays on the second theme a little after the situation ends, so it doesn't flicker.
			if (situation(f, when)) theme.until = Date.now() + (when === "combat" || when === "combatmode" ? 10000 : 3000);
			useAlt = Date.now() < theme.until;
		}
		if (theme.manual) useAlt = theme.manual === "alt" && !!alt;
		setTheme(q.get("theme") || (useAlt ? alt : main));
		applyLook();
	}
	// ---- Mk II look (0.28): html.mk2 plus frame / header / background / number style. Each setting is the user's choice
	// (layout theme, OBS theme or &frame= ... on the address) or else the theme's default (--mk-frame ... in the CSS).
	const LOOK = { frame: ["notched", "brackets", "double", "rounded", "none"], head: ["bar", "inverted", "ticks", "plain"], bg: ["grid", "scanlines", "glow", "none"], num: ["solid", "hollow"] };
	window.SC_LOOK = LOOK;
	let lookKey = "";
	// Fonts without equal-width digits get a digits-only copy that has them (fonts/sdnum-*), so numbers don't jitter.
	const NUM_FONT = { Orbitron: 1, Rajdhani: 1, Oswald: 1, Antonio: 1 };
	const numFont = (stack) => { const first = stack.split(",")[0].replace(/["']/g, "").trim(); return NUM_FONT[first] ? `"SeatDeck Num ${first}", ${stack}` : stack; };
	function applyLook() {
		const cfg = theme.cfg || {}, root = document.documentElement;
		const mk2 = (q.get("look") || cfg.look || "mk2") === "mk2"; // Mk II is the default from 0.28; Classic by choice
		const pick2 = (k) => q.get(k) || cfg[k] || "";
		const key = [mk2, theme.current, ...Object.keys(LOOK).map(pick2), cfg.style, q.get("icons"), cfg.icons].join("|");
		if (key === lookKey) return;
		lookKey = key;
		root.classList.toggle("mk2", mk2);
		const icons = q.get("icons") || cfg.icons || (mk2 ? "on" : "off");
		root.classList.toggle("sd-icons", icons === "on" || icons === "1");
		root.style.removeProperty("--font-head"); root.style.removeProperty("--font-body");
		// Dashboard panel style: blended (one surface, thin dividers; the default) or separate cards; both looks.
		if (theme.role === "dash" && document.body) document.body.classList.toggle("blended", (q.get("style") || cfg.style || "blended") === "blended");
		if (!mk2) { for (const k of Object.keys(LOOK)) delete root.dataset["mk" + k[0].toUpperCase() + k.slice(1)]; cssCache = {}; return; }
		const cs = getComputedStyle(root);
		for (const [k, opts] of Object.entries(LOOK)) {
			const v = pick2(k) || cs.getPropertyValue(`--mk-${k}`).trim();
			root.dataset["mk" + k[0].toUpperCase() + k.slice(1)] = opts.includes(v) ? v : opts[0];
		}
		root.style.setProperty("--font-head", numFont(cs.getPropertyValue("--font-head").trim()));
		root.style.setProperty("--font-body", numFont(cs.getPropertyValue("--font-body").trim()));
		cssCache = {};
	}
	async function themeInit() {
		try {
			if (theme.role === "dash") theme.cfg = window.__scDashTheme || {};
			else if (!q.has("default")) { const st = (await (await fetch("/layout", { cache: "no-store" })).json()).store; theme.cfg = (st && st.obs) || {}; }
		} catch (_) { theme.cfg = {}; }
		lookKey = "";
		themeTick(undefined);
	}
	if (document.querySelector("[data-widget]") || document.getElementById("stage")) themeInit();
	const V = "vehicle.state";
	// In a seat: a ship (vehicle data) or any real seat; ground vehicles send only the seat, chairs report on foot.
	// Seated with no vehicle data (ground vehicles): name it from the seat, e.g. ANVL_Spartan_SCItem_Seat_Driver_… -> SPARTAN.
	const groundVehicle = (f) => {
		const seat = String(pick(f, "actor.state.seat_name") || ""), m = seat.match(/^([A-Za-z0-9]+)_(.+?)_SCItem/);
		if (!m) return { name: "SEATED", cls: "NO VEHICLE DATA" };
		const code = m[1].toUpperCase(), role = /_Seat_([A-Za-z]+)/.exec(seat);
		return { name: m[2].replace(/_/g, " ").toUpperCase(), cls: `${(MAKERS[code] || code)}${role ? " · " + role[1].toUpperCase() : ""} · NO VEHICLE DATA` };
	};
	const seatedIn = (f) => pick(f, "vehicle.state.class_name") != null || pick(f, "actor.state.locomotion") === "ACTOR_LOCOMOTION_STATE_SEATED";
	// Vehicle type from the game (spaceship / ground / gravlev / boat). Ground vehicles send no vehicle data yet (5.0.4),
	// so a real seat without vehicle data counts as ground.
	const vehicleType = (f) => {
		const t = String(pick(f, "vehicle.state.type") || "");
		if (t && !/UNSPECIFIED/.test(t)) return t.replace("VEHICLE_TYPE_", "").toLowerCase();
		if (pick(f, "vehicle.state.class_name") != null) return "spaceship";
		return seatedIn(f) ? "ground" : "";
	};
	window.scVehicleType = vehicleType;
	// Short maker name: SeatDeck's list first, then the game's own manufacturer name, then the class-name prefix.
	const makerOf = (f, code) => MAKERS[code] || String(pick(f, "vehicle.state.manufacturer") || "").toUpperCase() || code;
	const I = `${V}.flight.instruments`;
	const pick = (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
	const num = (o, p) => { const v = pick(o, p); return typeof v === "number" && Math.abs(v) < 1e30 ? v : undefined; };
	// Rounded down like the game shows it (99.67 is 99%, not 100%).
	const pct = (g) => (g && g.max > 0 ? Math.floor((100 * g.current) / g.max + 1e-4) : undefined);
	const ann = (f, k) => String(pick(f, `${V}.annunciators.${k}`) ?? "");
	const lit = (f, k) => { const s = ann(f, k); return s !== "" && !s.endsWith("_OFF") && !s.endsWith("_UNSPECIFIED"); };
	// Warning lights (HIT, MISL, PROX) count only when raised (MINOR/MAJOR); NOMINAL means "no warning".
	const raised = (f, k) => { const st = ann(f, k); return st.includes("MINOR") || st.includes("MAJOR"); };
	// SHLD too: some ships never light RADR (Ironclad), so engines off must not read as a dead ship.
	const powered = (f) => lit(f, "radr") || lit(f, "thr") || lit(f, "shld");
	const POWER_FLAG = { wpn: "weapons", shld: "shield_generators", cool: "coolers" };
	const MAKERS = { AEGS: "AEGIS", ANVL: "ANVIL", ARGO: "ARGO", BANU: "BANU", CNOU: "C.O.", CRUS: "CRUSADER", DRAK: "DRAKE", ESPR: "ESPERIA", GAMA: "GATAC",
		KRIG: "KRUGER", MISC: "MISC", MRAI: "MIRAI", ORIG: "ORIGIN", RSI: "RSI", TMBL: "TUMBRIL", XNAA: "AOPOA", GRIN: "GREYCAT", ANVIL: "ANVIL" };
	const el = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; };

	// ---- line chart helper (rolling 2 minutes at 2 samples/s)
	function chart(canvas, color, fixed) {
		const pts = [];
		return {
			push(v) { pts.push(v); if (pts.length > 240) pts.shift(); },
			draw() {
				const w = (canvas.width = canvas.clientWidth), h = (canvas.height = canvas.clientHeight), x = canvas.getContext("2d");
				const col = hex6(css(color));
				x.strokeStyle = css("var(--grid)"); x.lineWidth = 1;
				for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, (h * i) / 4); x.lineTo(w, (h * i) / 4); x.stroke(); }
				if (pts.length < 2) return;
				const lo = fixed ? fixed[0] : Math.min(...pts), hi = fixed ? fixed[1] : Math.max(...pts, lo + 1);
				const px = (i) => w - (pts.length - 1 - i) * (w / 239), py = (v) => h - 6 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (h - 12);
				const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, col + "55"); g.addColorStop(1, col + "00");
				x.beginPath(); pts.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
				x.lineTo(px(pts.length - 1), h); x.lineTo(px(0), h); x.closePath(); x.fillStyle = g; x.fill();
				x.beginPath(); pts.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
				x.strokeStyle = col; x.lineWidth = Number(css("var(--line-w)")) || 3; x.shadowColor = col; x.shadowBlur = Number(css("var(--glow-blur)")) || 0; x.stroke();
			},
		};
	}

	// ---- death counter (GAME_EVENT_TYPE_ACTOR_DEAD / _DOWNED, counted by SeatDeck and kept on the PC)
	function deathWidget(p, withDowns) {
		p.appendChild(el(`<div class="title">${withDowns ? "Deaths · Downs" : "Deaths"}</div>`));
		const row = el(`<div style="display:flex;gap:34px;align-items:baseline;margin-top:4px"></div>`); p.appendChild(row);
		const d = el(`<div class="big" style="font-size:84px;line-height:1">0</div>`); row.appendChild(d);
		const dn = el(`<div class="big" style="font-size:52px;line-height:1;color:var(--warn)">0<small style="font-size:18px;color:var(--dim);margin-left:6px">DOWNED</small></div>`); if (withDowns) row.appendChild(dn);
		const since = el(`<div class="cls" style="position:absolute;left:20px;bottom:14px;font-size:15px">&nbsp;</div>`); p.appendChild(since);
		const dash = !!document.getElementById("main");
		let armed = 0;
		const btn = el(`<div class="tbtn" role="button" style="position:absolute;right:18px;bottom:14px;width:110px;height:44px;padding:0"><b style="font-size:15px">RESET</b></div>`);
		if (dash) { p.appendChild(btn); btn.addEventListener("click", async () => {
			if (Date.now() > armed) { armed = Date.now() + 2000; btn.classList.add("arm"); btn.querySelector("b").textContent = "AGAIN"; setTimeout(() => { btn.classList.remove("arm"); btn.querySelector("b").textContent = "RESET"; }, 2000); return; }
			armed = 0; btn.classList.remove("arm"); btn.querySelector("b").textContent = "RESET";
			if (!q.has("demo")) await fetch("/deaths/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
			else show({ deaths: 0, downs: 0, since: Date.now() });
		}); }
		let cur = -1;
		const show = (st) => {
			if (!st) return;
			const n = st.deaths || 0;
			if (n !== cur && cur >= 0 && n > cur) { d.classList.remove("pop"); void d.offsetWidth; d.classList.add("pop"); }
			cur = n; d.textContent = String(n); d.style.color = n ? C.bad : C.text;
			dn.firstChild.textContent = String(st.downs || 0);
			const ago = Math.max(0, Date.now() - (st.since || Date.now())), h = Math.floor(ago / 3600000), m = Math.floor((ago % 3600000) / 60000);
			const dur = `${h ? h + "H " : ""}${m}M`;
			since.textContent = withDowns ? `SINCE ${new Date(st.since || Date.now()).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} · ${dur}` : `COUNTING ${dur}`;
		};
		let last;
		return { frame: (f) => { if (f && f.sc_deaths) { last = f.sc_deaths; show(last); } }, deaths: (st) => { last = st; show(st); } };
	}

	// ---- game debug data (game.debug: present while Debug Info is on in the game's options)
	// A titled grid of small labelled values. defs: [label, (frame) => [text, colour] | undefined].
	function pillPanel(title, cols, defs, fs = 18) {
		return (p) => {
			p.appendChild(el(`<div class="title">${title}</div>`));
			const grid = el(`<div class="pills" style="grid-template-columns:repeat(${cols},1fr);gap:8px;margin-top:10px"></div>`); p.appendChild(grid);
			const cells = defs.map(([l]) => { const d = el(`<div class="pill" style="font-size:${fs}px;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><small>${l}</small><span>—</span></div>`); grid.appendChild(d); return d; });
			return (f) => defs.forEach(([, read], i) => { const r = f ? read(f) : undefined; cells[i].querySelector("span").textContent = r ? r[0] : "—"; cells[i].style.color = r ? r[1] : C.off; });
		};
	}
	const avail = (path) => (f) => { const a = pick(f, path); if (!pick(f, `${V}.flight.settings`)) return undefined; return !a || !a.enabled ? ["OFF", C.off] : a.active ? ["ON", C.ok] : ["STBY", C.info]; };
	const onoff = (path, need, on = "ON", off = "OFF", onC = C.ok) => (f) => (pick(f, need) == null ? undefined : pick(f, path) === true ? [on, onC] : [off, C.off]);
	const enumTxt = (path, prefix) => (f) => { const v = String(pick(f, path) ?? "").replace(prefix, ""); return v && v !== "UNSPECIFIED" ? [v.replace(/_/g, " "), C.info] : undefined; };
	const pctTxt = (v, warn = 25, crit = 10) => (typeof v !== "number" ? undefined : [`${Math.round(v * 100)}%`, v * 100 <= crit ? C.bad : v * 100 <= warn ? C.warn : C.ok]);
	function barsWidget(title, defs) {
		return (p) => {
			p.appendChild(el(`<div class="title">${title}</div>`));
			const rows = defs.map(([l]) => { const r = el(`<div style="margin-top:12px"><div class="cls" style="display:flex;justify-content:space-between;font-size:16px"><span>${l}</span><b style="font-size:20px">—</b></div><div class="track" style="height:14px;margin-top:4px"><div class="fill" style="width:0%"></div></div></div>`); p.appendChild(r); return r; });
			return (f) => defs.forEach(([, read], i) => {
				const r = f ? read(f) : undefined, b = rows[i].querySelector("b"), fill = rows[i].querySelector(".fill");
				if (!r) { b.textContent = "—"; b.style.color = C.off; fill.style.width = "0%"; return; }
				b.textContent = r[1]; b.style.color = r[2]; fill.style.width = `${Math.round(100 * Math.max(0, Math.min(1, r[0])))}%`; fill.style.background = r[2];
			});
		};
	}
	const level = (path, warn = 25, crit = 10) => (f) => { const v = pick(f, path); if (typeof v !== "number") return undefined; const t = pctTxt(v, warn, crit); return [v, t[0], t[1]]; };

	function debugWidget(p, kind) {
		const perf = kind === "perf";
		p.appendChild(el(`<div class="title">${perf ? "Performance" : "Connection"}</div>`));
		const val = el(`<div class="val big"><span>—</span><small>${perf ? "FPS" : "MS PING"}</small></div>`); p.appendChild(val);
		const cv = el(`<canvas style="top:58px;height:78px;bottom:auto"></canvas>`); p.appendChild(cv);
		const ch = chart(cv, C.info, perf ? [0, 144] : [0, 300]);
		frameLoop(() => { if (!cv.isConnected) return false; ch.draw(); });
		const grid = el(`<div class="stats" style="grid-template-columns:repeat(4,1fr);position:absolute;left:20px;right:20px;bottom:14px;gap:4px 18px;white-space:nowrap"></div>`); p.appendChild(grid);
		const cell = (l) => { const d = el(`<div><b style="font-size:22px">—</b><span>${l}</span></div>`); grid.appendChild(d); return d.querySelector("b"); };
		const cells = perf ? [cell("FRAME MS"), cell("MAIN MS"), cell("RENDER MS"), cell("GPU MS")] : [cell("LOSS %"), cell("IN / OUT KB/S"), cell("SERVER FPS"), cell("HITCHES")];
		const vram = perf ? el(`<div style="position:absolute;left:20px;right:20px;bottom:76px"><div class="cls" style="font-size:14px;display:flex;justify-content:space-between"><span>VRAM</span><span class="vt">—</span></div><div class="track" style="height:8px;margin-top:3px"><div class="fill" style="width:0%"></div></div></div>`) : el(`<div class="cls" style="position:absolute;left:20px;right:20px;bottom:76px;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">&nbsp;</div>`);
		p.appendChild(vram);
		const off = el(`<div class="cls" style="position:absolute;left:20px;right:20px;top:70px;text-align:center;font-size:17px;display:none">Turn on Debug Info in the game's options<br>(Options › Comms, FOIP, VR &amp; Head Tracking)</div>`); p.appendChild(off);
		const n = (v) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v !== "" && isFinite(Number(v)) ? Number(v) : undefined);
		const fx = (v, d = 1) => (v === undefined ? "—" : v.toFixed(d));
		const col = (v, good, warn, lowIsGood) => (v === undefined ? C.off : lowIsGood ? (v <= good ? C.ok : v <= warn ? C.warn : C.bad) : v >= good ? C.ok : v >= warn ? C.warn : C.bad);
		return (f) => {
			const d = pick(f, "game.debug");
			off.style.display = d ? "none" : "block"; [grid, cv, vram].forEach((x) => (x.style.visibility = d ? "visible" : "hidden"));
			if (!d) { val.firstChild.textContent = "—"; return; }
			if (perf) {
				const fps = n(d.fps); if (fps !== undefined) ch.push(fps);
				val.firstChild.textContent = fps === undefined ? "—" : String(Math.round(fps)); val.style.color = col(fps, 50, 30, false);
				[n(d.frame_time_ms), n(d.main_thread_ms), n(d.render_thread_ms), n(d.gpu_ms)].forEach((v, i) => (cells[i].textContent = fx(v)));
				const used = n(d.vram && d.vram.used_mb), budget = n(d.vram && d.vram.budget_mb);
				vram.querySelector(".vt").textContent = used !== undefined && budget ? `${(used / 1024).toFixed(1)} / ${(budget / 1024).toFixed(1)} GB` : "—";
				const pc = used !== undefined && budget ? Math.min(100, (100 * used) / budget) : 0, fill = vram.querySelector(".fill");
				fill.style.width = pc + "%"; fill.style.background = pc >= 95 ? C.bad : pc >= 85 ? C.warn : C.info;
			} else {
				const net = d.network || {}, sv = d.server || {};
				const ping = n(net.ping_ms); if (ping !== undefined) ch.push(ping);
				val.firstChild.textContent = ping === undefined ? "—" : String(Math.round(ping)); val.style.color = col(ping, 100, 200, true);
				const loss = n(net.packet_loss_percent); cells[0].textContent = fx(loss); cells[0].style.color = loss === undefined ? "" : col(loss, 1, 5, true);
				const kin = n(net.bits_per_second_in), kout = n(net.bits_per_second_out);
				cells[1].textContent = kin === undefined && kout === undefined ? "—" : `${Math.round((kin || 0) / 8000)} / ${Math.round((kout || 0) / 8000)}`;
				const sfps = n(sv.fps); cells[2].textContent = fx(sfps, 0); cells[2].style.color = sfps === undefined ? "" : col(sfps, 20, 10, false);
				cells[3].textContent = n(sv.hitch_count) === undefined ? "—" : String(n(sv.hitch_count));
				const mn = n(sv.min_frame_time_ms), mx = n(sv.max_frame_time_ms);
				vram.textContent = [d.shard_name ? `SHARD ${d.shard_name}` : d.shard_id ? `SHARD ${d.shard_id}` : "", mn !== undefined && mx !== undefined ? `SERVER FRAME ${mn.toFixed(0)}–${mx.toFixed(0)} MS` : ""].filter(Boolean).join("  ·  ") || " ";
			}
		};
	}

	// ---- widgets: size, build(panel) -> update(frame)
	const lampDefs = [["PLNT", "pwr"], ["ENG", "thr"], ["SHLD", "shld"], ["WPN", "wpn"], ["QDRV", "qdrv"], ["COOL", "cool"], ["RADR", "radr"], ["HIT", "hit", "HIT"], ["MISL", "misl", "MISSILE"], ["PROX", "prox", "PROXIMITY"]];
	function lampState(f, k, threat) {
		const st = ann(f, k), inV = pick(f, `${V}.class_name`) != null, on = inV && powered(f);
		if (threat) return st.includes("MINOR") || st.includes("MAJOR") ? [threat, "bad", true] : ["—", "off", false];
		if (!inV || !st) return ["—", "off", false];
		if (st.includes("MAJOR")) return ["FAULT", "bad", st.endsWith("FLASHING")];
		if (st.includes("MINOR")) return ["CAUTION", "warn", st.endsWith("FLASHING")];
		const running = (st.endsWith("NOMINAL") && (["pwr", "radr", "thr"].includes(k) || on)) || (POWER_FLAG[k] && on && pick(f, `${V}.power.${POWER_FLAG[k]}`) === true);
		return running ? ["ON", "ok", false] : ["OFF", on && k !== "qdrv" ? "warn" : "off", false];
	}
	function lamps(defs, cols) {
		return (p) => {
			const g = el(`<div class="lamps" style="grid-template-columns:repeat(${cols},1fr)"></div>`); p.appendChild(g);
			const items = defs.map(([n]) => { const e = el(`<div class="lamp"><b>${n}</b><span>—</span></div>`); g.appendChild(e); return e; });
			return (f) => defs.forEach(([, k, threat], i) => {
				const [t, c, fl] = lampState(f, k, threat), e = items[i];
				e.style.color = C[c]; e.querySelector("span").textContent = t; e.classList.toggle("on", c !== "off"); e.classList.toggle("flash", fl);
			});
		};
	}
	function lineWidget(title, color, read, fixed, note) {
		return (p) => {
			p.appendChild(el(`<div class="title">${title}</div>`));
			const val = el(`<div class="val big"><span>—</span><small></small></div>`); p.appendChild(val);
			const sub = note ? el(`<div class="cls" style="position:absolute;left:20px;top:40px;font-size:15px">&nbsp;</div>`) : null; if (sub) p.appendChild(sub);
			const cv = el(`<canvas style="height:calc(100% - 76px)"></canvas>`); p.appendChild(cv);
			const ch = chart(cv, color, fixed); frameLoop(() => { if (!cv.isConnected) return false; ch.draw(); });
			return (f) => { const r = read(f); if (sub) sub.textContent = note(f) || " "; if (!r) return; ch.push(r[0]); val.firstChild.textContent = r[1]; val.lastChild.textContent = r[2]; };
		};
	}
	const dist = (m) => (Math.abs(m) >= 10000 ? [(m / 1000).toFixed(1), "km"] : [String(Math.round(m)), "m"]);
	const VITALS = [["HEALTH", "health", 60, 30], ["OXYGEN", "oxygen", 50, 20], ["HUNGER", "hunger", 30, 10], ["THIRST", "thirst", 30, 10]];
	// Hunger and thirst only exist in the Persistent Universe (game mode "SC_Default"); Arena Commander ("EA_...") doesn't
	// send them. Returns the line to show instead of a blank, or "" when the value should be there.
	const notInMode = (f, k) => {
		if ((k !== "hunger" && k !== "thirst") || pct(pick(f, `actor.vitals.${k}`)) !== undefined) return "";
		const m = String(pick(f, "game.game_mode") || "");
		return !m || m === "SC_Default" ? "" : m.startsWith("EA_") ? "Not in Arena Commander" : "Not in this game mode";
	};
	function pills(p, defs) {
		const g = el(`<div class="pills"></div>`); p.appendChild(g);
		const m = {}; for (const [id, lbl] of defs) { m[id] = el(`<div class="pill">—<small>${lbl}</small></div>`); g.appendChild(m[id]); }
		return (id, t, c) => { m[id].firstChild.textContent = t; m[id].style.color = C[c]; };
	}
	const cmMax = { DECOY: 1, NOISE: 1 };

	// ---- shared context: what the pilot is doing right now (for &show= and the scene director)
	let lastThreat = 0;
	function context(f) {
		if (!f) return "none";
		if (!seatedIn(f)) return "foot";
		if (["hit", "misl", "prox"].some((k) => ann(f, k).includes("MINOR") || ann(f, k).includes("MAJOR"))) lastThreat = Date.now();
		if (Date.now() - lastThreat < 20000) return "combat";
		const ra = num(f, `${I}.radar_altitude`), gear = String(pick(f, `${V}.flight.state.gear`) ?? "");
		if (pick(f, `${V}.flight.state.is_landed`) !== true && ra !== undefined && ra < 150 && (gear.endsWith("_DEPLOYED") || gear.endsWith("_DEPLOYING"))) return "landing";
		return "ship";
	}
	const fmtTime = (sec) => { sec = Math.floor(sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(ss).padStart(2, "0"); };
	const LEVEL = { ok: C.ok, info: C.info, warn: C.warn, bad: C.bad };

	// Analog gauge (270 degree sweep).
	function gauge(title, unit, min, max, read, color) {
		return (p) => {
			const ang = (v) => -135 + (270 * (Math.min(max, Math.max(min, v)) - min)) / (max - min);
			const arc = (a0, a1, r) => { const pt = (a) => [150 + r * Math.sin((a * Math.PI) / 180), 160 - r * Math.cos((a * Math.PI) / 180)]; const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
			let ticks = ""; for (let i = 0; i <= 10; i++) { const a = -135 + i * 27, r0 = 118, r1 = i % 5 ? 108 : 100; const s1 = Math.sin((a * Math.PI) / 180), c1 = Math.cos((a * Math.PI) / 180); ticks += `<line x1="${150 + r0 * s1}" y1="${160 - r0 * c1}" x2="${150 + r1 * s1}" y2="${160 - r1 * c1}" style="stroke:var(--dim)" stroke-width="${i % 5 ? 2 : 4}"/>`; }
			const svg = el(`<svg viewBox="0 0 300 300" style="position:absolute;inset:0;width:100%;height:100%">
				<path d="${arc(-135, 135, 124)}" fill="none" style="stroke:var(--track)" stroke-width="10" stroke-linecap="round"/>
				<path class="val" d="" fill="none" stroke-width="10" stroke-linecap="round" style="stroke:${color};filter:drop-shadow(0 0 var(--glow-blur-px) ${color})"/>${ticks}
				<line class="needle" x1="150" y1="160" x2="150" y2="58" stroke-width="4" stroke-linecap="round" style="stroke:var(--text);transition:transform .45s ease-out;transform-origin:150px 160px"/>
				<circle cx="150" cy="160" r="9" style="fill:var(--text)"/>
				<text x="150" y="228" text-anchor="middle" style="fill:var(--text);font-family:var(--font-head)" font-weight="700" font-size="40" class="num">—</text>
				<text x="150" y="256" text-anchor="middle" style="fill:var(--dim);font-family:var(--font-head)" font-size="16" letter-spacing="3">${unit}</text>
				<text x="150" y="292" text-anchor="middle" style="fill:var(--dim);font-family:var(--font-head)" font-size="15" letter-spacing="3">${title}</text></svg>`);
			p.style.padding = "0"; p.appendChild(svg);
			return (f) => { const r = read(f); if (!r) return; const a = ang(r[0]);
				svg.querySelector(".needle").style.transform = `rotate(${a}deg)`; svg.querySelector(".val").setAttribute("d", a > -134 ? arc(-135, a, 124) : ""); svg.querySelector(".num").textContent = r[1]; };
		};
	}

	const WIDGETS = {
		lights: { w: 1300, h: 96, name: "Warning lights", build: lamps(lampDefs, 10) },
		"lights-system": { w: 920, h: 96, name: "Warning lights (systems only)", build: lamps(lampDefs.slice(0, 7), 7) },
		"lights-threat": { w: 420, h: 96, name: "Threat lights (hit, missile, proximity)", build: lamps(lampDefs.slice(7), 3) },
		speed: { w: 440, h: 300, name: "Speed chart", build: lineWidget("Speed", C.info, (f) => { const v = num(f, `${I}.speed`); return v === undefined ? null : [v, v < 10 ? v.toFixed(1) : Math.round(v), "m/s"]; }, undefined, (f) => { const t = num(f, `${I}.boost.output`); return t === undefined ? "" : `THRUST ${Math.round(t * 100)}%`; }) },
		// Thrust output (boost.output, 0-1), with a BOOSTING line while boost is engaged.
		thrust: { w: 440, h: 300, name: "Thrust output chart", build: lineWidget("Thrust", C.warn, (f) => { const v = num(f, `${I}.boost.output`); return v === undefined ? (pick(f, `${V}.class_name`) != null ? [0, "0", "%"] : null) : [v * 100, String(Math.round(v * 100)), "%"]; }, [0, 100], (f) => (pick(f, `${V}.class_name`) == null ? "" : pick(f, `${I}.boost.engaged`) ? "BOOSTING" : "THRUST OUTPUT")) },
		// Height above the ground (radar_altitude, "altitude above the terrain directly below"); sea level shown underneath.
		altitude: { w: 440, h: 300, name: "Altitude chart (above the ground)", build: lineWidget("Altitude", C.ok, (f) => { const v = num(f, `${I}.radar_altitude`); return v === undefined ? null : [v, ...dist(v)]; }, undefined,
			(f) => (num(f, `${I}.radar_altitude`) === undefined ? "" : "ABOVE GROUND")) },
		"alt-sea": { w: 440, h: 300, name: "Altitude chart (above sea level)", build: lineWidget("Sea level alt", C.info, (f) => { const v = num(f, `${I}.altitude`); return v === undefined ? null : [v, ...dist(v)]; }, undefined,
			(f) => (num(f, `${I}.altitude`) === undefined ? "NEAR A PLANET ONLY" : "ABOVE SEA LEVEL")) },
		gload: { w: 440, h: 300, name: "G-load chart", build: lineWidget("G-load", C.warn, (f) => { const v = num(f, `${I}.g_meter.current`); return v === undefined ? null : [v, v.toFixed(1), "g"]; }, [-3, 9]) },
		vitals: {
			w: 520, h: 180, name: "Pilot vitals",
			build: (p) => {
				p.appendChild(el(`<div class="title">Pilot</div>`));
				const g = el(`<div class="rings"></div>`); p.appendChild(g);
				const rings = VITALS.map(([n]) => { const r = el(`<div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" style="stroke:var(--track)" stroke-width="10"/><circle class="arc" cx="60" cy="60" r="50" fill="none" stroke-width="10" stroke-linecap="round" transform="rotate(-90 60 60)" stroke-dasharray="314" stroke-dashoffset="314" style="transition:stroke-dashoffset .5s"/><text x="60" y="70" text-anchor="middle" style="fill:var(--text);font-family:var(--font-head)" font-weight="700" font-size="26">—</text></svg><div class="lbl">${n}</div></div>`); g.appendChild(r); return r; });
				return (f) => VITALS.forEach(([, k, w, c], i) => {
					const v = pct(pick(f, `actor.vitals.${k}`)); if (v === undefined) return;
					const col = v <= c ? C.bad : v <= w ? C.warn : C.ok, a = rings[i].querySelector(".arc");
					a.style.strokeDashoffset = 314 * (1 - v / 100); a.style.stroke = col; rings[i].querySelector("text").textContent = v; rings[i].classList.toggle("flash", v <= c);
				});
			},
		},
		// ---- on-foot panels (0.28): one big number per item with a plain-language line under it
		suit: {
			w: 560, h: 600, name: "Suit vitals (health, heart rate, body temperature)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Vitals</div>`));
				const R = 104, arc = (a0, a1) => { const pt = (a) => [130 + R * Math.sin((a * Math.PI) / 180), 140 - R * Math.cos((a * Math.PI) / 180)]; const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M${x0} ${y0} A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
				const svg = el(`<svg viewBox="0 0 260 230" style="position:absolute;left:105px;top:48px;width:350px;height:310px">
					<path d="${arc(-135, 135)}" fill="none" style="stroke:var(--track)" stroke-width="16"/>
					<path class="hp" d="" fill="none" stroke-width="16" style="transition:stroke .4s"/>
					<text class="num" x="130" y="156" text-anchor="middle" style="fill:var(--text);font-family:var(--font-head)" font-weight="700" font-size="64">—</text>
					<text x="130" y="190" text-anchor="middle" style="fill:var(--dim);font-family:var(--font-head)" font-size="15" letter-spacing="3">HEALTH</text></svg>`);
				const word = el(`<div class="mk-sub" style="position:absolute;left:20px;right:20px;text-align:center;top:334px;font-size:22px">&nbsp;</div>`);
				const col = el(`<div style="position:absolute;left:24px;right:24px;top:400px;display:grid;grid-template-columns:1fr 1fr;gap:30px;border-top:1px solid var(--line);padding-top:16px"></div>`);
				const item = (lbl, unit) => { const d = el(`<div><div class="mk-row"><span class="lbl">${lbl}</span><span class="mk-sub">&nbsp;</span></div><div class="mk-num" style="font-size:54px;margin-top:4px">—<small style="font-size:18px;color:var(--dim);margin-left:6px;font-weight:500">${unit}</small></div></div>`); col.appendChild(d); return d; };
				const hr = item("HEART RATE", "BPM"), cv = el(`<canvas style="position:relative;left:0;right:0;bottom:auto;width:100%;height:54px;margin-top:-8px"></canvas>`); hr.appendChild(cv);
				const bt = item("BODY TEMP", "°C");
				p.append(svg, word, col);
				const ch = chart(cv, C.bad); frameLoop(() => { if (!cv.isConnected) return false; ch.draw(); });
				const set = (d, v, txt, c) => { d.querySelector(".mk-num").firstChild.textContent = v; d.querySelector(".mk-num").style.color = c; d.querySelector(".mk-sub").textContent = txt; };
				return (f) => {
					const h = pct(pick(f, "actor.vitals.health"));
					if (h !== undefined) {
						const c = h <= 30 ? C.bad : h <= 60 ? C.warn : C.ok, a = -135 + 2.7 * Math.max(0, Math.min(100, h)), pth = svg.querySelector(".hp");
						pth.setAttribute("d", h > 0 ? arc(-135, a) : ""); pth.style.stroke = c;
						svg.querySelector(".num").textContent = h; word.textContent = h <= 30 ? "Critical: heal now" : h <= 60 ? "Injured" : "Healthy"; word.style.color = c;
						svg.classList.toggle("flash", h <= 30);
					}
					const b = num(f, "actor.vitals.heart_rate");
					if (b !== undefined) { ch.push(b); set(hr, Math.round(b), b >= 150 ? "Racing" : b >= 100 ? "Elevated" : "Resting", b >= 150 ? C.bad : b >= 100 ? C.warn : C.text); }
					const t = num(f, "actor.vitals.body_temperature.current");
					if (t !== undefined) set(bt, t.toFixed(1), t < 35 ? "Freezing" : t < 36 ? "Cold" : t > 39 ? "Overheating" : t > 38 ? "Hot" : "Normal", t < 35 || t > 39 ? C.bad : t < 36 || t > 38 ? C.warn : C.ok);
				};
			},
		},
		sustain: {
			w: 560, h: 600, name: "Sustenance (oxygen, hunger, thirst)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Sustenance</div>`));
				const defs = [["OXYGEN", "oxygen", 50, 20, ["Good", "Watch your air", "Refill now"]], ["HUNGER", "hunger", 30, 10, ["Fed", "Eat soon", "Starving"]], ["THIRST", "thirst", 30, 10, ["Hydrated", "Drink soon", "Dehydrated"]]];
				const rows = defs.map(([l]) => { const r = el(`<div style="margin-top:38px"><div class="mk-row"><span class="lbl" style="font-size:19px">${l}</span><span class="mk-num" style="font-size:56px">—<small style="font-size:18px;color:var(--dim);margin-left:4px">%</small></span></div><div class="track" style="height:24px;margin-top:8px"><div class="fill" style="width:0%"></div></div><div class="mk-sub" style="margin-top:7px;font-size:17px">&nbsp;</div></div>`); p.appendChild(r); return r; });
				return (f) => defs.forEach(([, k, w, c, words], i) => {
					const na = notInMode(f, k);
					if (na) { const r = rows[i]; r.querySelector(".mk-num").firstChild.textContent = "—"; r.querySelector(".mk-num").style.color = C.off; r.querySelector(".fill").style.width = "0%"; const sub = r.querySelector(".mk-sub"); sub.textContent = na; sub.style.color = ""; r.classList.remove("flash"); return; }
					const v = pct(pick(f, `actor.vitals.${k}`)); if (v === undefined) return;
					const col = v <= c ? C.bad : v <= w ? C.warn : C.ok, r = rows[i];
					r.querySelector(".mk-num").firstChild.textContent = v; r.querySelector(".mk-num").style.color = col;
					const fl = r.querySelector(".fill"); fl.style.width = v + "%"; fl.style.background = col;
					const sub = r.querySelector(".mk-sub"); sub.textContent = v <= c ? words[2] : v <= w ? words[1] : words[0]; sub.style.color = v <= w ? col : "";
					r.classList.toggle("flash", v <= c);
				});
			},
		},
		"vitals-num": {
			w: 560, h: 200, name: "Vitals, numbers only (health, hunger, thirst)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Vitals</div>`));
				const defs = [["HEALTH", "health", 60, 30, ["Healthy", "Injured", "Critical"]], ["HUNGER", "hunger", 30, 10, ["Fed", "Eat soon", "Starving"]], ["THIRST", "thirst", 30, 10, ["Hydrated", "Drink soon", "Dehydrated"]]];
				const g = el(`<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:14px"></div>`); p.appendChild(g);
				const cells = defs.map(([l]) => { const d = el(`<div><div style="font-family:var(--font-head);font-size:16px;letter-spacing:var(--head-ls,1px);color:var(--dim)">${l}</div><div class="mk-num" style="font-family:var(--font-head);font-size:64px;line-height:1.05;margin-top:6px"><span>—</span><small style="font-size:20px;color:var(--dim);margin-left:4px">%</small></div><div class="mk-sub" style="margin-top:6px;font-size:16px;color:var(--dim)">&nbsp;</div></div>`); g.appendChild(d); return d; });
				return (f) => defs.forEach(([, k, w, c, words], i) => {
					const d = cells[i], n = d.querySelector(".mk-num"), num = n.querySelector("span"), sub = d.querySelector(".mk-sub"), na = notInMode(f, k);
					if (na) { num.textContent = "—"; n.style.color = C.off; sub.textContent = na; sub.style.color = ""; return; }
					const v = pct(pick(f, `actor.vitals.${k}`)); if (v === undefined) return;
					const col = v <= c ? C.bad : v <= w ? C.warn : C.ok;
					num.textContent = v; n.style.color = col; sub.textContent = v <= c ? words[2] : v <= w ? words[1] : words[0]; sub.style.color = v <= w ? col : "";
				});
			},
		},
		"vitals-bar": {
			w: 1300, h: 110, name: "Vitals strip (health, oxygen, hunger, thirst, heart rate)",
			build: (p) => {
				const g = el(`<div style="display:grid;grid-template-columns:repeat(4,1fr) 0.8fr;gap:26px;height:100%;align-items:center"></div>`); p.appendChild(g);
				const cells = VITALS.map(([n]) => { const d = el(`<div><div class="mk-row"><span class="lbl">${n}</span><span class="mk-num" style="font-size:30px">—</span></div><div class="track" style="height:12px;margin-top:6px"><div class="fill" style="width:0%"></div></div></div>`); g.appendChild(d); return d; });
				const hr = el(`<div style="text-align:right"><div class="lbl" style="font-family:var(--font-head);font-size:16px;letter-spacing:var(--head-ls);color:var(--dim)">HEART</div><div class="mk-num" style="font-size:40px">—<small style="font-size:15px;color:var(--dim);margin-left:4px">BPM</small></div></div>`); g.appendChild(hr);
				return (f) => {
					VITALS.forEach(([, k, w, c], i) => {
						if (notInMode(f, k)) { const d = cells[i]; d.querySelector(".mk-num").textContent = "N/A"; d.querySelector(".mk-num").style.color = C.off; d.querySelector(".fill").style.width = "0%"; d.classList.remove("flash"); return; }
						const v = pct(pick(f, `actor.vitals.${k}`)); if (v === undefined) return;
						const col = v <= c ? C.bad : v <= w ? C.warn : C.ok, d = cells[i];
						d.querySelector(".mk-num").textContent = v; d.querySelector(".mk-num").style.color = col;
						const fl = d.querySelector(".fill"); fl.style.width = v + "%"; fl.style.background = col; d.classList.toggle("flash", v <= c);
					});
					const b = num(f, "actor.vitals.heart_rate"); if (b !== undefined) { hr.querySelector(".mk-num").firstChild.textContent = Math.round(b); hr.querySelector(".mk-num").style.color = b >= 150 ? C.bad : b >= 100 ? C.warn : C.text; }
				};
			},
		},
		heart: { w: 440, h: 200, name: "Heart rate", build: lineWidget("Heart rate", C.bad, (f) => { const v = num(f, "actor.vitals.heart_rate"); return v === undefined ? null : [v, Math.round(v), "bpm"]; }) },
		ship: {
			w: 560, h: 250, name: "Ship and status",
			build: (p) => {
				const name = el(`<div class="name">—</div>`), cls = el(`<div class="cls">NO VEHICLE</div>`);
				p.appendChild(el(`<div class="title">Vehicle</div>`)); p.appendChild(name); p.appendChild(cls);
				const set = pills(p, [["power", "POWER"], ["ready", "FLIGHT"], ["gear", "GEAR"], ["ifcs_coupled", "COUPLED"], ["ifcs_g_safe", "G-SAFE"], ["ifcs_esp", "ESP"]]);
				return (f) => {
					const c = String(pick(f, `${V}.class_name`) ?? ""), inV = c !== "", code = c.split("_")[0].toUpperCase(), on = inV && powered(f);
					const gv = !inV && seatedIn(f) ? groundVehicle(f) : null;
					name.textContent = inV ? (c.split("_").slice(MAKERS[code] ? 1 : 0).join(" ") || c).toUpperCase() : gv ? gv.name : "ON FOOT";
					const vt = vehicleType(f);
					cls.textContent = inV ? `${makerOf(f, code)}${vt && vt !== "spaceship" ? " · " + vt.toUpperCase() : ""} · ${c}` : gv ? gv.cls : "NO VEHICLE";
					set("power", !inV ? "—" : on ? "ON" : "OFF", !inV ? "off" : on ? "ok" : "off");
					const ready = on && lit(f, "thr") && pick(f, `${V}.power.engines`) === true;
					set("ready", !inV ? "—" : ready ? "READY" : on ? "NOT RDY" : "COLD", !inV ? "off" : ready ? "ok" : on ? "warn" : "off");
					const gr = String(pick(f, `${V}.flight.state.gear`) ?? "");
					set("gear", gr.endsWith("_DEPLOYED") ? "DOWN" : gr.endsWith("_RETRACTED") ? "UP" : gr.endsWith("_DEPLOYING") ? "LOWERING" : gr.endsWith("_RETRACTING") ? "RAISING" : "—",
						gr.endsWith("_DEPLOYED") ? "ok" : gr.endsWith("ING") ? "warn" : gr ? "info" : "off");
					for (const k of ["ifcs_coupled", "ifcs_g_safe", "ifcs_esp"]) {
						const a = pick(f, `${V}.flight.settings.${k}`);
						if (!inV || !a) set(k, "—", "off"); else if (!a.enabled) set(k, "OFF", on ? "warn" : "off"); else set(k, a.active ? "ON" : "STBY", a.active ? "ok" : "info");
					}
				};
			},
		},
		combat: {
			w: 1100, h: 110, name: "Boost, guns and countermeasures",
			build: (p) => {
				const g = el(`<div class="bars"></div>`); p.appendChild(g);
				const bars = {}; for (const [id, t] of [["boost", "Boost"], ["guns", "Guns ready"], ["DECOY", "Decoys"], ["NOISE", "Noise"]]) {
					bars[id] = el(`<div class="bar"><div class="row"><span class="title">${t}</span><b>—</b></div><div class="track"><div class="fill"></div></div></div>`); g.appendChild(bars[id]);
				}
				const set = (id, pc, label, c) => { bars[id].querySelector("b").textContent = label; const fl = bars[id].querySelector(".fill"); fl.style.width = pc + "%"; fl.style.backgroundColor = C[c]; };
				return (f) => {
					const inV = pick(f, `${V}.class_name`) != null, b = pick(f, `${I}.boost`);
					if (b) { const v = Math.round(100 * (b.reserves ?? 0)); set("boost", v, v + "%", b.critical ? "bad" : v <= 25 ? "warn" : b.engaged ? "info" : "ok"); } else set("boost", 0, "—", "off");
					const guns = pick(f, "weapons.weapons");
					if (Array.isArray(guns) && guns.length) { const r = guns.filter((w) => w.ready_to_fire).length; set("guns", (100 * r) / guns.length, `${r}/${guns.length}`, r === guns.length ? "ok" : r ? "warn" : "off"); } else set("guns", 0, "—", "off");
					const cms = pick(f, "weapons.countermeasures");
					for (const [type, warn] of [["DECOY", 10], ["NOISE", 1]]) {
						const n = Array.isArray(cms) && inV ? (cms.find((c) => String(c.type).endsWith(type))?.amount ?? 0) : undefined;
						if (n === undefined) { set(type, 0, "—", "off"); continue; }
						cmMax[type] = Math.max(cmMax[type], n); set(type, (100 * n) / cmMax[type], n, n <= 0 ? "bad" : n <= warn ? "warn" : "ok");
					}
				};
			},
		},
		alerts: {
			w: 760, h: 170, name: "Event alerts (missile, hit, landed, gear, ...)", nopanel: true,
			build: (p) => {
				const allow = (q.get("events") || "").split(",").filter(Boolean);
				const box = el(`<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"></div>`); p.appendChild(box);
				const queue = []; let busy = false;
				const next = () => {
					const e = queue.shift(); if (!e) { busy = false; return; } busy = true;
					const col = LEVEL[e.level] || C.info;
					const size = Math.min(72, Math.floor(700 / (Math.max(6, e.text.length) * 0.82)));
					const card = el(`<div class="toast" style="color:${col}"><b style="font-size:${size}px">${e.text}</b>${e.detail ? `<span>${e.detail}</span>` : ""}</div>`);
					box.replaceChildren(card); requestAnimationFrame(() => card.classList.add("in"));
					setTimeout(() => { card.classList.remove("in"); setTimeout(next, 350); }, e.level === "bad" ? 3200 : 2400);
				};
				return { event: (e) => { if (allow.length && !allow.includes(e.type)) return; if (queue.length > 4) queue.shift(); queue.push(e); if (!busy) next(); } };
			},
		},
		landing: {
			w: 520, h: 200, name: "Landing rating",
			build: (p) => {
				p.appendChild(el(`<div class="title">Last landing</div>`));
				const big = el(`<div class="big" style="font-size:54px;margin-top:6px">—</div>`), sub = el(`<div style="font-size:22px;color:var(--dim);letter-spacing:2px">NO LANDING YET</div>`);
				const best = el(`<div style="position:absolute;right:20px;top:16px;text-align:right;font-size:18px;color:var(--dim);letter-spacing:2px">BEST<br><b class="big" style="font-size:26px;color:var(--text)">—</b></div>`);
				const track = el(`<div class="track" style="margin-top:14px"><div class="fill" style="width:0"></div></div>`);
				p.append(big, sub, track, best);
				let shown = 0;
				return { stats: (st) => {
					const l = st.lastLanding, b = st.bestLanding;
					best.querySelector("b").textContent = b ? `${b.rating} ${b.vs.toFixed(1)}` : "—";
					if (!l) { big.textContent = "—"; sub.textContent = "NO LANDING YET"; track.firstChild.style.width = "0"; return; }
					const col = l.score >= 65 ? C.ok : l.score >= 40 ? C.warn : C.bad;
					big.textContent = l.rating; big.style.color = col; big.style.fontSize = Math.min(48, Math.floor(300 / (Math.max(6, l.rating.length) * 0.95))) + "px"; big.style.whiteSpace = "nowrap"; sub.textContent = l.score === 0 ? `CRASHES THIS SESSION: ${st.crashes}` : `TOUCHDOWN ${l.vs.toFixed(1)} m/s · ${st.landings} LANDING${st.landings === 1 ? "" : "S"}`;
					track.firstChild.style.width = l.score + "%"; track.firstChild.style.backgroundColor = col;
					if (l.at !== shown) { shown = l.at; big.classList.remove("pop"); void big.offsetWidth; big.classList.add("pop"); }
				} };
			},
		},
		stats: {
			w: 560, h: 410, name: "Session stats",
			build: (p) => {
				const showUec = q.get("uec") === "1";
				p.appendChild(el(`<div class="title">Session</div>`));
				const g = el(`<div class="stats"></div>`); p.appendChild(g);
				const rows = [["time", "FLIGHT TIME"], ["top", "TOP SPEED"], ["peak", "PEAK G"], ["land", "LANDINGS"], ["hits", "HITS TAKEN"], ["locks", "MISSILE LOCKS"], ["cm", "DECOYS / NOISE"], ["crash", "CRASHES / EJECTS"], ["best", "BEST LANDING"], showUec ? ["uec", "aUEC EARNED"] : ["takeoffs", "TAKEOFFS"]];
				const cells = {}; for (const [k, l] of rows) { cells[k] = el(`<div><b>—</b><span>${l}</span></div>`); g.appendChild(cells[k]); }
				const set = (k, v) => cells[k] && (cells[k].querySelector("b").textContent = v);
				return { stats: (st) => {
					set("time", fmtTime(st.flightSeconds)); set("top", Math.round(st.topSpeed) + " m/s"); set("peak", st.peakG.toFixed(1) + " g");
					set("land", String(st.landings)); set("hits", String(st.hits)); set("locks", String(st.missileLocks)); set("cm", `${st.decoysUsed} / ${st.noiseUsed}`);
					set("best", st.bestLanding ? st.bestLanding.rating : "—"); set("crash", `${st.crashes ?? 0} / ${st.ejections ?? 0}`); set("takeoffs", String(st.takeoffs ?? 0));
					if (showUec && st.uecStart !== undefined) { const d = st.uecNow - st.uecStart; set("uec", (d >= 0 ? "+" : "") + d.toLocaleString("en-US")); }
				} };
			},
		},
		heading: {
			w: 900, h: 90, name: "Heading tape (compass)",
			build: (p) => {
				const cv = el(`<canvas style="top:10px;bottom:10px;height:calc(100% - 20px)"></canvas>`); p.style.padding = "0"; p.appendChild(cv);
				let hdg;
				frameLoop(() => {
					if (!cv.isConnected) return false;
					const w = (cv.width = cv.clientWidth), h = (cv.height = cv.clientHeight), x = cv.getContext("2d");
					if (hdg !== undefined) {
						const pxPerDeg = w / 120, names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
						const TX = css(C.text), DM = css(C.dim), IN = css(C.info), WR = css(C.warn);
						x.fillStyle = TX; x.strokeStyle = DM; x.textAlign = "center";
						for (let d = Math.floor(hdg - 62); d <= hdg + 62; d++) {
							const dd = ((d % 360) + 360) % 360, X = w / 2 + (d - hdg) * pxPerDeg;
							if (dd % 5) continue;
							x.lineWidth = dd % 15 ? 1.5 : 3; x.beginPath(); x.moveTo(X, h - 4); x.lineTo(X, h - (dd % 15 ? 14 : 24)); x.stroke();
							if (dd % 15 === 0 && Math.abs(X - w / 2) > 52) { x.font = names[dd] !== undefined ? font(700, 24) : font(500, 16); x.fillStyle = names[dd] !== undefined ? IN : TX; x.fillText(names[dd] ?? String(dd).padStart(3, "0"), X, 30); }
						}
						x.fillStyle = WR; x.beginPath(); x.moveTo(w / 2 - 9, 40); x.lineTo(w / 2 + 9, 40); x.lineTo(w / 2, 52); x.fill();
						x.fillStyle = css("var(--chip-solid)"); x.fillRect(w / 2 - 46, 10, 92, 30); x.strokeStyle = WR; x.lineWidth = 2; x.strokeRect(w / 2 - 46, 10, 92, 30);
						x.font = font(700, 20); x.fillStyle = WR; x.fillText(String(Math.round(hdg) % 360).padStart(3, "0") + "°", w / 2, 33);
					}
				});
				return (f) => { const v = num(f, `${I}.heading`); if (v !== undefined) hdg = v; };
			},
		},
		"gauge-speed": { w: 300, h: 300, name: "Speed gauge", build: gauge("SPEED", "M/S", 0, Number(q.get("max")) || 1300, (f) => { const v = num(f, `${I}.speed`); return v === undefined ? null : [v, Math.round(v)]; }, C.info) },
		"gauge-g": { w: 300, h: 300, name: "G-load gauge", build: gauge("G-LOAD", "G", -5, 12, (f) => { const v = num(f, `${I}.g_meter.current`); return v === undefined ? null : [v, v.toFixed(1)]; }, C.warn) },
		quantum: {
			w: 560, h: 220, name: "Quantum travel (destination, ETA, progress)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Quantum</div>`));
				const st = el(`<div class="big" style="font-size:40px;margin-top:6px">—</div>`), dest = el(`<div class="cls" style="font-size:22px;margin-top:4px">&nbsp;</div>`);
				const tr = el(`<div class="track" style="height:16px;margin-top:16px"><div class="fill" style="width:0%"></div></div>`), info = el(`<div class="cls" style="margin-top:10px">&nbsp;</div>`);
				[st, dest, tr, info].forEach((x) => p.appendChild(x));
				const fill = tr.firstChild, mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
				return (f) => {
					const qt = pick(f, `${V}.quantum_travel`);
					if (!qt) { st.textContent = "—"; st.style.color = C.off; dest.innerHTML = "&nbsp;"; fill.style.width = "0%"; info.innerHTML = "&nbsp;"; return; }
					const s = String(qt.state || "").replace("QUANTUM_TRAVEL_STATE_", "");
					const eta = typeof qt.eta_seconds === "number" ? qt.eta_seconds : undefined, km = typeof qt.remaining_distance_m === "number" ? qt.remaining_distance_m / 1000 : undefined;
					const ratio = s === "ALIGNING" ? qt.calibration_ratio : s === "IDLE" ? qt.spool_ratio : s === "TRAVELING" ? 1 : 0;
					const label = { TRAVELING: eta !== undefined ? `ETA ${mmss(eta)}` : "TRAVELING", ALIGNING: "ALIGNING", IDLE: (qt.spool_ratio || 0) > 0 && qt.spool_ratio < 1 ? "SPOOLING" : "READY", COOLDOWN: "COOLDOWN", OFF: "OFF" }[s] || "—";
					st.textContent = label; st.style.color = s === "TRAVELING" ? C.info : s === "IDLE" && label === "READY" ? C.ok : s === "OFF" || !s ? C.off : C.warn;
					dest.textContent = (qt.destination && qt.destination.display_name) || " ";
					fill.style.width = `${Math.round(100 * Math.max(0, Math.min(1, ratio || 0)))}%`; fill.style.background = st.style.color;
					info.textContent = km !== undefined ? `${km >= 1000 ? (km / 1000).toFixed(1) + " Mm" : Math.round(km).toLocaleString() + " km"} remaining` : " ";
				};
			},
		},
		location: {
			w: 560, h: 200, name: "Location (place, jurisdiction, armistice)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Location</div>`));
				const name = el(`<div class="name" style="font-size:36px">—</div>`), path = el(`<div class="cls">&nbsp;</div>`);
				const pills = el(`<div class="pills" style="grid-template-columns:2fr 1fr;margin-top:14px"></div>`);
				const jur = el(`<div class="pill"><small>JURISDICTION</small><span>—</span></div>`), arm = el(`<div class="pill"><small>ARMISTICE</small><span>—</span></div>`);
				pills.append(jur, arm); [name, path, pills].forEach((x) => p.appendChild(x));
				return (f) => {
					const loc = pick(f, "actor.state.location"), h = (loc && loc.hierarchy) || [];
					name.textContent = h.length ? String(h[h.length - 1].display_name || "—").toUpperCase() : "—";
					path.textContent = h.length > 1 ? h.slice(0, -1).map((x) => x.display_name).join(" › ") : " ";
					jur.querySelector("span").textContent = (loc && loc.jurisdiction && loc.jurisdiction.display_name) || "—"; jur.style.color = C.info;
					const a = loc ? loc.armistice_zone === true : undefined;
					arm.querySelector("span").textContent = a === undefined ? "—" : a ? "YES" : "NO"; arm.style.color = a ? C.ok : C.off;
				};
			},
		},
		contract: {
			w: 560, h: 220, name: "Tracked contract (objective, progress)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Contract</div>`));
				const title = el(`<div class="big" style="font-size:26px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">No contract tracked</div>`);
				const giver = el(`<div class="cls">&nbsp;</div>`), obj = el(`<div style="font-size:20px;margin-top:10px;min-height:48px">&nbsp;</div>`);
				const tr = el(`<div class="track"><div class="fill" style="width:0%;background:${C.info}"></div></div>`), cnt = el(`<div class="cls" style="margin-top:6px">&nbsp;</div>`);
				[title, giver, obj, tr, cnt].forEach((x) => p.appendChild(x));
				let rev = -1, det;
				return (f) => {
					const tc = pick(f, "actor.state.tracked_contract");
					if (!tc) { rev = -1; det = undefined; title.textContent = "No contract tracked"; title.style.color = C.off; giver.innerHTML = obj.innerHTML = cnt.innerHTML = "&nbsp;"; tr.firstChild.style.width = "0%"; return; }
					// Details come once per revision: keep the last ones until the revision changes.
					if (tc.details) { det = tc.details; rev = tc.revision; }
					if (!det) return;
					title.textContent = det.title || "Contract"; title.style.color = C.text;
					giver.textContent = [det.giver_name, det.contract_id ? `ID ${String(det.contract_id).slice(0, 8)}` : ""].filter(Boolean).join("  ·  ") || " ";
					obj.textContent = (det.current_objective && det.current_objective.text) || " ";
					const done = Number(det.objectives_completed || 0), tot = Number(det.objectives_total || 0);
					tr.firstChild.style.width = tot ? `${Math.round((100 * done) / tot)}%` : "0%";
					const ends = Number(det.ends_at_unix_ms || 0), left = ends ? Math.max(0, ends - Date.now()) / 1000 : 0;
					cnt.textContent = `${tot ? `${done} / ${tot} objectives` : ""}${ends ? `  ·  ${Math.floor(left / 3600)}h ${Math.floor((left % 3600) / 60)}m left` : ""}` || " ";
				};
			},
		},
		player: {
			w: 560, h: 160, name: "Player (CrimeStat, operator mode)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Player</div>`));
				const pills = el(`<div class="pills" style="margin-top:12px"></div>`);
				const mk = (l) => el(`<div class="pill"><small>${l}</small><span>—</span></div>`);
				const cs = mk("CRIMESTAT"), om = mk("MODE"), mm = mk("MASTER MODE");
				pills.append(cs, om, mm); p.appendChild(pills);
				return (f) => {
					const st = pick(f, "actor.state");
					const c = st ? Number(st.crime_stat || 0) : undefined;
					cs.querySelector("span").textContent = c === undefined ? "—" : c ? String(c) : "CLEAR"; cs.style.color = c === undefined ? C.off : c >= 3 ? C.bad : c > 0 ? C.warn : C.ok;
					const m = String((st && st.operator_mode) || "").replace("ACTOR_OPERATOR_MODE_", "").replace("QUANTUM_NAVIGATION", "QUANTUM");
					om.querySelector("span").textContent = m && m !== "UNSPECIFIED" && m !== "INACTIVE" ? m : "—"; om.style.color = m === "COMBAT" || m === "MISSILE" ? C.warn : C.info;
					const mmv = String(pick(f, `${V}.master_mode.mode`) || "").replace("VEHICLE_MASTER_MODE_", "").replace("NAVIGATION", "NAV");
					mm.querySelector("span").textContent = mmv && mmv !== "UNSPECIFIED" ? mmv : "—"; mm.style.color = mmv === "STEALTH" ? C.warn : C.info;
				};
			},
		},
		fuel: {
			w: 440, h: 220, name: "Fuel (hydrogen, quantum, boost)",
			build: barsWidget("Fuel", [["HYDROGEN", level(`${I}.hydrogen_fuel`)], ["QUANTUM", (f) => (pick(f, `${I}`) && typeof pick(f, `${I}.quantum_fuel`) !== "number" ? [0, "NONE", C.off] : level(`${I}.quantum_fuel`)(f))], ["BOOST", level(`${I}.boost.reserves`)]]),
		},
		"fuel-h2": { w: 440, h: 300, name: "Hydrogen fuel chart", build: lineWidget("Hydrogen fuel", C.info, (f) => { const v = num(f, `${I}.hydrogen_fuel`); return v === undefined ? null : [v * 100, String(Math.round(v * 100)), "%"]; }, [0, 100]) },
		"fuel-qt": { w: 440, h: 300, name: "Quantum fuel chart", build: lineWidget("Quantum fuel", C.info, (f) => { const v = num(f, `${I}.quantum_fuel`); return v === undefined ? null : [v * 100, String(Math.round(v * 100)), "%"]; }, [0, 100]) },
		vsi: { w: 440, h: 300, name: "Vertical speed chart", build: lineWidget("Vertical speed", C.info, (f) => { const v = num(f, `${I}.vertical_speed_indicator`); return v === undefined ? null : [v, `${v >= 0 ? "+" : ""}${Math.abs(v) < 100 ? v.toFixed(1) : Math.round(v)}`, "m/s"]; }) },
		atmo: { w: 440, h: 300, name: "Atmospheric density chart", build: lineWidget("Atmosphere", C.info, (f) => { const v = num(f, `${I}.atmospheric_density`); return v === undefined ? null : [v, v.toFixed(3), "kg/m³"]; }) },
		ifcs: {
			w: 760, h: 300, name: "Flight assists and HUD settings (all IFCS)",
			build: pillPanel("Flight assists", 6, [
				["COUPLED", avail(`${V}.flight.settings.ifcs_coupled`)], ["ESP", avail(`${V}.flight.settings.ifcs_esp`)], ["G-SAFE", avail(`${V}.flight.settings.ifcs_g_safe`)],
				["LIMITER", avail(`${V}.flight.settings.ifcs_speed_limiter`)], ["CRUISE", avail(`${V}.flight.settings.ifcs_cruise_mode`)], ["GRAV CMP", avail(`${V}.flight.settings.ifcs_gravity_compensation`)],
				["PROX", avail(`${V}.flight.settings.ifcs_proximity_assist`)], ["LAND PROX", avail(`${V}.flight.settings.ifcs_proximity_assist_landing`)], ["STABILITY", avail(`${V}.flight.settings.ifcs_stability`)],
				["IFCS CORE", avail(`${V}.flight.settings.ifcs_core`)], ["WIND CMP", avail(`${V}.flight.settings.ifcs_wind_compensation`)], ["CMD BHV", avail(`${V}.flight.settings.ifcs_command_behaviour`)],
				["ADV HUD", onoff(`${V}.flight.settings.advanced_hud_enabled_scm`, `${V}.flight.settings`)], ["NAV HUD", onoff(`${V}.flight.settings.advanced_hud_enabled_nav`, `${V}.flight.settings`)], ["LABELS", onoff(`${V}.flight.settings.advanced_hud_labels`, `${V}.flight.settings`)],
				["COURSE", onoff(`${V}.flight.settings.course_prediction`, `${V}.flight.settings`)], ["BRK BOOST", onoff(`${V}.flight.settings.ifcs_spacebreak_enables_boost`, `${V}.flight.settings`)], ["GSAFE BST", onoff(`${V}.flight.settings.ifcs_g_safe_disabled_by_boost`, `${V}.flight.settings`, "OFF IN BST", "STAYS ON")],
			], 17),
		},
		systems: {
			w: 760, h: 260, name: "Ship systems (power, doors, master mode)",
			build: pillPanel("Ship systems", 5, [
				["PLANTS", onoff(`${V}.power.powerplants`, `${V}.power`)], ["ENGINES", onoff(`${V}.power.engines`, `${V}.power`)], ["WEAPONS", onoff(`${V}.power.weapons`, `${V}.power`)],
				["COOLERS", onoff(`${V}.power.coolers`, `${V}.power`)], ["SENSORS", onoff(`${V}.power.sensors`, `${V}.power`)], ["SHIELD GEN", onoff(`${V}.power.shield_generators`, `${V}.power`)],
				["EMITTERS", onoff(`${V}.power.shield_emitters`, `${V}.power`)], ["LIFE SUP", onoff(`${V}.power.life_support`, `${V}.power`)], ["GRAV GEN", onoff(`${V}.power.gravity_generators`, `${V}.power`)],
				["LIGHTS", onoff(`${V}.lights_enabled`, `${V}.class_name`)],
				["DOORS", (f) => { const s = String(pick(f, `${V}.doors.open_state`) ?? ""); return pick(f, `${V}.doors`) == null ? undefined : s.endsWith("OPENED") ? ["OPEN", C.warn] : s.endsWith("CLOSED") ? ["CLOSED", C.ok] : undefined; }],
				["LOCKS", (f) => { const s = String(pick(f, `${V}.doors.lock_state`) ?? ""); return pick(f, `${V}.doors`) == null ? undefined : s.endsWith("UNLOCKED") ? ["UNLOCKED", C.warn] : s.endsWith("LOCKED") ? ["LOCKED", C.ok] : undefined; }],
				["MASTER", (f) => { const mm = pick(f, `${V}.master_mode`); const m = String((mm && mm.mode) || "").replace("VEHICLE_MASTER_MODE_", "").replace("NAVIGATION", "NAV"); return !m || m === "UNSPECIFIED" ? undefined : mm.spooled === false ? [`${m} …`, C.warn] : [m, C.info]; }],
				["TRANSFORM", enumTxt(`${V}.flight.state.transformation`, "VEHICLE_COMPONENT_DEPLOYMENT_STATE_")],
				["HULL", (f) => pctTxt(pick(f, `${V}.health`), 50, 25)],
			]),
		},
		weapons: {
			w: 620, h: 320, name: "Weapons (preset, each weapon, settings)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Weapons</div>`));
				const pre = el(`<div class="big" style="font-size:24px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">—</div>`), list = el(`<div style="margin-top:8px;font-size:16px;line-height:1.45"></div>`);
				const set = el(`<div class="cls" style="position:absolute;left:20px;right:20px;bottom:12px;font-size:14px;letter-spacing:1px">&nbsp;</div>`);
				p.append(pre, list, set);
				return (f) => {
					const w = pick(f, "weapons");
					if (!w) { pre.textContent = "—"; pre.style.color = C.off; list.innerHTML = ""; set.innerHTML = "&nbsp;"; return; }
					pre.textContent = w.preset_name || (w.preset_index != null ? `Preset ${Number(w.preset_index) + 1}` : "Weapons"); pre.style.color = C.text;
					const ws = Array.isArray(w.weapons) ? w.weapons.slice(0, 8) : [];
					list.innerHTML = ws.map((x) => { const c = !x.is_powered ? C.off : x.ready_to_fire ? C.ok : C.warn; const st = !x.is_powered ? "NO PWR" : x.ready_to_fire ? "READY" : "NOT READY";
						return `<div style="display:flex;justify-content:space-between;gap:10px;opacity:${x.contained_in_preset === false ? 0.45 : 1}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${String(x.name || "Weapon").replace(/[<>&]/g, "")}</span><b style="color:${c}">${st}</b></div>`; }).join("");
					const s = w.settings || {}, on = [["staggered_fire", "STAGGER"], ["use_lag_pips", "LAG PIPS"], ["use_single_pips", "1 PIP"], ["use_fading_pips", "FADE PIPS"], ["precision_lines", "PRECISION"], ["magnified_ui", "MAGNIFY"], ["fallback_convergence_distance", "CONVERGE"], ["gimbals_locked", "GIMBAL LOCK"]].filter(([k]) => s[k]).map(([, l]) => l);
					set.textContent = on.length ? on.join(" · ") : " ";
				};
			},
		},
		environment: {
			w: 560, h: 210, name: "Environment (pressure, radiation, air, gravity)",
			build: pillPanel("Environment", 4, [
				["OUTSIDE", (f) => { const t = pick(f, "actor.environment.external_temperature"); return typeof t === "number" ? [`${Math.round(t)}°C`, C.info] : undefined; }],
				["BREATHABLE", onoff("actor.environment.breathable_atmosphere", "actor.environment", "YES", "NO")],
				["PRESSURE", (f) => { const v = pick(f, "actor.vitals.pressure"); return typeof v === "number" ? [`${v.toFixed(2)} atm`, C.info] : undefined; }],
				["RADIATION", (f) => { const v = pick(f, "actor.environment.ambient_radiation_rate"); return typeof v === "number" ? [v < 10 ? v.toFixed(2) : String(Math.round(v)), v > 0 ? C.warn : C.ok] : undefined; }],
				["GRAVITY", (f) => { const v = pick(f, "actor.vitals.gravity"); return typeof v === "number" ? [`${v.toFixed(2)} g`, C.info] : undefined; }],
				["BODY", (f) => { const v = pick(f, "actor.vitals.body_temperature.current"); return typeof v === "number" ? [`${v.toFixed(1)}°C`, v < 35 || v > 39 ? C.bad : v < 36 || v > 38 ? C.warn : C.ok] : undefined; }],
				["INTOX", (f) => { const v = pick(f, "actor.vitals.intoxication_level"); return typeof v === "number" ? [["SOBER", "MILD", "INTOX", "OVERDOSE"][v] || String(v), v >= 3 ? C.bad : v >= 2 ? C.warn : v === 1 ? C.info : C.ok] : undefined; }],
				["ATMO", (f) => { const v = pick(f, `${I}.atmospheric_density`); return typeof v === "number" ? [`${v.toFixed(3)}`, C.info] : undefined; }],
			]),
		},
		session: {
			w: 560, h: 210, name: "Session (player, seat, role, game mode)",
			build: pillPanel("Session", 3, [
				["PLAYER", (f) => { const v = pick(f, "actor.state.player_name"); return v ? [String(v), C.text] : undefined; }],
				["MOVING", enumTxt("actor.state.locomotion", "ACTOR_LOCOMOTION_STATE_")],
				["ROLE", enumTxt("actor.state.crew_role", "ACTOR_CREW_ROLE_")],
				["SEAT", (f) => { const v = pick(f, "actor.state.seat_name"); return v ? [String(v), C.info] : undefined; }],
				["GAME MODE", (f) => { const v = pick(f, "game.game_mode"); return v ? [String(v).toUpperCase(), C.info] : undefined; }],
				["MENU", onoff("game.menu_open", "game", "OPEN", "CLOSED", C.warn)],
			], 17),
		},
		ffb: {
			w: 440, h: 300, name: "Force feedback (stick shaker, recoil, resistance)",
			build: barsWidget("Force feedback", [
				["STICK SHAKER", (f) => { const v = pick(f, "force_feedback.stick_shaker"); return typeof v === "number" ? [v, `${Math.round(v * 100)}%`, v > 0.5 ? C.bad : v > 0 ? C.warn : C.ok] : undefined; }],
				["GUNFIRE RECOIL", (f) => { const v = pick(f, "force_feedback.gunfire"); return typeof v === "number" ? [v, `${Math.round(v * 100)}%`, C.info] : undefined; }],
				["ROTATION RESIST P/R/Y", (f) => { const a = pick(f, "force_feedback.angular"); if (!a) return undefined; const r = ["x", "y", "z"].map((k) => Number((a[k] && a[k].resistance) || 0)); return [Math.max(...r), r.map((v) => Math.round(v * 100)).join(" / "), C.info]; }],
				["MOVEMENT RESIST X/Y/Z", (f) => { const a = pick(f, "force_feedback.linear"); if (!a) return undefined; const r = ["x", "y", "z"].map((k) => Number((a[k] && a[k].resistance) || 0)); return [Math.max(...r), r.map((v) => Math.round(v * 100)).join(" / "), C.info]; }],
			]),
		},
		deaths: {
			w: 460, h: 200, name: "Death counter (deaths and downs)",
			build: (p) => deathWidget(p, true),
		},
		"deaths-only": {
			w: 320, h: 200, name: "Death counter (deaths only)",
			build: (p) => deathWidget(p, false),
		},
		perf: {
			w: 560, h: 260, name: "Performance (FPS, frame times, VRAM; Debug Info)",
			build: (p) => debugWidget(p, "perf"),
		},
		connection: {
			w: 560, h: 260, name: "Connection (ping, loss, server FPS, shard; Debug Info)",
			build: (p) => debugWidget(p, "net"),
		},
		shipstatus: {
			w: 520, h: 440, name: "Ship status (picture, shields, hull)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Ship status</div>`));
				const NS = "http://www.w3.org/2000/svg", rot = q.has("rot") ? Number(q.get("rot")) || 0 : 90; // FleetYards top views face left: turn nose up
				const svg = el(`<svg viewBox="0 0 400 400" style="position:absolute;left:60px;top:34px;width:400px;height:350px;overflow:visible">
					<g class="pic" transform="rotate(${rot} 200 200)"><image class="img" x="80" y="80" width="240" height="240" preserveAspectRatio="xMidYMid meet" style="display:none"/>
					<polygon class="ph" points="200,95 268,293 222,262 200,306 178,262 132,293" style="fill:var(--info);fill-opacity:.14;stroke:var(--info);stroke-width:3;stroke-linejoin:round"/></g>
					<g class="arcs"></g>
					<g class="hull"><rect x="160" y="318" width="80" height="30" rx="6" style="fill:var(--chip-solid)"/><text x="200" y="341" text-anchor="middle" font-size="22" font-weight="700" style="fill:var(--text);font-family:var(--font-head)">—</text></g>
				</svg>`); p.appendChild(svg);
				const name = el(`<div class="cls" style="position:absolute;left:20px;right:20px;bottom:30px;text-align:center;font-size:22px;color:var(--text);letter-spacing:2px">—</div>`); p.appendChild(name);
				const lvl = el(`<div class="cls" style="position:absolute;left:20px;right:20px;bottom:8px;text-align:center;font-size:15px">&nbsp;</div>`); p.appendChild(lvl);
				const credit = el(`<div style="position:absolute;right:14px;top:16px;font-size:10px;letter-spacing:1px;color:var(--off);display:none">RENDER © CLOUD IMPERIUM · FLEETYARDS.NET</div>`); p.appendChild(credit);
				const warn = el(`<div class="big" style="position:absolute;left:20px;top:44px;font-size:20px;color:var(--bad);letter-spacing:2px"></div>`); p.appendChild(warn);
				const arcsG = svg.querySelector(".arcs"), img = svg.querySelector(".img"), ph = svg.querySelector(".ph"), hullT = svg.querySelector(".hull text"), hullG = svg.querySelector(".hull");
				const ratio = (v) => (typeof v === "number" && isFinite(v) ? (v > 1.0001 ? v / 100 : v) : undefined);
				const stateOf = (v) => (v === undefined ? "off" : v > 0.6 ? "ok" : v > 0.25 ? "warn" : v > 0.001 ? "bad" : "off");
				const arcD = (r, a0, a1) => { const pt = (a) => [200 + r * Math.sin((a * Math.PI) / 180), 200 - r * Math.cos((a * Math.PI) / 180)]; const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
				const faceArcs = (n) => { const g = 5; return n <= 1 ? [[g, 360 - g]] : n === 2 ? [[-90 + g, 90 - g], [90 + g, 270 - g]] : [[-45 + g, 45 - g], [135 + g, 225 - g], [225 + g, 315 - g], [45 + g, 135 - g]]; };
				const NAMES = ["FRONT", "BACK", "LEFT", "RIGHT"];
				let lastPic = null;
				return (f) => {
					const y = f && f.fleetyards, seated = !!pick(f, `${V}.class_name`);
					const pic = y && y.picture ? y.picture : null;
					if (pic !== lastPic) { lastPic = pic; if (pic) { img.setAttribute("href", pic); img.style.display = ""; ph.style.display = "none"; credit.style.display = ""; } else { img.style.display = "none"; ph.style.display = ""; credit.style.display = "none"; } }
					name.textContent = (y && y.name) || pick(f, `${V}.name`) || (seated ? "SHIP" : seatedIn(f) ? groundVehicle(f).name : "NOT IN A SHIP");
					const sh = pick(f, `${V}.shields`) || {}, faces = Array.isArray(sh.faces) ? sh.faces.map((v) => ratio(v) ?? 0) : [], level = ratio(sh.level);
					arcsG.innerHTML = "";
					if (seated) faceArcs(faces.length || 1).forEach(([a0, a1], i) => {
						const v = faces.length ? faces[i] : level;
						const bg = document.createElementNS(NS, "path"); bg.setAttribute("d", arcD(170, a0, a1)); bg.setAttribute("style", "fill:none;stroke:var(--track);stroke-width:16;stroke-linecap:round"); arcsG.appendChild(bg);
						if (v !== undefined && v > 0.001) { const fg = document.createElementNS(NS, "path"); fg.setAttribute("d", arcD(170, a0, a0 + (a1 - a0) * Math.min(1, v))); fg.setAttribute("style", `fill:none;stroke:var(--${stateOf(v)});stroke-width:12;stroke-linecap:round;filter:drop-shadow(0 0 var(--glow-blur-px) var(--${stateOf(v)}))`); arcsG.appendChild(fg); }
					});
					const hull = ratio(pick(f, `${V}.health`));
					hullG.style.display = hull === undefined ? "none" : ""; if (hull !== undefined) { hullT.textContent = `${Math.round(hull * 100)}%`; hullT.style.fill = `var(--${stateOf(hull) === "off" ? "bad" : stateOf(hull)})`; }
					if (!seated) ph.style.fill = ph.style.stroke = "var(--idle)"; else if (!pic) ph.style.fill = ph.style.stroke = `var(--${hull === undefined ? "info" : stateOf(hull) === "off" ? "bad" : stateOf(hull)})`;
					lvl.textContent = seated ? [level !== undefined ? `SHIELDS ${Math.round(level * 100)}%` : "", faces.length === 4 ? faces.map((v, i) => `${NAMES[i][0]} ${Math.round(v * 100)}`).join(" · ") : "", hull !== undefined ? `HULL ${Math.round(hull * 100)}%` : ""].filter(Boolean).join("   ") : "";
					warn.textContent = !seated ? "" : raised(f, "misl") ? "MISSILE" : raised(f, "hit") ? "HIT" : raised(f, "prox") ? "PROXIMITY" : "";
					warn.classList.toggle("flash", !!warn.textContent);
				};
			},
		},
		shipinfo: {
			w: 600, h: 300, name: "Ship details (FleetYards.net)",
			build: (p) => {
				p.appendChild(el(`<div class="title">Ship</div>`));
				const pic = el(`<img alt="" style="position:absolute;right:18px;top:18px;width:200px;height:200px;object-fit:contain;opacity:.9;display:none">`); p.appendChild(pic);
				const credit = el(`<div style="position:absolute;right:20px;bottom:8px;font-size:11px;letter-spacing:1px;color:var(--off);display:none">RENDER © CLOUD IMPERIUM · FLEETYARDS.NET</div>`); p.appendChild(credit);
				const name = el(`<div class="name" style="margin-top:4px">—</div>`), sub = el(`<div class="cls">&nbsp;</div>`); p.appendChild(name); p.appendChild(sub);
				const own = el(`<div class="cls" style="color:var(--info);display:none"></div>`); p.appendChild(own);
				const grid = el(`<div class="stats" style="grid-template-columns:repeat(3,1fr);margin-top:12px;max-width:360px;white-space:nowrap"></div>`); p.appendChild(grid);
				const cell = (l) => { const d = el(`<div><b>—</b><span>${l}</span></div>`); grid.appendChild(d); return d.querySelector("b"); };
				const crew = cell("CREW"), cargo = cell("CARGO SCU"), size = cell("SIZE"), scm = cell("SCM M/S"), max = cell("MAX M/S"), dims = cell("L×B×H M");
				let last = "";
				return (f) => {
					const y = f && f.fleetyards, t = f && f.fleetyards_account && f.fleetyards_account.thisShip;
					const ownTxt = t && t.owned ? ["IN YOUR HANGAR", t.name ? `“${t.name}”` : "", t.flagship ? "FLAGSHIP" : "", t.loaner ? "LOANER" : ""].filter(Boolean).join(" · ") : "";
					const key = (y ? y.sc + (y.picture || "") : "") + "|" + ownTxt;
					if (key === last) return; last = key;
					own.textContent = ownTxt; own.style.display = ownTxt ? "" : "none";
					if (!y) {
						name.textContent = pick(f, `${V}.class_name`) ? "NOT IN SHIP LIST" : "—"; sub.innerHTML = pick(f, `${V}.class_name`) ? "Turn on Ship details in SeatDeck, or this ship isn't on FleetYards.net" : "&nbsp;";
						[crew, cargo, scm, max, size, dims].forEach((b) => (b.textContent = "—")); pic.style.display = credit.style.display = "none"; return;
					}
					name.textContent = String(y.name).toUpperCase(); sub.textContent = [y.maker, y.role || y.classification, y.base ? "base model data" : ""].filter(Boolean).join(" · ");
					crew.textContent = y.crewMin == null && y.crewMax == null ? "—" : y.crewMin === y.crewMax || y.crewMax == null ? String(y.crewMin ?? y.crewMax) : `${y.crewMin}-${y.crewMax}`;
					cargo.textContent = typeof y.cargo === "number" ? String(Math.round(y.cargo)) : "—";
					scm.textContent = typeof y.scm === "number" ? String(Math.round(y.scm)) : "—"; max.textContent = typeof y.max === "number" ? String(Math.round(y.max)) : "—";
					size.textContent = y.size ? String(y.size).toUpperCase() : "—";
					dims.textContent = [y.length, y.beam, y.height].every((v) => typeof v === "number") ? [y.length, y.beam, y.height].map((v) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10)).join("×") : "—";
					if (y.picture) { pic.src = y.picture; pic.style.display = credit.style.display = "block"; } else pic.style.display = credit.style.display = "none";
				};
			},
		},
		hangar: {
			w: 600, h: 240, name: "My hangar (FleetYards.net sign-in)",
			build: (p) => {
				p.appendChild(el(`<div class="title">My hangar</div>`));
				const user = el(`<div class="name" style="margin-top:4px">—</div>`), cur = el(`<div class="cls">&nbsp;</div>`); p.appendChild(user); p.appendChild(cur);
				const grid = el(`<div class="stats" style="grid-template-columns:repeat(3,1fr);margin-top:12px;white-space:nowrap"></div>`); p.appendChild(grid);
				const cell = (l) => { const d = el(`<div><b>—</b><span>${l}</span></div>`); grid.appendChild(d); return d.querySelector("b"); };
				const ships = cell("SHIPS"), fleets = cell("FLEETS"), wish = cell("WISHLIST");
				const flag = el(`<div class="cls" style="margin-top:12px">&nbsp;</div>`); p.appendChild(flag);
				let last = "";
				return (f) => {
					const a = f && f.fleetyards_account;
					const key = JSON.stringify(a || null);
					if (key === last) return; last = key;
					if (!a) { user.textContent = "NOT SIGNED IN"; cur.textContent = "Sign in with FleetYards on SeatDeck's main page"; [ships, fleets, wish].forEach((b) => (b.textContent = "—")); flag.innerHTML = "&nbsp;"; return; }
					user.textContent = String(a.username).toUpperCase();
					const t = a.thisShip;
					cur.textContent = !t ? "Not in a ship" : t.owned ? `Flying your ${t.model}${t.name ? ` “${t.name}”` : ""}${t.loaner ? " (loaner)" : ""}` : "This ship isn't in your hangar";
					ships.textContent = String(a.ships); fleets.textContent = String(a.fleets.length); wish.textContent = String(a.wishlist);
					flag.textContent = [a.flagship ? `FLAGSHIP: ${a.flagship.name ? `${a.flagship.name} (${a.flagship.model})` : a.flagship.model}` : "", a.fleets.length ? `FLEETS: ${a.fleets.join(", ")}` : ""].filter(Boolean).join(" · ") || "\u00a0";
				};
			},
		},
		buttons: {
			w: 600, h: 240, name: "Touch buttons (game actions)", dashOnly: true,
			build: (p, cfg) => {
				const names = String((cfg && cfg.actions) || "").split(",").filter(Boolean).slice(0, 12);
				const n = Math.max(1, names.length), rows = n <= 4 ? 1 : n <= 8 ? 2 : 3, cols = Math.ceil(n / rows);
				const g = el(`<div class="tbtns" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)"></div>`); p.appendChild(g);
				if (!names.length) { g.appendChild(el(`<div class="cls" style="grid-column:1/-1;align-self:center;text-align:center">Pick actions for this panel on the main page</div>`)); return () => {}; }
				const demo = q.has("demo");
				let info = new Map(), connected = false, off = false;
				// Live state for buttons that have one: night vision (cockpit, or the turret when in a turret seat).
				const LIVE = { v_light_amplification_toggle: "nv", v_light_amplification_on: "nv", v_light_amplification_off: "nv" };
				const live = {};
				const label = (a) => { const i = info.get(a); if (i && i.label) return [i.label, i.value || ""]; const w = a.replace(/^v_/, "").split("_").filter(Boolean); return [(w.slice(0, 2).join(" ") || a).toUpperCase(), w.slice(2).join(" ").toUpperCase()]; };
				const btns = names.map((a) => {
					const b = el(`<div class="tbtn" role="button" tabindex="0"><b></b><span></span></div>`); g.appendChild(b);
					let t0 = 0, armed = 0, busy = false, msgT;
					const paint = () => {
						const [l1, l2] = label(a), i = info.get(a);
						const lv = LIVE[a] ? live[LIVE[a]] : undefined;
						b.querySelector("b").textContent = l1; b.querySelector("span").textContent = lv === undefined ? l2 : lv ? "ON" : "OFF";
						b.classList.toggle("on", lv === true);
						// Shrink long labels to fit the button.
						for (const [sel, base] of [["b", 22], ["span", 16]]) { const e = b.querySelector(sel); e.style.fontSize = base + "px"; const room = b.clientWidth - 10; if (room > 0 && e.scrollWidth > room) e.style.fontSize = Math.max(10, Math.floor((base * room) / e.scrollWidth)) + "px"; }
						b.classList.toggle("hold", !!(i && i.hold));
						b.classList.toggle("na", !demo && (off || (connected && i && i.available === false)));
					};
					const flashMsg = (cls, text) => {
						clearTimeout(msgT); b.classList.remove("done", "fail", "arm"); paint(); b.classList.add(cls);
						if (text) b.querySelector("span").textContent = text;
						msgT = setTimeout(() => { b.classList.remove(cls); paint(); }, cls === "done" ? 700 : 1600);
					};
					const send = async (holdMs) => {
						if (busy) return; busy = true;
						try {
							if (demo) { flashMsg("done"); return; }
							const r = await fetch("/trigger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: a, holdMs }) });
							const out = r.ok ? await r.json() : { ok: false, text: "ERROR" };
							flashMsg(out.ok ? "done" : "fail", out.ok ? "" : out.text);
						} catch (_) { flashMsg("fail", "NO FEED"); } finally { busy = false; }
					};
					b.addEventListener("pointerdown", (e) => { t0 = performance.now(); b.classList.add("down"); try { b.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
					b.addEventListener("pointercancel", () => { t0 = 0; b.classList.remove("down"); });
					b.addEventListener("pointerup", (e) => {
						b.classList.remove("down"); if (!t0) return;
						const held = performance.now() - t0, r = b.getBoundingClientRect(); t0 = 0;
						if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; // slid off: cancelled
						const i = info.get(a);
						if (i && i.confirm && Date.now() > armed) { armed = Date.now() + 2000; clearTimeout(msgT); b.classList.add("arm"); b.querySelector("span").textContent = "TAP AGAIN";
							msgT = setTimeout(() => { b.classList.remove("arm"); paint(); }, 2000); return; }
						armed = 0;
						send(i && i.hold && held >= 250 ? Math.min(10000, Math.round(held)) : undefined);
					});
					b.addEventListener("contextmenu", (e) => e.preventDefault());
					return paint;
				});
				const load = async () => {
					try { const d = await (await fetch("/actions", { cache: "no-store" })).json(); connected = d.connected; off = d.off; info = new Map(d.actions.map((x) => [x.action, x])); } catch (_) {}
					if (demo) { connected = true; off = false; }
					btns.forEach((f) => f());
				};
				load(); const iv = setInterval(() => (g.isConnected ? load() : clearInterval(iv)), 10000);
				const hasLive = names.some((a) => LIVE[a]);
				return (f) => {
					if (!hasLive || !f) return;
					const t = pick(f, "turret.light_amplification"), c = pick(f, `${V}.flight.settings.flight_light_amplification`);
					// proto3 leaves false out: in a seat with no value it's off.
					const nv = f.turret != null ? t === true : pick(f, `${V}.class_name`) != null ? c === true : undefined;
					if (nv !== live.nv) { live.nv = nv; btns.forEach((fn) => fn()); }
				};
			},
		},
		controls: {
			w: 720, h: 110, name: "Page controls (stats reset, theme, layout)", dashOnly: true,
			build: (p) => {
				const g = el(`<div class="tbtns" style="grid-template-columns:repeat(4,1fr);inset:14px 16px"></div>`); p.appendChild(g);
				const mk = (l1, l2, fn) => { const b = el(`<div class="tbtn" role="button" tabindex="0"><b>${l1}</b><span>${l2}</span></div>`); g.appendChild(b); b.addEventListener("click", () => fn(b)); return b; };
				let armed = 0;
				mk("RESET", "SESSION STATS", async (b) => {
					if (Date.now() > armed) { armed = Date.now() + 2000; b.classList.add("arm"); b.querySelector("span").textContent = "TAP AGAIN"; setTimeout(() => { b.classList.remove("arm"); b.querySelector("span").textContent = "SESSION STATS"; }, 2000); return; }
					armed = 0; b.classList.remove("arm");
					if (!q.has("demo")) await fetch("/session/reset", { method: "POST" }).catch(() => {});
					b.classList.add("done"); b.querySelector("span").textContent = "SESSION STATS"; setTimeout(() => b.classList.remove("done"), 700);
				});
				const modes = [[null, "AUTO"], ["main", "MAIN"], ["alt", "SECOND"]];
				const tb = mk("THEME", "AUTO", (b) => { const i = (modes.findIndex((m) => m[0] === theme.manual) + 1) % modes.length; theme.manual = modes[i][0]; b.querySelector("span").textContent = modes[i][1]; themeTick(undefined); });
				const naT = () => tb.classList.toggle("na", !theme.cfg[theme.role + "Alt"]); naT(); const iv = setInterval(() => (g.isConnected ? naT() : clearInterval(iv)), 2000);
				// Layout: Auto (follows the game for automatic layouts) or a fixed layout (dashboard.html does the switching).
				const lb = mk("LAYOUT", "AUTO", (b) => { const r = window.scLayoutCycle ? window.scLayoutCycle() : null; if (r) b.querySelector("span").textContent = r; });
				const lt = () => { const r = window.scLayoutLabel ? window.scLayoutLabel() : null; lb.classList.toggle("na", !r || !r.count); if (r) lb.querySelector("span").textContent = r.label; };
				lt(); const iv2 = setInterval(() => (g.isConnected ? lt() : clearInterval(iv2)), 1000);
				mk("FULL", "SCREEN", () => { const d = document; if (d.fullscreenElement) d.exitFullscreen().catch(() => {}); else d.documentElement.requestFullscreen?.().catch(() => {}); });
				return () => {};
			},
		},
		director: {
			w: 420, h: 70, name: "Scene director (switches OBS scenes)", nopanel: true,
			build: (p) => {
				const map = { foot: q.get("foot"), ship: q.get("ship"), landing: q.get("landing"), combat: q.get("combat") };
				const info = el(`<div style="font-size:15px;line-height:1.25;letter-spacing:1px;color:var(--dim);overflow-wrap:anywhere"></div>`); p.appendChild(info);
				const obs = window.obsstudio; let lastCtx = "", since = 0, pending = false, current = "", level = -1, scenes = null, last = "";
				// Inside OBS the director shows its status for its first 30 s, whenever something is wrong, and always with
				// &status=show (hide it with &status=hide). OBS permission levels: 4 = Advanced (needed to change scenes).
				const showAlways = q.get("status") === "show", hideAlways = q.get("status") === "hide", t0 = Date.now();
				const say = (txt, bad) => { if (hideAlways) { info.textContent = ""; return; } info.textContent = (showAlways || bad || Date.now() - t0 < 30000) ? txt : ""; info.style.color = bad ? C.bad : ""; };
				if (obs) {
					if (obs.getControlLevel) obs.getControlLevel((l) => (level = l)); else level = 99;
					if (obs.getCurrentScene) obs.getCurrentScene((sc) => (current = (sc && sc.name) || current));
					if (obs.getScenes) obs.getScenes((list) => (scenes = Array.isArray(list) ? list : null));
				}
				addEventListener("obsSceneChanged", (e) => { const n = e.detail && (e.detail.name || e.detail); if (typeof n === "string") current = n; });
				const LEVELS = ["none", "read OBS", "read user", "basic", "advanced", "all"];
				return (f) => {
					const c = context(f), scene = map[c];
					if (!obs) { info.textContent = `CONTEXT: ${c.toUpperCase()} → ${scene || "(no scene set)"} (preview: switches only inside OBS)`; return; }
					if (level >= 0 && level < 4) return say(`NO PERMISSION (${LEVELS[level] || level}): set Page permissions to Advanced access, then Refresh cache`, true);
					const missing = Object.values(map).filter((n) => n && scenes && !scenes.includes(n));
					if (missing.length) return say(`SCENE NOT FOUND: ${missing.join(", ")} (names must match exactly)`, true);
					if (last) say(last, true); else say(`${c.toUpperCase()} → ${scene || "(no scene set)"} · now ${current || "?"}`);
					// Switch only when the situation changes (and has lasted 1.5 s), so manual scene changes are left alone.
					if (c !== lastCtx) { lastCtx = c; since = Date.now(); pending = true; return; }
					if (!pending || Date.now() - since < 1500) return;
					pending = false;
					if (scene && scene !== current) {
						obs.setCurrentScene(scene);
						const want = scene;
						setTimeout(() => obs.getCurrentScene && obs.getCurrentScene((sc) => {
							const now = sc && sc.name; if (now) current = now;
							last = now === want ? "" : `OBS DID NOT SWITCH to ${want} (now ${now || "?"})`;
						}), 800);
					}
				};
			},
		},
	};
	WIDGETS["radar-alt"] = { ...WIDGETS.altitude, hidden: true }; // 0.23.1 name, now the same as "altitude"
	// Panels whose content reflows, so the dashboard may make them wider or taller than their design size to fill a row.
	const FLEX = new Set(["lights", "lights-system", "lights-threat", "combat", "vitals-bar", "speed", "thrust", "altitude", "alt-sea", "gload", "heart", "vsi", "atmo", "fuel-h2", "fuel-qt",
		"fuel", "ffb", "thrust", "quantum", "contract", "location", "heading", "ifcs", "systems", "environment", "session", "stats", "player", "buttons", "controls", "weapons", "sustain", "ship", "landing", "deaths", "deaths-only"]);
	// Flex panels whose content fills their height (charts, lamp rows, buttons) may also grow taller. Other flex panels
	// lay out top-down, so they only grow wider (0.28: a taller Boost panel left its bars at the top of an empty card).
	const PANEL_ICONS = {"ship":"<path d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\" /><path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09\" /><path d=\"M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z\" /><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05\" />","speed":"<path d=\"m12 14 4-4\" /><path d=\"M3.34 19a10 10 0 1 1 17.32 0\" />","altitude":"<path d=\"m4.557 12.585 3.161 3.1a1 1 0 0 0 1.475-.082l1.835-2.248a1 1 0 0 1 1.49-.068l1.407 1.438a1 1 0 0 0 1.347.076l3.821-3.114\" /><path d=\"M9.895 2.553a1 1 0 0 0-1.777-.021l-.06.135-6 17A1 1 0 0 0 3.001 21h18a1 1 0 0 0 .941-1.336l-5-14a1 1 0 0 0-1.717-.296l-1.208 1.993a1 1 0 0 1-1.752-.067z\" />","alt-sea":"<path d=\"m4.557 12.585 3.161 3.1a1 1 0 0 0 1.475-.082l1.835-2.248a1 1 0 0 1 1.49-.068l1.407 1.438a1 1 0 0 0 1.347.076l3.821-3.114\" /><path d=\"M9.895 2.553a1 1 0 0 0-1.777-.021l-.06.135-6 17A1 1 0 0 0 3.001 21h18a1 1 0 0 0 .941-1.336l-5-14a1 1 0 0 0-1.717-.296l-1.208 1.993a1 1 0 0 1-1.752-.067z\" />","gload":"<circle cx=\"12\" cy=\"5\" r=\"3\" /><path d=\"M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z\" />","vsi":"<path d=\"m3 16 4 4 4-4\" /><path d=\"M7 20V4\" /><path d=\"m21 8-4-4-4 4\" /><path d=\"M17 4v16\" />","heart":"<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\" /><path d=\"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27\" />","vitals":"<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />","suit":"<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />","vitals-num":"<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />","sustain":"<path d=\"M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2\" /><path d=\"M7 2v20\" /><path d=\"M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7\" />","environment":"<path d=\"M12 2v2\" /><path d=\"M12 8a4 4 0 0 0-1.645 7.647\" /><path d=\"M2 12h2\" /><path d=\"M20 14.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z\" /><path d=\"m4.93 4.93 1.41 1.41\" /><path d=\"m6.34 17.66-1.41 1.41\" />","location":"<path d=\"M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0\" /><circle cx=\"12\" cy=\"10\" r=\"3\" />","quantum":"<path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" /><path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" /><circle cx=\"12\" cy=\"12\" r=\"3\" /><circle cx=\"19\" cy=\"5\" r=\"2\" /><circle cx=\"5\" cy=\"19\" r=\"2\" />","contract":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\" /><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\" /><path d=\"M12 11h4\" /><path d=\"M12 16h4\" /><path d=\"M8 11h.01\" /><path d=\"M8 16h.01\" />","player":"<circle cx=\"12\" cy=\"8\" r=\"5\" /><path d=\"M20 21a8 8 0 0 0-16 0\" />","fuel":"<path d=\"M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5\" /><path d=\"M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16\" /><path d=\"M2 21h13\" /><path d=\"M3 9h11\" />","fuel-h2":"<path d=\"M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5\" /><path d=\"M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16\" /><path d=\"M2 21h13\" /><path d=\"M3 9h11\" />","fuel-qt":"<path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\" /><path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\" /><circle cx=\"12\" cy=\"12\" r=\"3\" /><circle cx=\"19\" cy=\"5\" r=\"2\" /><circle cx=\"5\" cy=\"19\" r=\"2\" />","landing":"<path d=\"M2 22h20\" /><path d=\"M3.77 10.77 2 9l2-4.5 1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6 1.05.53a2 2 0 0 1 1.09 1.52l.72 5.4a2 2 0 0 0 1.09 1.52l4.4 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38\" />","stats":"<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /><path d=\"m19 9-5 5-4-4-3 3\" />","deaths":"<path d=\"m12.5 17-.5-1-.5 1z\" /><path d=\"M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z\" /><circle cx=\"15\" cy=\"12\" r=\"1\" /><circle cx=\"9\" cy=\"12\" r=\"1\" />","deaths-only":"<path d=\"m12.5 17-.5-1-.5 1z\" /><path d=\"M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z\" /><circle cx=\"15\" cy=\"12\" r=\"1\" /><circle cx=\"9\" cy=\"12\" r=\"1\" />","weapons":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><line x1=\"22\" x2=\"18\" y1=\"12\" y2=\"12\" /><line x1=\"6\" x2=\"2\" y1=\"12\" y2=\"12\" /><line x1=\"12\" x2=\"12\" y1=\"6\" y2=\"2\" /><line x1=\"12\" x2=\"12\" y1=\"22\" y2=\"18\" />","systems":"<path d=\"M12 20v2\" /><path d=\"M12 2v2\" /><path d=\"M17 20v2\" /><path d=\"M17 2v2\" /><path d=\"M2 12h2\" /><path d=\"M2 17h2\" /><path d=\"M2 7h2\" /><path d=\"M20 12h2\" /><path d=\"M20 17h2\" /><path d=\"M20 7h2\" /><path d=\"M7 20v2\" /><path d=\"M7 2v2\" /><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\" /><rect x=\"8\" y=\"8\" width=\"8\" height=\"8\" rx=\"1\" />","ifcs":"<path d=\"M10 5H3\" /><path d=\"M12 19H3\" /><path d=\"M14 3v4\" /><path d=\"M16 17v4\" /><path d=\"M21 12h-9\" /><path d=\"M21 19h-5\" /><path d=\"M21 5h-7\" /><path d=\"M8 10v4\" /><path d=\"M8 12H3\" />","shipstatus":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\" /><path d=\"M12 22V2\" />","shipinfo":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M12 16v-4\" /><path d=\"M12 8h.01\" />","session":"<line x1=\"6\" x2=\"10\" y1=\"11\" y2=\"11\" /><line x1=\"8\" x2=\"8\" y1=\"9\" y2=\"13\" /><line x1=\"15\" x2=\"15.01\" y1=\"12\" y2=\"12\" /><line x1=\"18\" x2=\"18.01\" y1=\"10\" y2=\"10\" /><path d=\"M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5\" />","perf":"<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\" /><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\" /><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\" />","connection":"<path d=\"M12 20h.01\" /><path d=\"M2 8.82a15 15 0 0 1 20 0\" /><path d=\"M5 12.859a10 10 0 0 1 14 0\" /><path d=\"M8.5 16.429a5 5 0 0 1 7 0\" />","ffb":"<path d=\"m2 8 2 2-2 2 2 2-2 2\" /><path d=\"m22 8-2 2 2 2-2 2 2 2\" /><rect x=\"8\" y=\"5\" width=\"8\" height=\"14\" rx=\"2\" />","hangar":"<path d=\"M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11\" /><path d=\"M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z\" /><path d=\"M6 13h12\" /><path d=\"M6 17h12\" />","atmo":"<path d=\"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242\" /><path d=\"M16 17H7\" /><path d=\"M17 21H9\" />","heading":"<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z\" />","combat":"<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />"};
	// Panel title icons (Mk II): Lucide (https://lucide.dev, ISC licence, see THIRD-PARTY-NOTICES), embedded so no outside
	// request is made. Shown when html.sd-icons is set (Panel icons setting, &icons=on|off).
	function addIcon(id, panel) { const t = panel.querySelector(":scope > .title"), d = PANEL_ICONS[id]; if (!t || !d || t.querySelector(".sd-ico")) return;
		t.insertAdjacentHTML("afterbegin", `<svg class="sd-ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`); }
	const FILL = new Set(["lights", "lights-system", "lights-threat", "vitals-bar", "speed", "altitude", "alt-sea", "gload", "heart", "vsi", "atmo", "fuel-h2", "fuel-qt", "heading", "buttons", "controls"]);
	window.SC_WIDGETS = Object.fromEntries(Object.entries(WIDGETS).filter(([, v]) => !v.hidden).map(([k, v]) => [k, { w: v.w, h: v.h, name: v.name, dashOnly: !!v.dashOnly, flex: FLEX.has(k), fill: FILL.has(k) }]));
	// ---- dashboard mode: many widgets on one page, one connection (dashboard.html)
	const cells = [...document.querySelectorAll("[data-widget]")];
	if (cells.length) {
		document.body.classList.add("panels");
		let all = [];
		// Builds widgets into cells that don't have one yet; dashboard.html calls this again after switching layouts.
		const observers = new Map();
		const buildCells = () => {
			// Panels removed by a layout switch: stop watching their size.
			for (const [cell, ro] of observers) if (!cell.isConnected) { ro.disconnect(); observers.delete(cell); }
			all = all.filter((h) => h.cell.isConnected);
			for (const cell of document.querySelectorAll("[data-widget]")) {
				if (cell.dataset.built) continue;
				const wd = WIDGETS[cell.dataset.widget]; if (!wd) continue;
				cell.dataset.built = "1";
				const st = el(`<div class="stage"></div>`); st.style.width = wd.w + "px"; st.style.height = wd.h + "px";
				const pn = el(`<div class="panel"></div>`); st.appendChild(pn); cell.appendChild(st);
				if (wd.nopanel) pn.classList.add("bare");
				const b = wd.build(pn, cell.dataset); all.push({ cell, ...(typeof b === "function" ? { frame: b } : b) }); addIcon(cell.dataset.widget, pn);
				// A custom layout may give a panel a design size other than its own (data-sw / data-sh) so it fills its box at the
				// page's common scale; otherwise the panel keeps its shape and is centred in its cell.
				const fitCell = () => {
					const sw = Number(cell.dataset.sw) || wd.w, sh = Number(cell.dataset.sh) || wd.h;
					st.style.width = sw + "px"; st.style.height = sh + "px";
					const s2 = Math.min(cell.clientWidth / sw, cell.clientHeight / sh);
					st.style.transform = `translate(${(cell.clientWidth - sw * s2) / 2}px,${(cell.clientHeight - sh * s2) / 2}px) scale(${s2})`;
				};
				cell.__scFit = fitCell;
				const ro = new ResizeObserver(fitCell); ro.observe(cell); observers.set(cell, ro); fitCell();
			}
		};
		buildCells();
		window.scRebuild = () => { buildCells(); if (lastStats) all.forEach((h) => h.stats && h.stats(lastStats)); };
		let lastStats;
		const each = (k, v) => { if (k === "stats") lastStats = v; all.forEach((h) => h[k] && h[k](v)); };
		const linkEl = document.getElementById("link");
		const link = (t, c) => { if (linkEl) { linkEl.textContent = t; linkEl.style.color = C[c]; } };
		const LINK = { setup: "SET FOLDER", "no-game": "NO GAME", "api-off": "TELEMETRY OFF", "no-pass": "NO PASSPHRASE", "bad-pass": "BAD PASSPHRASE", throttled: "WAIT", unsupported: "NOT IN BUILD", waiting: "SPAWN IN", live: "LIVE", error: "ERROR" };
		let latestD;
		setInterval(() => latestD && each("frame", latestD), 500);
		setInterval(() => { if (idle.on) return; if (window.scOnFrame) window.scOnFrame(latestD); themeTick(latestD); }, 1000);
		if (q.has("demo")) { window.__scDemo = (f) => (latestD = f); link("DEMO DATA", "info"); }
		else {
			const es = openFeed();
			window.__scFeed = es; // for the dashboard's landing-call speaker (voice.js)
			window.dispatchEvent(new Event("sc-feed"));
			es.addEventListener("frame", (e) => (latestD = JSON.parse(e.data)));
			es.addEventListener("status", (e) => { const s2 = JSON.parse(e.data); link(LINK[s2.state] || s2.state.toUpperCase(), s2.state === "live" ? "ok" : "warn"); if (s2.state !== "live") latestD = undefined; linkState(s2.state); });
			es.addEventListener("event", (e) => each("event", JSON.parse(e.data)));
			es.addEventListener("stats", (e) => each("stats", JSON.parse(e.data)));
			es.addEventListener("deaths", (e) => each("deaths", JSON.parse(e.data)));
			if (window.__scReloadOnLayout) es.addEventListener("layout", () => location.reload());
			es.onerror = () => { if (es.readyState !== 1) { link("FEED NOT REACHABLE", "bad"); linkState("unreachable"); } };
		}
		if (!q.has("demo")) return;
		// Demo data for the dashboard: reuse the single-widget simulator below.
		window.__scDemoHooks = { each };
	}
	if (!document.getElementById("stage") && !cells.length) return; // loaded by the picker page for the widget list only

	// Extra demo values for fields the main demo frame does not set.
	function demoExtra(f) {
		const t = Date.now() / 1000, v = f.vehicle && f.vehicle.state;
		if (v) {
			Object.assign(v.flight.instruments, { hydrogen_fuel: 0.62 + Math.sin(t / 20) * 0.3, quantum_fuel: 0.48, atmospheric_density: Math.max(0, 1.1 - (v.flight.instruments.altitude || 0) / 9000) });
			Object.assign(v.flight.settings, { ifcs_cruise_mode: { enabled: true, active: false }, ifcs_gravity_compensation: { enabled: true, active: true }, ifcs_proximity_assist_landing: { enabled: true, active: true }, ifcs_stability: { enabled: true, active: true }, ifcs_core: { enabled: true, active: true }, ifcs_wind_compensation: { enabled: true, active: true }, ifcs_command_behaviour: { enabled: false }, advanced_hud_enabled_scm: true, advanced_hud_labels: true, course_prediction: false, ifcs_spacebreak_enables_boost: true, ifcs_g_safe_disabled_by_boost: false });
			Object.assign(v.power, { powerplants: true, sensors: true, life_support: true, gravity_generators: true, shield_emitters: true });
			v.doors = { open_state: "DOOR_OPEN_STATE_CLOSED", lock_state: "DOOR_LOCK_STATE_LOCKED" }; v.lights_enabled = false;
			v.master_mode = v.master_mode || { mode: "VEHICLE_MASTER_MODE_SCM", spooled: true };
		}
		if (f.weapons) Object.assign(f.weapons, { preset_name: "All Weapons", preset_index: 0, settings: { staggered_fire: true, use_lag_pips: true, gimbals_locked: false },
			weapons: [{ name: "CF-227 Badger Repeater", is_powered: true, ready_to_fire: true, contained_in_preset: true }, { name: "CF-227 Badger Repeater", is_powered: true, ready_to_fire: true, contained_in_preset: true }, { name: "Size 3 Missile Rack", is_powered: true, ready_to_fire: Math.sin(t) > 0, contained_in_preset: false }] });
		if (f.actor) {
			f.actor.vitals = Object.assign({ pressure: 0.98, intoxication_level: 0, gravity: 0.97, body_temperature: { current: 36.9 } }, f.actor.vitals || {});
			f.actor.environment = Object.assign({ ambient_radiation_rate: 0, external_temperature: 18, breathable_atmosphere: true }, f.actor.environment || {});
			Object.assign(f.actor.state, { player_name: "DemoPilot", locomotion: "ACTOR_LOCOMOTION_STATE_SEATED", crew_role: "ACTOR_CREW_ROLE_PILOT", seat_name: "Pilot seat" });
		}
		f.game = Object.assign({ game_mode: "pu", menu_open: false }, f.game || {});
		f.force_feedback = { stick_shaker: Math.max(0, Math.sin(t / 3)) * 0.6, gunfire: Math.max(0, Math.sin(t * 2)) * 0.8, angular: { x: { resistance: 0.3 }, y: { resistance: 0.2 }, z: { resistance: 0.25 } }, linear: { x: { resistance: 0.1 }, y: { resistance: 0.4 }, z: { resistance: 0.1 } } };
		return f;
	}

	// ---- page setup
	if (cells.length) {
		// Dashboard demo: drive all widgets with the simulator.
		const { each } = window.__scDemoHooks;
		let t = 0, v = 210, a = 1240;
		const N = "ANNUNCIATOR_STATE_NOMINAL", OFF = "ANNUNCIATOR_STATE_OFF";
		const fake = () => { t += 0.5; v = Math.max(0, v + (Math.sin(t / 9) * 60 + Math.sin(t / 2.3) * 25) * 0.25); a = Math.max(50, a + Math.sin(t / 14) * 40);
			const g = 1 + Math.sin(t / 3.1) * 2.2 + Math.sin(t / 1.3) * 1.1, hit = Math.sin(t / 7) > 0.9;
			return { game: { state: "GAME_STATE_IN_GAME", debug: { fps: 62 + Math.sin(t / 4) * 14, frame_time_ms: 1000 / (62 + Math.sin(t / 4) * 14), main_thread_ms: 11.2, render_thread_ms: 9.8, gpu_ms: 13.4, vram: { used_mb: 9830, budget_mb: 11878 }, network: { ping_ms: 48 + Math.sin(t / 3) * 20, packet_loss_percent: 0.2, bits_per_second_in: 1450000, bits_per_second_out: 210000 }, server: { fps: 28, min_frame_time_ms: 22, max_frame_time_ms: 61, hitch_count: 3 }, shard_name: "US-East · use1b-sc-alpha-500", universe_time_unix_ms: String(Date.now()) } }, sc_deaths: { deaths: 3, downs: 5, since: Date.now() - 5400000 }, fleetyards_account: { username: "demo_pilot", ships: 7, wishlist: 2, fleets: ["Demo Fleet"], flagship: { name: "Wanderer", model: "Carrack" }, thisShip: { owned: true, name: "Stinger", model: "F7C Hornet Mk II", serial: null, flagship: false, loaner: false } }, fleetyards: { sc: "anvl_hornet_f7c_mk2", name: "F7C Hornet Mk II", maker: "Anvil Aerospace", makerCode: "ANVL", role: "Medium Fighter", crewMin: 1, crewMax: 1, cargo: 2, scm: 215, max: 1170, size: "Small", length: 22.5, beam: 22, height: 6.5, picture: q.get("demopic") ? `/ship-image/${encodeURIComponent(q.get("demopic"))}` : null }, vehicle: { state: { class_name: "ANVL_Hornet_F7CM", health: 0.86, master_mode: { mode: "VEHICLE_MASTER_MODE_SCM" }, shields: { level: 0.72, faces: [0.95, 0.4, 0.68, hit ? 0.12 : 0.85] }, quantum_travel: { state: "QUANTUM_TRAVEL_STATE_TRAVELING", eta_seconds: Math.max(0, 300 - (t % 300)), remaining_distance_m: Math.max(0, 300 - (t % 300)) * 9e4, destination: { display_name: "Orison" } }, annunciators: { pwr: N, thr: N, shld: hit ? "ANNUNCIATOR_STATE_MINOR_ON" : N, wpn: N, qdrv: OFF, cool: OFF, radr: N, hit: hit ? "ANNUNCIATOR_STATE_MAJOR_FLASHING" : OFF, misl: OFF, prox: OFF },
				power: { engines: true, weapons: true, shield_generators: true, coolers: true }, flight: { state: { gear: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" }, settings: { ifcs_coupled: { enabled: true, active: true }, ifcs_g_safe: { enabled: false }, ifcs_esp: { enabled: true, active: true } },
				instruments: { speed: v, altitude: a, radar_altitude: Math.max(0, a - 1060), vertical_speed_indicator: Math.cos(t / 14) * 20, heading: (t * 6) % 360, g_meter: { current: g }, boost: { reserves: 0.55 + Math.sin(t / 6) * 0.45, output: Math.min(1, Math.max(0, 0.55 + Math.sin(t / 12) * 0.4 + Math.sin(t / 2.5) * 0.06)), engaged: Math.sin(t / 12) > 0.85 } } } } },
				weapons: { weapons: [{ ready_to_fire: true }, { ready_to_fire: true }, { ready_to_fire: Math.sin(t) > 0 }], countermeasures: [{ type: "COUNTERMEASURE_TYPE_DECOY", amount: 16 }, { type: "COUNTERMEASURE_TYPE_NOISE", amount: 4 }] },
				actor: { state: { crime_stat: 0, operator_mode: "ACTOR_OPERATOR_MODE_FLIGHT", location: { hierarchy: [{ display_name: "Stanton" }, { display_name: "Crusader" }, { display_name: "Orison" }], jurisdiction: { display_name: "Crusader Industries" }, armistice_zone: false }, tracked_contract: { revision: 1, details: { title: "Deliver cargo to Orison", giver_name: "Covalex Shipping", current_objective: { text: "Drop off 2 boxes at Orison" }, objectives_completed: 1, objectives_total: 3, ends_at_unix_ms: Date.now() + 5400000 } } }, vitals: { health: { current: hit ? 62 : 92, max: 100 }, oxygen: { current: 74, max: 100 }, hunger: { current: 41, max: 100 }, thirst: { current: 24, max: 100 }, heart_rate: 78 + Math.max(0, g - 2) * 14 } } }; };
		for (let i = 0; i < 240; i++) each("frame", demoExtra(fake()));
		setInterval(() => window.__scDemo(demoExtra(fake())), 500);
		const evs = [{ type: "missile", text: "MISSILE", detail: "INCOMING", level: "bad" }, { type: "landed", text: "BUTTER", detail: "TOUCHDOWN 0.4 m/s", level: "ok" }, { type: "gear", text: "GEAR DOWN", level: "ok" }];
		let k = 0; setInterval(() => each("event", evs[k++ % evs.length]), 5000);
		const st = { startedAt: Date.now(), flightSeconds: 2723, topSpeed: 1184, peakG: 7.4, minG: -2, hits: 6, missileLocks: 2, decoysUsed: 8, noiseUsed: 1, landings: 4, takeoffs: 4,
			lastLanding: { at: 1, vs: 0.4, rating: "BUTTER", score: 100 }, bestLanding: { at: 1, vs: 0.4, rating: "BUTTER", score: 100 } };
		setInterval(() => { st.flightSeconds += 1; each("stats", st); }, 1000); each("stats", st);
		return;
	}
	const id = q.get("w") || "lights", wd = WIDGETS[id];
	if (!wd) {
		// A mistyped ?w= used to show the warning lights, which are empty on foot and looked like a broken widget.
		const m = el(`<div class="nofeed" style="display:block;position:fixed;inset:0;margin:auto;height:max-content;width:max-content;max-width:90vw;text-align:center;background:rgba(0,0,0,.8);color:#ff8a65;padding:12px 16px;border-radius:6px;font:600 15px var(--font-head),sans-serif;letter-spacing:.05em"></div>`);
		m.textContent = `UNKNOWN WIDGET "${id}". COPY THE ADDRESS FROM ${location.origin}/`;
		document.body.appendChild(m);
		return;
	}
	// OBS widgets go blank while idle. For the first 20 s after loading (or always with &idle=show) they show one
	// line saying what they're waiting for, so a freshly added source doesn't look broken.
	document.body.classList.add("obs");
	const idleMsg = el(`<div id="sc-idle-msg"><b>SEATDECK</b><span>Waiting for Star Citizen</span></div>`); document.body.appendChild(idleMsg);
	if (q.get("idle") === "show") document.body.classList.add("hint");
	else { document.body.classList.add("hint"); setTimeout(() => document.body.classList.remove("hint"), 20000); }
	const bg = q.get("bg"); if (bg === "green" || bg === "dark") document.body.classList.add("bg-" + bg);
	if (q.get("panel") !== "0" && !wd.nopanel) document.body.classList.add("panels");
	const stage = document.getElementById("stage");
	stage.style.width = wd.w + "px"; stage.style.height = wd.h + "px";
	const panel = el(`<div class="panel"></div>`); stage.appendChild(panel);
	const built = wd.build(panel); addIcon(id, panel);
	const hooks = typeof built === "function" ? { frame: built } : built;
	const update = (f) => {
		hooks.frame && hooks.frame(f);
		const show = (q.get("show") || "").split(",").filter(Boolean);
		if (show.length) stage.style.opacity = show.includes(context(f)) ? "1" : "0";
	};
	const fit = () => { const s = Math.min(innerWidth / wd.w, innerHeight / wd.h); stage.style.transform = `translate(${(innerWidth - wd.w * s) / 2}px,${(innerHeight - wd.h * s) / 2}px) scale(${s})`; };
	addEventListener("resize", fit); fit();

	// Samples go in at 2 per second so the charts scroll at the same speed whatever the feed rate.
	let latest;
	setInterval(() => latest && !idle.on && update(latest), 500);
	setInterval(() => !idle.on && themeTick(latest), 1000);

	if (q.has("demo")) {
		let t = 0, v = 210, a = 1240;
		const N = "ANNUNCIATOR_STATE_NOMINAL", OFF = "ANNUNCIATOR_STATE_OFF";
		const fake = () => {
			t += 0.5; v = Math.max(0, v + (Math.sin(t / 9) * 60 + Math.sin(t / 2.3) * 25) * 0.25); a = Math.max(50, a + Math.sin(t / 14) * 40);
			const g = 1 + Math.sin(t / 3.1) * 2.2 + Math.sin(t / 1.3) * 1.1, hit = Math.sin(t / 7) > 0.9;
			return { game: { state: "GAME_STATE_IN_GAME", debug: { fps: 62 + Math.sin(t / 4) * 14, frame_time_ms: 1000 / (62 + Math.sin(t / 4) * 14), main_thread_ms: 11.2, render_thread_ms: 9.8, gpu_ms: 13.4, vram: { used_mb: 9830, budget_mb: 11878 }, network: { ping_ms: 48 + Math.sin(t / 3) * 20, packet_loss_percent: 0.2, bits_per_second_in: 1450000, bits_per_second_out: 210000 }, server: { fps: 28, min_frame_time_ms: 22, max_frame_time_ms: 61, hitch_count: 3 }, shard_name: "US-East · use1b-sc-alpha-500", universe_time_unix_ms: String(Date.now()) } }, sc_deaths: { deaths: 3, downs: 5, since: Date.now() - 5400000 }, fleetyards_account: { username: "demo_pilot", ships: 7, wishlist: 2, fleets: ["Demo Fleet"], flagship: { name: "Wanderer", model: "Carrack" }, thisShip: { owned: true, name: "Stinger", model: "F7C Hornet Mk II", serial: null, flagship: false, loaner: false } }, fleetyards: { sc: "anvl_hornet_f7c_mk2", name: "F7C Hornet Mk II", maker: "Anvil Aerospace", makerCode: "ANVL", role: "Medium Fighter", crewMin: 1, crewMax: 1, cargo: 2, scm: 215, max: 1170, size: "Small", length: 22.5, beam: 22, height: 6.5, picture: q.get("demopic") ? `/ship-image/${encodeURIComponent(q.get("demopic"))}` : null }, vehicle: { state: { class_name: "ANVL_Hornet_F7CM", health: 0.86, master_mode: { mode: "VEHICLE_MASTER_MODE_SCM" }, shields: { level: 0.72, faces: [0.95, 0.4, 0.68, hit ? 0.12 : 0.85] }, quantum_travel: { state: "QUANTUM_TRAVEL_STATE_TRAVELING", eta_seconds: Math.max(0, 300 - (t % 300)), remaining_distance_m: Math.max(0, 300 - (t % 300)) * 9e4, destination: { display_name: "Orison" } }, annunciators: { pwr: N, thr: N, shld: hit ? "ANNUNCIATOR_STATE_MINOR_ON" : N, wpn: N, qdrv: OFF, cool: OFF, radr: N, hit: hit ? "ANNUNCIATOR_STATE_MAJOR_FLASHING" : OFF, misl: OFF, prox: OFF },
				power: { engines: true, weapons: true, shield_generators: true, coolers: true },
				flight: { state: { gear: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" }, settings: { ifcs_coupled: { enabled: true, active: true }, ifcs_g_safe: { enabled: false }, ifcs_esp: { enabled: true, active: true } },
					instruments: { speed: v, altitude: a, radar_altitude: Math.max(0, a - 1060), vertical_speed_indicator: Math.cos(t / 14) * 20, heading: (t * 6) % 360, g_meter: { current: g }, boost: { reserves: 0.55 + Math.sin(t / 6) * 0.45, output: Math.min(1, Math.max(0, 0.55 + Math.sin(t / 12) * 0.4 + Math.sin(t / 2.5) * 0.06)), engaged: Math.sin(t / 12) > 0.85 } } } } },
				weapons: { weapons: [{ ready_to_fire: true }, { ready_to_fire: true }, { ready_to_fire: Math.sin(t) > 0 }], countermeasures: [{ type: "COUNTERMEASURE_TYPE_DECOY", amount: 16 }, { type: "COUNTERMEASURE_TYPE_NOISE", amount: 4 }] },
				actor: { state: { crime_stat: 0, operator_mode: "ACTOR_OPERATOR_MODE_FLIGHT", location: { hierarchy: [{ display_name: "Stanton" }, { display_name: "Crusader" }, { display_name: "Orison" }], jurisdiction: { display_name: "Crusader Industries" }, armistice_zone: false }, tracked_contract: { revision: 1, details: { title: "Deliver cargo to Orison", giver_name: "Covalex Shipping", current_objective: { text: "Drop off 2 boxes at Orison" }, objectives_completed: 1, objectives_total: 3, ends_at_unix_ms: Date.now() + 5400000 } } }, vitals: { health: { current: hit ? 62 : 92, max: 100 }, oxygen: { current: 74, max: 100 }, hunger: { current: 41, max: 100 }, thirst: { current: 24, max: 100 }, heart_rate: 78 + Math.max(0, g - 2) * 14 } } };
		};
		for (let i = 0; i < 240; i++) update(demoExtra(fake()));
		setInterval(() => (latest = demoExtra(fake())), 500);
		const demoEvents = [{ type: "missile", text: "MISSILE", detail: "INCOMING", level: "bad" }, { type: "landed", text: "BUTTER", detail: "TOUCHDOWN 0.4 m/s", level: "ok" },
			{ type: "gear", text: "GEAR DOWN", level: "ok" }, { type: "hit", text: "HIT", detail: "TAKING FIRE", level: "bad" }, { type: "cm", text: "DECOYS", detail: "12 LEFT", level: "info" }, { type: "crash", text: "UNSCHEDULED DISASSEMBLY", detail: "THE GROUND WON", level: "bad" }];
		let k = 0; const ev = () => hooks.event && hooks.event(demoEvents[k++ % demoEvents.length]); ev(); setInterval(ev, 3500);
		const st = { startedAt: Date.now(), flightSeconds: 2723, topSpeed: 1184, peakG: 7.4, minG: -2, hits: 6, missileLocks: 2, decoysUsed: 8, noiseUsed: 1, landings: 4, takeoffs: 4, uecStart: 100000, uecNow: 184250,
			crashes: 1, ejections: 0, lastLanding: { at: 1, vs: 0.4, rating: "BUTTER", score: 100 }, bestLanding: { at: 1, vs: 0.4, rating: "BUTTER", score: 100 } };
		hooks.stats && hooks.stats(st); setInterval(() => { st.flightSeconds += 1; hooks.stats && hooks.stats(st); }, 1000);
		return;
	}
	const warn = el(`<div class="nofeed" style="display:none"></div>`); stage.appendChild(warn);
	const es = openFeed();
	es.addEventListener("frame", (e) => { latest = JSON.parse(e.data); warn.style.display = "none"; });
	es.addEventListener("event", (e) => hooks.event && hooks.event(JSON.parse(e.data)));
	es.addEventListener("stats", (e) => hooks.stats && hooks.stats(JSON.parse(e.data)));
	es.addEventListener("layout", () => themeInit());
	es.addEventListener("deaths", (e) => hooks.deaths && hooks.deaths(JSON.parse(e.data)));
	es.addEventListener("status", (e) => { const s = JSON.parse(e.data); if (s.state !== "live") { latest = undefined; } linkState(s.state); });
	es.onerror = () => { if (es.readyState !== 1) { linkState("unreachable"); if (!latest) { warn.textContent = "SEATDECK FEED NOT REACHABLE"; warn.style.display = "block"; } } };
})();
