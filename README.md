# SeatDeck

**Stream Deck keys, a live dashboard and OBS overlays for Star Citizen**, built on the game's official
local telemetry (Star Citizen 5.0). Keys and dials show live ship and pilot status, command keys run
game actions directly whatever your keybinds, and the dashboard works on a second monitor, a touchscreen
or a Corsair Xeneon Edge.

**Public beta (0.x).** Free, by [LawnD4rt](https://github.com/LawnD4rt).
[Download the latest release](https://github.com/LawnD4rt/seatdeck/releases) ·
[User Guide (PDF)](docs/SeatDeck-User-Guide.pdf) · [Theme Guide](docs/THEME-GUIDE.md) ·
[Theme gallery](docs/THEME-GUIDE.md#9-built-in-theme-gallery)

[![Patreon](https://img.shields.io/badge/Patreon-F96854?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/cw/LawnD4rt) [![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/lawnd4rt)

> **Independent project.** SeatDeck is an independent project and is neither endorsed nor supported by RSI or Cloud Imperium Games. Star Citizen®, Squadron 42®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC.
>
> The Telemetry API is subject to change between game releases. Use at your own risk.

## Quick start

Just the essentials to get keys and the dashboard working; everything else below is optional.

1. Download `SeatDeck-<version>.streamDeckPlugin` from [Releases](https://github.com/LawnD4rt/seatdeck/releases) and
   double-click it.
2. In Star Citizen: **Options > Comms, FOIP, VR & Head Tracking**: **Game Telemetry** = Yes and **Game Telemetry
   Actions** = Yes.
3. Drag **Telemetry Link** onto a key and enter your Star Citizen folder (the one holding `LIVE` and `PTU`) in its
   settings.
4. Spawn in game. Telemetry Link goes **SPAWN IN → LIVE**.
5. Drag status keys (Warning Light, Ship System, Pilot Vital…) and command keys (Ship Ops, Modes & HUD…) onto keys and
   pick an item in each key's settings.
6. Dashboard: in the Telemetry Link settings tick **Share live data with local dashboards and OBS overlays**, then open
   **http://127.0.0.1:2943/dashboard.html** in a browser (F11 for full screen).

## What it does

- **Live status** on keys, in a cockpit-MFD style: warning lights, power, landing gear, flight assist,
  countermeasures, weapons, boost, and pilot vitals. Colors follow the state (green OK, amber warn,
  red critical, orange "system off", gray unpowered), and alerts flash.
- **Flight instruments** on Stream Deck + / + XL dials: speed, radar altitude (above ground), sea-level altitude, vertical
  speed, heading, G-load, boost, hydrogen fuel, quantum fuel, atmospheric density.
- **Game actions**: command keys and ship-system keys run the game's own actions (CIG's
  `TriggerGameAction`), so they work without any keybinding. Status keys confirm the result with telemetry.
- **Adjustable alerts**: warn and critical levels per key (e.g. hydration, health, heart rate).
- **Voice calls** (all off by default): a key can speak when something happens to the ship ("Power plant offline", "Fuel low",
  "Medic needed"...), and SeatDeck or the Web dashboard can call heights on the way down to land. SeatDeck's
  own recorded voices; nothing else to install.
- **Dashboard and OBS overlays** (optional): a full-screen dashboard and 40+ overlay widgets served from this PC only,
  with 13 themes, mode layouts (mining, salvage, combat) and a death counter. They go idle when the game isn't running.
- **Ship details** (optional): ship names, roles and pictures from [FleetYards.net](https://fleetyards.net).
- **My hangar** (optional): sign in with FleetYards to see your own ship names, flagship, hangar and fleets.

## Requirements

- Windows 10 or 11
- Stream Deck app **7.1 or later** (tested on 7.6.1), with a Stream Deck; dials need a Stream Deck + or + XL
- Star Citizen **5.0** (built against the Star Citizen SDK 5.0.4 for the 5.0 PTU). SeatDeck 0.16 no longer supports 4.10.

## Install

1. Download `SeatDeck-<version>.streamDeckPlugin` from [Releases](https://github.com/LawnD4rt/seatdeck/releases)
   and double-click it. Stream Deck installs it, and an **SeatDeck**
   category appears in the action list.
2. Drag **Telemetry Link** onto a key. In its settings, enter your **Star Citizen folder**, the one that
   contains `LIVE` and `PTU`, e.g. `C:\Program Files\Roberts Space Industries\StarCitizen`.
   The key should change from **SET FOLDER** to **NO GAME**.
3. In Star Citizen: **Options > Comms, FOIP, VR & Head Tracking**, set **Game Telemetry** to **Yes**.
   For the command keys, also set **Game Telemetry Actions** to **Yes**. Leave **Local Services Access**
   on **Local Only**.
4. Spawn. Telemetry Link goes **SPAWN IN → LIVE**.

**Passphrase:** the game makes one when telemetry is first turned on and saves it in your game options
(`<channel>\user\client\0\Profiles\default\attributes.xml`). SeatDeck reads it from there and picks
up a new one when you press **Regenerate** in the game's options. Only if the key shows **NO PASS** or
**BAD PASS**, copy the passphrase from the game's options into the **Passphrase** box in the Telemetry
Link settings; a pasted passphrase is used instead of the game's. The passphrase is never logged.

## Actions

| Action | Device | Shows / does |
|---|---|---|
| Telemetry Link | key | Connection state. Holds the plugin-wide settings (game folder, passphrase, dashboard feed). Press to reconnect. |
| Warning Light | key | PLNT (power plant), SHLD, WPN, ENG, QDRV, COOL, RADR as **ON/OFF** (CAUTION/FAULT when the game raises them); HIT, MISL, PROX stay dark until raised, then flash red. |
| Ship System | key | Ship power, flight ready, landing gear, VTOL, landed/flying, engines, shield and weapons power, lights, ship name; new in 5.0: quantum travel (state, spool, ETA), master mode, hull health, shield level. |
| Pilot Vital | key | Health, oxygen, hunger, thirst, heart rate, body temperature, breathable air, outside temperature, gravity; new in 5.0: CrimeStat, armistice zone, location, operator mode. |
| Combat | key | Decoys, noise, weapons ready, gimbals, boost reserves. |
| Flight Assist | key | Coupled, speed limiter, G-safe, ESP, proximity assist: ON / STANDBY / OFF. |
| Ship Ops | key | Ship, engine, shield and weapons power on/off/toggle, flight ready, landing gear, VTOL and transform, doors and door locks, docking ports, landing / hangar request (ATC), loading area request, docking request, hail, lights, night vision, eject and self-destruct (press twice). |
| Modes & HUD | key | Seat modes, operator mode, NAV / SCM, quantum drive engage, remote turrets, every flight assist (on, off, toggle), speed limit +/- (hold), throttle mode, G-meter reset, gimbals, staggered fire, weapon PIP settings, radar ping and scan (held while the key is held), scan focus, mobiGlas, starmap, visor wipe, advanced HUD, VR and head tracking, FOIP. |
| Industrial | key | Mining modules, laser type, jettison cargo, salvage focus, modifiers, beam spacing and gimbal, ship tractor distance. |
| On Foot & Social | key | Flashlight, helmet on/off, personal inventory and all 34 emotes. |
| Flight Instrument | dial | Turn to change instrument; press to switch m/s and km/h. |

Pick what a key shows in its settings panel. The icon, colors and flashing follow the item
automatically.

### Alarm sound (Pilot Vital keys)

Each Pilot Vital key can play a sound when its value turns critical (red), for example Health at or below
its critical level. In the key's settings, under **Alarm sound**, pick **Built-in alarm** (an original tone
included with SeatDeck) or **My sound file** and enter the full path of a `.wav` or `.mp3` file; set the
volume and use **Test sound**. It plays once each time the value becomes critical and again only after it
recovers and drops again. To alarm at 0 (for example when downed), set *Critical at or below* to 0.
Sounds play on the PC's default audio device. `.wav` files (including the built-in alarm) play instantly
through SeatDeck's running key helper with Windows' built-in sound player; `.mp3` and other formats start a
separate player (Windows Media Foundation, or the Windows Media Player component), so they take about a
second. Each playback is logged (`sound: ...` lines).

### Voice calls

Each key lists the calls it can make under **Voice calls** in its settings, all off by default. Tick the ones you
want and use **Test voice**. For example: PLNT light "Power plant offline"; fuel,
hull, shield level, health, oxygen, food and water at their warning and critical levels; "Power off"; "Medic needed"
when downed (Death counter key); "Quantum travel complete" (Quantum key). SeatDeck doesn't repeat what the game
already says itself (shields, missile lock, proximity, hits). The alarm sounds on Pilot Vital keys are separate and
unchanged.

Calls are for things that happen to the ship, not for what you just did:
- nothing is said for 6 s after a SeatDeck key or dashboard button sends a game command;
- no system calls ("Power plant offline" and the like) while quantum travel spools, aligns, travels or cools down, and 6 s after;
- nothing for 5 s after taking or leaving a seat, spawning or respawning;
- a change must last 1.5 s (systems and levels) before it's called, so flicker and the steps of a power-down stay quiet,
  and a whole-ship power-down is one "Power off" (if ticked), not each system;
- each call speaks once per change.
The game doesn't say why something changed, so turning a system off with your own in-game keybind can still be called.
A key only calls while it's on the Stream Deck's current page.

**Choose where voice calls play:** in the Stream Deck app click the **Telemetry Link** key, pick the device under
**Play on**, then press **Test voice**. The same settings are on the main page (http://127.0.0.1:2943/, **Voice calls**);
changing either changes both. Until you pick one, calls play on Windows' default device (in Wave Link: SYSTEM).

Voice, volume and output are in the **Telemetry Link** key's settings and on the main page: four voices (Kathleen, Ryan, LibriTTS 3,
LibriTTS 20), and **Play on**: Windows' default playback device or any other one, such as a Wave Link channel (names as
Windows lists them, up to 31 letters). SeatDeck plays the clips itself through Windows (waveOut, compiled by Windows
PowerShell's own Add-Type in SeatDeck's sound helper); if that can't start, calls play on the default device.

**Landing calls** (Telemetry Link settings and the main page): heights on the way down (with the gear down: 1000, 500, 400, 300, 200,
100, 50, 40, 30, 20, 10, 5; default 500, 100, 50, 40, 30, 20, 10), approach alerts at the heights you list (for example
"3000, 2000"; each says its height for 10000, 7500, 5000, 4000, 3000, 2500, 2000, 1500, 1000, 750, 500, 400, 300, 200
and 100, otherwise "Approaching"; any gear position), SINK RATE (below 20 m, faster than a FIRM landing), CHECK GEAR
(descending through your height with the gear up; default 35 m) and the landing rating.
Choose who speaks them: **SeatDeck** (the same Play on output as the key calls; nothing else needed) or the **Web
dashboard** (needs the dashboard feed on and the page open), one or the other. The iCUE widget plays no page sound, so
it isn't offered. Over hills and buildings the height above ground can jump; a height passed in a jump isn't called, and
calls only re-arm after 2 s back above their height. The Web dashboard shows **CLICK FOR CALLS** in its header: click it once to allow sound (browsers block sound until a page is clicked)
and pick the output device; Chrome lists the device names after the page is allowed the microphone once (it's never
used).

### Alert defaults (change per key)

| Item | Warn | Critical |
|---|---|---|
| Health | 60% | 30% |
| Oxygen | 50% | 20% |
| Hunger, Thirst | 30% | 10% |
| Body temperature | ≤36 °C / ≥38 °C | ≤35 °C / ≥39 °C |
| Boost | 25% | game's "critical" flag |
| Decoys / Noise | 10 / 1 | 0 |
| Heart rate, outside temperature, gravity | off | off |

### Command keys

Ship Ops, Modes & HUD, Industrial and On Foot & Social each run one game action, picked in the key's
settings. The game decides which actions apps may run (`ListTriggerableActions`); combat actions are never
offered. SeatDeck lists every action on the game's list (Star Citizen 5.0.4 offers 191) and nothing else.

**Press confirmation.** When the game accepts a command, a bright comet runs once around the key's border in the
border's colour. WAIT, BLOCKED, NOT OFFERED and NO CHANGE show on the key instead when it doesn't go through.

**Known game-side quirks (5.0.4):** *Helmet on / off* takes the helmet off but the game doesn't put it back on (use a
Hotkey with your keybind); night vision can read ON in ships without it (Corsair); each landing request is a new one,
so pressing it after you have a hangar puts you back in the queue.

**Docking request vs. landing request:** *Docking request* is for docking ports (ship to ship or station docking
collars). To get a hangar or landing pad from ATC, use *Request landing / hangar (ATC)*.

**Not on the list** (power distribution / power triangle, shield faces, quick chat, camera views, horn and
more): the game doesn't let any app send these, so SeatDeck can't. Use Stream Deck's own **Hotkey** action
with your in-game keybind instead, see [Keys for commands the game doesn't offer](#keys-for-commands-the-game-doesnt-offer).
A key that still has one of the removed commands shows **NOT OFFERED** and does nothing.

- **Blue** key: the game offers this action. **Grey**: it doesn't. **ACTIONS OFF**: turn on Game Telemetry
  Actions in the game's options.
- In the settings dropdown, ● marks actions the game offers and ○ those it doesn't. **More game actions**
  lists anything a game update adds that SeatDeck doesn't list by name yet.
- Holdable actions (radar ping, scan, ...): a quick tap is a tap; hold the key longer and the game holds the
  action for that long (sent when you let go, up to 10 seconds).
- Eject, emergency exit and self-destruct are red and need a second press within 2 seconds.
- An action runs only when you press a key or tap a dashboard button, never by itself.

After a press the key shows a checkmark, or briefly: **NOT HERE** (not available where you are, e.g. a ship
action on foot), **BLOCKED** (the game blocks it right now, e.g. in a menu), **WAIT** (pressed too often),
**NOT OFFERED** (the game doesn't let apps send it), **NO LINK** or **ERROR**. Ship-system keys also show
**NO CHANGE** when telemetry didn't confirm the change. Untick **"Pressing sends the game command"** on a
status key to make it display-only.

### Keys for commands the game doesn't offer

Star Citizen only lets apps run the actions on its list. For anything else, such as weapons power +1 /
max, use Stream Deck's built-in **Hotkey** action with your in-game keybind. It presses the keys you choose,
the same as pressing them on your keyboard. This is Stream Deck's own feature, not SeatDeck, and needs nothing
else installed.

1. In Star Citizen: **Options → Keybindings**, find the command (for power distribution, search for "power")
   and note its keyboard key. Bind one if it has none.
2. In the Stream Deck app: **System → Hotkey**, drag it onto a key, click the **Hotkey** box and press that
   key (with Shift / Ctrl / Alt if the bind uses them).
3. Press and hold on one key (for example +1 on a press, max when held): right-click a key → **Create Key
   Logic Action** (Stream Deck 7.0 or newer). Put a Hotkey in **Press** and another in **Press and hold**
   (Key Logic also has **Double press**).

Hotkeys only reach the game while its window is in front, and they follow your keybinds: if you change a bind
in the game, change the Hotkey too. A Hotkey key shows no live status.

### Dashboard feed (optional)

Off by default. Tick **Share live data with local dashboards and OBS overlays** in the Telemetry Link key's settings
and SeatDeck serves its local pages and live data (WebSocket at `ws://127.0.0.1:2943/ws`) on this PC only. Only pages
SeatDeck itself serves can read it.

### Idle when the game isn't running

The dashboard, iCUE widget and OBS widgets go idle 5 seconds after the telemetry link stops being live: the game
closed, telemetry turned off, not spawned yet, or SeatDeck not running. Idle pages stop all drawing and hide their
panels. The dashboard and iCUE widget show one line saying what they're waiting for; OBS widgets go blank
(transparent), after showing that line for their first 20 seconds so a newly added source doesn't look broken
(`&idle=show` keeps the line). They wake as soon as the link is live again. Open pages then use next to no CPU or GPU; the browser,
iCUE or OBS still holds the page in memory. Add `&awake` to a page address to keep it drawing (for testing).

### Dashboard page

With the dashboard feed on, **http://127.0.0.1:2943/dashboard.html** shows every widget on one page for a
second monitor or touchscreen. It rearranges itself for wide strips (e.g. 2560×720), normal monitors and
portrait screens; press F11 in the browser for full screen. It uses SeatDeck's own styling only.

**Choose what it shows** on the main page, **http://127.0.0.1:2943/**: tick panels, order them, and size each
one (S normal, M larger, L largest, or Wide for a row of its own), then **Save to SeatDeck**. All panels share one
scale, as large as the screen allows, so they shrink together as you add more; charts and bars stretch to fill their
row. The header shows which output and layout a window is on (e.g. WEB · NORMAL). Layouts are kept in `%APPDATA%\SeatDeck\dashboard.json` (they
survive reinstalls) and every open dashboard reloads with it. **Back to the default layout** restores the standard page.

**Your own pages.** Put your own HTML (for example a personal Xeneon Edge page) in `%APPDATA%\SeatDeck\pages` and
open `http://127.0.0.1:2943/my/` (or `/my/<file>`). Only pages served by SeatDeck itself (ports 2943/2944) may read the
live data; pages opened from a file or from other sites or ports can't.

**Web and iCUE.** Tick *I use the iCUE web widget* on the main page to give iCUE its own layouts and themes
(Output tabs; *Copy Web layouts to iCUE* to start from the Web set). Chrome uses `/dashboard.html`; iCUE uses
`https://localhost:2944/dashboard.html?profile=icue`.

**Mode layouts.** Each output has a Normal layout plus optional Mining, Salvage and Combat layouts. Mining and Salvage
start on (copies of Normal); Combat is off until you tick it. Each is either *Automatic* (follows the game's operator
mode: mining, salvage, or combat/turret/missile, back to Normal 5 s after) or *Tap only* (the Page controls LAYOUT
button: Auto, Normal, then each mode layout). Each layout has its own panels, touch buttons and themes.

**Clock.** The dashboard header shows this PC's time to the left of LIVE, in Windows' own 12 / 24-hour format
(Web and iCUE). Add `&clock=0` to the address to hide it.

**Touch buttons.** Add a *Touch buttons* panel (up to 12 game actions each, several panels allowed). A tap runs one
action, the same official game actions as the command keys; holding a holdable action holds it; self-destruct,
eject and emergency exit need a second tap within 2 s; sliding off a button cancels it. Night vision buttons show
ON or OFF and light up while it is on (the cockpit, or the turret in a turret seat). A *Page controls* panel adds
Reset session stats (tap twice), Theme (Auto / Main / Second), Layout and Full screen. Tapping the iCUE widget does not take
focus from the game.

**Ship View key and Ship status panel.** The ship you're in with live shield arcs per face (front, right, back,
left; green/amber/red), hull health and a red frame or flashing warning on HIT/MISSILE/PROXIMITY. If you downloaded
ship pictures (below), your ship's own top view sits in the middle; otherwise a plain outline. Key options: picture
only, name, turn picture (default nose up; FleetYards top views face left); dashboard/OBS widget `shipstatus` (`&rot=0|90|180|270`, default 90). Key pictures are converted to small PNGs on first use.

**Performance and Connection panels.** With *Debug Info* on in the game's options (Comms, FOIP, VR & Head Tracking),
the game adds debug data to the telemetry. Dashboard/OBS widgets `perf` (FPS with chart, frame/main/render/GPU ms,
VRAM used/budget) and `connection` (ping with chart, packet loss, data in/out, server FPS, server frame times, hitches,
shard). Without Debug Info they say how to turn it on.

**Death counter.** Counts your deaths (GAME_EVENT_TYPE_ACTOR_DEAD) and, separately, downs (..._DOWNED), kept in
`%APPDATA%\SeatDeck\deaths.json` across restarts. Resets only when you reset it (press the key twice, or RESET twice on
the dashboard panel) or after the game has been closed for the chosen time (Telemetry Link settings → *Death counter
reset*: 15 min to 24 h, default 1 h, or never). Pilot Vital key item *Death counter* (option: also show downs);
dashboard/OBS widgets `deaths` (deaths and downs) and `deaths-only`. An instant death (backspace, explosion) sends
"downed" a moment before "dead"; SeatDeck counts it only as a death. The game occasionally doesn't report being downed,
so the downs count can be low: SeatDeck can only count what the game sends. Every one-off game event (spawn, seat,
downed, dead) is written to the plugin log, for checking a missed count.

**Ship details (FleetYards.net).** Opt-in (Telemetry Link settings → *Ship details*). SeatDeck downloads
FleetYards.net's public list of every ship (no key; so FleetYards never learns which ship you fly), keeps it in
`%APPDATA%\SeatDeck\fleetyards` and refreshes it weekly. Nothing from the game is sent. Adds key items (model,
maker, role, crew, cargo, SCM/max speed) and a *Ship details* panel for the dashboard and OBS. On the main page,
*Download ship pictures for my own use* saves every ship's top view onto your PC (none come with SeatDeck; ship
renders belong to Cloud Imperium, FleetYards allows them for private, non-commercial use). Not affiliated with
FleetYards.net.

**My hangar (Sign in with FleetYards).** Optional. On the main page, *Sign in with FleetYards* opens FleetYards'
own sign-in page; SeatDeck asks only to **read** your profile, hangar and fleets (scopes `public profile:read
hangar:read fleet:read`) and never sees your password. It reads your hangar once at sign-in and again only when you press *Update my hangar now*
(no automatic checks), keeps it in
`%APPDATA%\SeatDeck\fleetyards` and matches it to the ship you're in **on your PC**: nothing from the game is ever
sent to FleetYards. Adds key items *My ship's name* and *My hangar size*, a *My hangar* panel for the dashboard and
OBS, and an "in your hangar" line on the *Ship details* panel. *Sign out* deletes the sign-in and the copy on your
PC. Needs the dashboard feed on (the sign-in returns to `http://127.0.0.1:2943/fleetyards/callback`).

**Look: Mk II or Classic.** *Mk II* (new in 0.28, the default) has framed panels, segmented bars,
one big number per item with a plain-language line ("Eat soon", "Drink soon"), and digits that keep their width so
changing numbers don't jitter. *Classic* is the look up to 0.27: choose it per dashboard layout and separately for OBS
widgets (main page → Themes → *Look*), or add `&look=classic` (or `&look=mk2`) to any address. Mk II works with every theme; each theme brings its own frame, panel
title, background and number style, which you can change (*Frames*: notched corners, corner brackets, double line,
rounded, none; *Panel titles*: accent bar, solid band, tick strip, plain; *Background* (dashboard only): grid, scan lines, glow,
none; *Numbers*: solid, outlined). On an address: `&frame=`, `&head=`, `&bg=`, `&num=` with those values
(`notched|brackets|double|rounded|none`, `bar|inverted|ticks|plain`, `grid|scanlines|glow|none`, `solid|hollow`).

**On foot layout.** The dashboard can switch to an on-foot layout when you leave your seat (2 s after you stand up,
back 2 s after you sit down; a ground vehicle's seat counts, a chair doesn't) on the same address, so the iCUE widget on a
Xeneon Edge follows you. It's on by default,
also for layouts saved before 0.28: on foot shows *Suit vitals* (health, heart rate, body temperature), *Sustenance* (oxygen,
hunger, thirst), environment, location, contract and player; in a seat a *Vitals strip* stays on top of the flight
panels (with nothing saved). Change its panels or turn it off on the main page's **On foot** layout tab.
`&context=foot` or `&context=pilot` pins one; `&context=off` turns switching off on that address; `&toast=0` hides the short "ON FOOT" / "PILOT" banner.

**Panel style.** *Blended* (default) puts the dashboard panels on one surface split by thin lines, with no frame on
each panel; *Cards* shows them as separate boxes with the Mk II frames. Works in both looks.

**Themes.** Pick a theme for each dashboard layout and a separate one for OBS widgets, each with an optional second theme for
a situation: under fire (hit, missile or proximity warning, held 10 s), in combat mode or under fire (also guns /
missile operator mode), quantum travel, on foot, in a ground vehicle, on a gravlev, in a boat, armistice zone, or set
hours. Built in: MFD (default), Bureau, Bureau Dark, Vector, Command, Amber CRT, Blueprint, Kneeboard, Red Light, Glass, Hazard,
Neon, High Contrast, Phosphor (green terminal), Tactical (red-orange HUD; both made for Mk II) and Soundings (navy and cyan; all three new in 0.28). All are original designs with open-licence fonts (SIL OFL, see `overlay/fonts`). Add
`&theme=<id>` to any overlay or dashboard URL to force one. Stream Deck keys keep their current look for now.

**https (iCUE web widget).** iCUE opens only https pages. Tick **Also serve them at https://localhost:2944** in
the Telemetry Link settings; SeatDeck makes a self-signed certificate for `localhost`/`127.0.0.1` only (marked
"not a CA", so it can't vouch for other sites; key stays on this PC, in `%APPDATA%\SeatDeck\tls`) and Windows
asks once to add it to your user Trusted Root store. Then use **https://localhost:2944/dashboard.html?profile=icue**.
Unticking removes the certificate from Windows and deletes it.

### OBS overlays

With the dashboard feed on, open **http://127.0.0.1:2943/** in a browser to see every overlay widget
with a live preview and its URL. In OBS, add a **Browser** source, leave *Local file* unticked, paste
the URL and set the width and height shown.

Widgets get their data over a WebSocket (since 0.27), so there's no limit on how many SeatDeck widgets OBS shows at once
(with the old connection type browsers allowed only six; a seventh stayed blank). Existing sources keep working
unchanged. An address SeatDeck doesn't know shows **UNKNOWN WIDGET**: copy it again from the main page.

| Widget | URL `?w=` | Size |
|---|---|---|
| Warning lights (all 10 / systems / threats) | `lights`, `lights-system`, `lights-threat` | 1300×96, 920×96, 420×96 |
| Speed (with thrust %), altitude (above ground), G-load charts | `speed`, `altitude`, `gload` | 440×300 |
| Sea-level altitude chart (only near a planet) | `alt-sea` | 440×300 |
| Fuel (hydrogen, quantum, boost bars) | `fuel` | 440×220 |
| Hydrogen / quantum fuel charts | `fuel-h2`, `fuel-qt` | 440×300 |
| Thrust output chart (BOOSTING while boost is on) | `thrust` | 440×300 |
| Vertical speed / atmospheric density charts | `vsi`, `atmo` | 440×300 |
| Flight assists and HUD settings (every IFCS setting) | `ifcs` | 760×300 |
| Ship systems (every power switch, doors, locks, master mode, transformation, hull) | `systems` | 760×260 |
| Weapons (preset, each weapon powered/ready, weapon HUD settings) | `weapons` | 620×320 |
| Environment (outside temp, breathable, pressure, radiation, gravity, body temp, intoxication) | `environment` | 560×210 |
| Session (player name, on foot/EVA/seated, crew role, seat, game mode, menu) | `session` | 560×210 |
| Force feedback (stick shaker, recoil, axis resistance) | `ffb` | 440×300 |
| Pilot vitals | `vitals` | 520×180 |
| Suit vitals (health, heart rate, body temperature) | `suit` | 560×600 |
| Sustenance (oxygen, hunger, thirst) | `sustain` | 560×600 |
| Vitals strip (health, oxygen, hunger, thirst, heart rate) | `vitals-bar` | 1300×110 |
| Heart rate | `heart` | 440×200 |
| Ship and status | `ship` | 560×250 |
| Boost, guns and countermeasures | `combat` | 1100×110 |
| Event alerts (missile, hit, landed, gear, power, ...) | `alerts` | 760×170 |
| Landing rating (touchdown sink rate, best of session; belly landings and crashes too) | `landing` | 520×200 |
| Session stats (flight time, top speed, peak G, landings, hits, crashes, ...) | `stats` | 560×410 |
| Heading tape | `heading` | 900×90 |
| Speed / G-load gauges | `gauge-speed`, `gauge-g` | 300×300 |
| Scene director (switches OBS scenes) | `director` | 420×70 |

Backgrounds are transparent (no keying needed). Add `&bg=green` for a chroma-key background,
`&bg=dark` for a solid one, `&panel=0` to drop the panel behind the widget, or `&demo` for simulated data.
`&show=combat,landing,ship,foot` shows a widget only in those situations. Alerts take
`&events=missile,hit,landed,...`; stats take `&uec=1` to show aUEC earned. 

**Scene director** (switches OBS scenes by situation). The picker page has a setup card that builds the URL
from your scene names. Then in OBS:

1. Add a **Browser** source named *SeatDeck Director* to one of those scenes; leave *Local file* unticked,
   paste the URL, width 420, height 70.
2. Set **Page permissions** to **Advanced access to OBS (Change scenes, ...)**, then click **Refresh cache of current page**
   (OBS only applies a new permission after the page reloads).
3. Untick **Shutdown source when not visible** and **Refresh browser when scene becomes active**.
4. Add the same source to every other scene (Sources → + → Browser → **Add Existing**). It can be hidden
   with the eye icon and keeps working.

Situations: *On foot* (not seated), *Flying* (seated), *Landing* (gear down below 150 m radar altitude),
*Combat* (hit, missile or proximity warning in the last 20 s; wins over the others). It switches when a new
situation lasts 1.5 s, needs exact scene names, and leaves manual scene changes alone until the situation
changes again.

Landings are rated from the sink rate at touchdown (BUTTER, SMOOTH, FIRM, HARD, CALL A MEDIC). Telemetry Link
settings → *Landing rating*: **Normal** (default: under 1.5 / 3 / 5 / 8 m/s), **Strict** (1 / 2 / 3.5 / 6),
**Relaxed** (2 / 4 / 6 / 10), or **Custom** with four rising numbers in *Custom limits*, for example `1.5, 3, 5, 8`.
The sink rate is taken at the moment of contact (the first sudden stop in descent), not the approach. A landing
counts only after at least 3 s off the ground with some descent, so the gear settling (the game briefly saying
"not landed") doesn't add extra landings. Each landing's sink rate is written to the plugin log. Touching down with
the gear up gives BELLY LANDING or LITHOBRAKING; dying or being downed in flight (or leaving the seat at speed and
hitting 0 health) counts as an UNSCHEDULED DISASSEMBLY; leaving the seat at speed and surviving is a PUNCH OUT. Session stats and landings count from when the feed started; the picker
page has a **Reset session** button.

Overlays use SeatDeck's own styling and free fonts (Orbitron, Rajdhani, SIL Open Font License); no
Star Citizen artwork.

## What it touches

- **Reads** the telemetry stream on `127.0.0.1:2942`, sending the passphrase.
- **Reads** `<channel>\Game.log` (timestamp only, to pick the active channel) and
  `<channel>\user\client\0\Profiles\default\attributes.xml` (the telemetry passphrase and options).
- **Never** opens or queries the game process, never reads game memory, and never modifies game files.
- **Runs** game actions through CIG's `TriggerGameAction`, only when you press a key or tap a dashboard touch button
  (one action per tap, at most 5 taps a second, from pages on this PC only).
- **Listens** on `127.0.0.1:2943` only when the dashboard feed is turned on (data feed and OBS overlay pages; only
  pages SeatDeck serves can read it, and requests for any other host name are refused),
  and on `127.0.0.1:2944` (https) only when the https option is also on.
- **Downloads** FleetYards.net's public ship list (and, only if you click the button, ship pictures) when *Ship
  details* is on. No game data is sent; the request is the same for every user.
- **Reads your FleetYards account** (profile, hangar, fleets) from `api.fleetyards.net` only after you choose *Sign in
  with FleetYards*, using a read-only sign-in token kept in `%APPDATA%\SeatDeck\fleetyards`. No game data is sent.
- **Adds one certificate** (localhost only) to your Windows user certificate store, only when the https option is on
  and you confirm the Windows prompt; unticking removes it.
- **Plays sound** (alarms, voice calls) through one hidden Windows PowerShell helper it starts: Windows' sound player,
  plus a small waveOut player (C# source in `src/audio/winmm-player.ts`, compiled by PowerShell's Add-Type) for choosing
  the output device. Sound only; no keys, no other windows.
- **Writes** only inside the plugin's own folder (`cache\`, `logs\`) and `%APPDATA%\SeatDeck` (dashboard layouts,
  death counter, FleetYards cache, localhost certificate, your own pages).

## Data use and privacy

SeatDeck processes your game telemetry only on your PC, to draw your Stream Deck keys and, if you turn it on,
your own local dashboard and OBS pages. It sends nothing over the internet, keeps no history (the session
stats on the overlay pages reset when Stream Deck restarts), and does not collect, sell or share any data.
The passphrase is stored in Stream Deck's settings on your PC only if you paste one, and is never logged.

Support and privacy contact: lawnd4rt@lawnd4rt.space. Security problems: email the same address privately.

## Troubleshooting

| Telemetry Link shows | Meaning |
|---|---|
| SET FOLDER | Enter the Star Citizen folder in this key's settings. |
| NO GAME | Game not running. |
| TELEM OFF | Game running but Game Telemetry is off: Options > Comms, FOIP, VR & Head Tracking. |
| NO PASS | No passphrase found: turn Game Telemetry on once (the game makes one), or paste it in the settings. |
| BAD PASS | The game refused the passphrase. Remove a pasted one, or paste the one shown in the game's options. |
| WAIT | Too many wrong passphrases; the game refuses calls for a second. |
| SPAWN IN / LOADING | Connected; data starts once your character spawns. |
| NOT IN BUILD | This game build has no telemetry service. |

| OBS widget | What to do |
|---|---|
| Blank | Normal while the game isn't live (a waiting line shows for its first 20 s). Check the address on the main page, that OBS runs on the same PC as the game, and the source's width and height. |
| UNKNOWN WIDGET | The `?w=` name is wrong: copy the address from http://127.0.0.1:2943/. |
| Port in use (log) | Another program is using port 2943 or 2944: close it, then fully restart Stream Deck. |

Logs: `%APPDATA%\Elgato\StreamDeck\Plugins\com.lawnd4rt.seatdeck.sdPlugin\logs\`. Settings changes,
game actions and results, connection changes and one-off game events (spawn, seat, downed, dead) are logged.

After updating the plugin: a **full Stream Deck restart** (Quit from the tray icon) is needed when
actions or settings panels changed; otherwise the installer's automatic plugin restart is enough.

## Development

```
npm install
npm run build                          # bin/plugin.js
npx streamdeck dev                     # once: developer mode
npx streamdeck link com.lawnd4rt.seatdeck.sdPlugin
npx streamdeck restart com.lawnd4rt.seatdeck
npx streamdeck pack com.lawnd4rt.seatdeck.sdPlugin --output dist   # installer
```

| Path | Purpose |
|---|---|
| `src/telemetry/` | gRPC connection, passphrase, game actions, game folder / channel detection |
| `src/data/catalog.ts` | Every item: field paths, states, alert options, game commands |
| `src/audio/wav-helper.ts` | Small PowerShell helper that plays `.wav` alarms instantly (sound only) |
| `com.lawnd4rt.seatdeck.sdPlugin/proto/` | CIG's telemetry protocol files (Star Citizen SDK 5.0.4), with their licence |
| `src/actions/` | Stream Deck actions |
| `src/ui/` | MFD key renderer and icons |
| `com.lawnd4rt.seatdeck.sdPlugin/ui/group.html` | Settings panel, generated from the catalog |

The protocol comes from CIG's published proto files (`proto/`, unchanged). To update for a new game
release, download its SDK from https://developers.robertsspaceindustries.com/sc/sdk/ and replace them.

## License

SeatDeck is **source-available, not open source**: © 2026 LawnD4rt, under the
[PolyForm Strict License 1.0.0](LICENSE). In plain words:

- You may **use** SeatDeck for free and **read** its source.
- You may **not** change it, publish modified versions, redistribute it, or reuse its code in other projects.
- To get SeatDeck, download it from this repository's Releases.

Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md). Third-party parts keep their own
licences (listed in [LICENSE](LICENSE) and `THIRD-PARTY-NOTICES.txt`). The files in `com.lawnd4rt.seatdeck.sdPlugin/proto/`
are Cloud Imperium Games' and are licensed under the Star Citizen Developer Terms and Licence (included there).
SeatDeck follows those terms: it is free, uses only the interfaces RSI designates for third-party use, runs actions
only on a key press or tap, and keeps telemetry on your PC.

## Disclaimer

SeatDeck is an independent project and is neither endorsed nor supported by RSI or Cloud Imperium Games. Star Citizen®, Squadron 42®, Roberts Space Industries® and Cloud Imperium® are registered trademarks of Cloud Imperium Rights LLC.

## Credits

- **[FleetYards.net](https://fleetyards.net)**: ship names, manufacturers, roles, specs and pictures for the optional
  *Ship details*, from their public API. Thank you! Ship pictures are downloaded by each user from FleetYards and are
  never included in SeatDeck; ship renders belong to Cloud Imperium Games.
- Telemetry protocol and documentation: Star Citizen SDK by Cloud Imperium Games (Star Citizen Developer Terms and Licence).
- Elgato Stream Deck SDK (`@elgato/streamdeck`, MIT) and `sdpi-components`.
- Fonts (SIL Open Font License), node-forge, jSquash WebP decoder and pngjs: see `THIRD-PARTY-NOTICES.txt`.
- Voice clips made with [Piper](https://github.com/rhasspy/piper): Kathleen (CC0), LibriTTS (CC BY 4.0), Ryan
  (CC BY-NC-SA 4.0); see `THIRD-PARTY-NOTICES.txt`.

## Support

SeatDeck is free and always will be. If you'd like to help with development, you can support LawnD4rt on
[Patreon](https://www.patreon.com/cw/LawnD4rt) or [buy a coffee](https://buymeacoffee.com/lawnd4rt).

[![Patreon](https://img.shields.io/badge/Patreon-F96854?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/cw/LawnD4rt) [![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/lawnd4rt)

Donations go to LawnD4rt, the developer of SeatDeck. They are voluntary and get you nothing extra: no early access,
no priority support, no special features. Roberts Space Industries and Cloud Imperium Games neither collect nor
endorse these donations.

## Getting help

- **Bugs and ideas:** [open an issue](https://github.com/LawnD4rt/seatdeck/issues/new/choose) (the form asks for
  your SeatDeck, Stream Deck and game versions).
- **Questions:** [Discussions](https://github.com/LawnD4rt/seatdeck/discussions).
- **Security problems:** see [SECURITY.md](SECURITY.md); please don't post them publicly.

## Making themes

See [docs/THEME-GUIDE.md](docs/THEME-GUIDE.md): the variables, rules and steps for adding a theme, a prompt you can give to an AI tool, and screenshots of every built-in theme. [docs/themes/theme-template.css](docs/themes/theme-template.css) is a blank theme to start from; [docs/themes/index.html](docs/themes/index.html) is an offline gallery.
