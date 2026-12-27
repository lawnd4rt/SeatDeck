# Changelog

All notable changes to SeatDeck. Versions follow `0.x.y` during the public beta.

## 0.29.5 (beta)

- "Check gear" voice call said more clearly (it sounded like "Chev gear"), all four voices

## 0.29.4 (beta)

- Key press confirmation: a bright comet runs once around the key's border in the colour the key had when pressed (green, blue or yellow), instead of Stream Deck's green check (command keys and status keys that send a command)

## 0.29.3 (beta)

- Dashboard header shows this PC's time to the left of LIVE (Web and iCUE; Windows' 12 / 24-hour format; `&clock=0` hides it)
- Command keys list every action the game offers apps (191 in Star Citizen 5.0.4), with names: request landing / hangar (ATC), request loading area, landing gear up / down, VTOL and transform, NAV / SCM, quantum drive engage, remote turrets, every flight assist on / off / toggle, speed limit +/-, throttle mode, G-meter reset, gimbals, staggered fire, weapon PIP settings, advanced HUD, VR and head tracking, FOIP, personal inventory
- "Request landing / docking" renamed "Docking request (docking ports)"; it never asked ATC for a hangar. Use "Request landing / hangar (ATC)" for that
- Thrust output: THRUST % on the Speed panel, and a new Thrust output panel / OBS widget (`thrust`) with a BOOSTING line
- Vehicle panel shows GROUND, GRAVLEV or BOAT when you're not in a spaceship; makers SeatDeck doesn't know show the game's own name
- Dashboard leaves out the Quantum and Quantum fuel panels in ground vehicles, gravlevs and boats
- Second theme can switch in a ground vehicle, on a gravlev or in a boat
- Night vision touch buttons show ON / OFF and light up while it's on (cockpit, or turret in a turret seat)
- GEAR, VTOL and TRANSFORM keys: UP now shows green (was grey); DOWN stays green

## 0.29.2 (beta)

- **On foot layout now switches off in ground vehicles.** The game sends no vehicle data for ground vehicles (Spartan,
  checked 22 Dec), only that you're seated, so the dashboard, OBS `&show=`, the scene director and "On foot" themes
  stayed on foot. Any real seat now counts as seated; chairs still read as on foot. The Vehicle and Ship panels name the
  ground vehicle from its seat (e.g. SPARTAN, ANVIL · DRIVER · NO VEHICLE DATA) instead of ON FOOT. Speed, fuel and
  lights stay blank in ground vehicles until the game sends them (reported to CIG).
- User Guide: ground vehicles under *Readings worth knowing*.

## 0.29.1 (beta)

- **Voice calls, all off by default.** Keys can speak when something happens to the ship: "Power plant
  offline", "Quantum drive offline", "Radar offline", "Power off", fuel, quantum fuel, hull, shield level, health, oxygen, food and
  water at their warning and critical levels, "Medic needed" when downed, "Quantum travel complete". Tick them under
  **Voice calls** in each key's settings. No calls for what you just did: quiet for 6 s after a SeatDeck key or
  dashboard button sends a command, during quantum travel, and after a seat change. SeatDeck's own recorded voices
  (Kathleen, Ryan, LibriTTS 3, LibriTTS 20, made with Piper); voice, volume and output device (any Windows playback
  device, Wave Link channels included) in the Telemetry Link settings and on the main page. Nothing else to install.
  No calls for what the game already says (shields, missile lock, proximity, hits). Alarm sounds are unchanged.
- **Landing calls**, spoken by SeatDeck (same output as key calls) or by the Web dashboard: heights on the way down with the gear down,
  approach alerts at the heights you list (e.g. "3000, 2000"; each says its height), SINK RATE, CHECK GEAR at your
  height (default 35 m) and the landing rating. Heights passed in a terrain jump aren't called. The dashboard picks the output device.
- **Height above ground is cleaned up** everywhere (keys, dial, dashboard, OBS, landing rating): blank in space instead
  of a huge number, never below 0, a single bad frame held, the game's 5-20 s jumps to sea-level height over high
  ground bridged, and the parked reading of each ship taken off so a parked ship reads 0.
- **Countermeasures in gunner and turret seats show "—"** instead of 0 and a red EMPTY (the game doesn't send them there).
- **Health reads like the game after an injury**: the game lowers the health maximum too, so SeatDeck showed 100% while
  the game showed 95%. Health is now on a fixed scale of 100 (keys, dashboard, OBS, voice calls).
- Sound helper: file paths and device names with accents or other languages now work (alarm sounds too).
- **A missed downed event is counted from health**: if health reaches 0 and the game sends neither a downed nor a dead
  event within 2.5 s, the death counter counts a down.
- **Scene director shows its status inside OBS** for its first 30 s and whenever something is wrong: missing
  permission, a scene name OBS doesn't have, or OBS not switching. `&status=show` keeps it on, `&status=hide` turns it off.
- Setup steps now say to click *Refresh cache of current page* after setting Page permissions.
- **User Guide updated** for 0.28 and 0.29: voice calls (with *Choose where voice calls play* up front), Mk II look, on foot
  layout, dashboard sizes and screen preview, new panels and themes, scene director status, and keys for commands the game
  doesn't offer.
- **Only commands the game lets apps send.** Command keys list only actions on Star Citizen's list for apps (5.0.4
  offers 191). Removed, because the game refuses them from any app: power distribution (+1 / -1 / max / min / reset),
  power and cooler throttle, shield faces, horn, docking camera, running and cabin lights, missile mode, quantum / scan /
  industrial mode toggles, scan and contact paging, AR markers, interaction cursor, camera views, freelook, look behind,
  chat, contacts, invites, quick chat, mining power -, salvage head and beam on/off, hand tractor, helmet to hip, visor
  modes, eat / drink, third person, call for revive, body marker, hand signals, and pressing Decoy / Noise keys (they still
  show the count). A key set up with a removed command shows **NOT OFFERED** and does nothing. The game's refusal now
  reads **NOT OFFERED** instead of NOT IN GAME.
- New in the README and User Guide: **Keys for commands the game doesn't offer**, using Stream Deck's own Hotkey action
  with your keybind, and Key Logic for press / hold on one key.

## 0.28.2 (beta)

- **Fix: engines off no longer shows Weapons, Shields and Coolers as OFF** on ships that never light RADR (Ironclad).
  The ship now counts as powered while RADR, ENG or SHLD is lit.
- **Fix: the DOORS key opens as well as closes.** Some ships (Ironclad) report their doors as open even when shut, so the
  game's own toggle only closed them. SeatDeck now sends *Open all doors* and *Close all doors* alternately.
- Removed the old SC Deck upgrade notes and data-folder copy.

## 0.28.1 (beta)

- **New look: Mk II.** Framed panels, segmented bars, one big number per item with a plain-language line, and
  numbers that keep their width so they don't jitter. Mk II is the new default; *Classic* (unchanged) can be chosen
  per dashboard layout and for OBS widgets on the main page, or with `&look=classic` on any address. Works with every theme; frames,
  panel titles, background and number style follow the theme or your choice.
- **On foot layout on the same address.** The dashboard switches to on-foot panels 2 s after you leave your seat and
  back 2 s after you sit down, so the Xeneon Edge / iCUE widget follows you. On by default, also for saved layouts;
  change or turn it off on the new **On foot** layout tab. `&context=foot|pilot` pins one.
- **New panels:** *Suit vitals* (`suit`), *Sustenance* (`sustain`), *Vitals strip* (`vitals-bar`) and *Vitals,
  numbers only* (`vitals-num`: health, hunger and thirst as big numbers, no bars), for the dashboard and OBS, in both looks.
- **Panel icons.** Mk II panel titles get a matching line icon (from Lucide, ISC licence). *Panel icons: On / Off* on
  the main page, or `&icons=on|off`.
- **Panels no longer stretch into empty space.** Charts, warning lights and buttons still grow to fill a row; other
  panels only grow wider and sit centred at the height they need.
- **New themes:** Phosphor (green terminal), Tactical (red-orange HUD) and Soundings (navy and cyan).
- **Tall portrait screens** (e.g. a 1440×2560 monitor turned on its side) get their own built-in layouts; in a seat they
  also show session stats and quantum travel.
- Outside the Persistent Universe (Arena Commander) the game sends no hunger or thirst; the panels now say so instead
  of showing dashes.
- The Mk II settings' *Theme default* now names what the theme uses, e.g. *Theme default (Solid band)*.
- **Dashboard layouts size panels consistently.** All panels share one scale, as large as the screen allows: S is
  normal, M larger, L largest, and Wide takes a row of its own at only the height it needs. Adding a panel shrinks them
  all evenly; charts and bars stretch to fill their row. Before, an S panel could be huge or tiny, L could come out
  smaller than S, and a Wide row could take most of a Xeneon Edge.
- The dashboard header shows which output and layout a window is showing (e.g. *WEB · NORMAL*, *ICUE · ON FOOT*); the
  main page's button says which dashboard it opens.
- **Panel style** (Blended: one surface with no frame on each panel, or Cards) works in Mk II too; new **Rounded**
  frame style for soft corners (the Soundings theme's default).
- **Main page preview at your screen's real size:** pick Xeneon Edge (2560×720), portrait monitor (1440×2560) or a
  16:9 monitor; the preview renders at that size, scaled down, and shows changes before you save.
- **Landing rating:** extra BUTTER landings at 0.0 m/s no longer count. As the gear settles the game briefly reports
  "not landed"; a landing (and a takeoff) now needs at least 3 s off the ground, and a landing some descent. Ignored
  ones are noted in the plugin log.

## 0.27.1 (beta)

- **Landing rating fixed.** It used the fastest descent in the 2.5 seconds before the game said "landed", which caught
  the approach, so good landings came out HARD or CALL A MEDIC. It now finds the moment of contact (the first sudden
  stop in descent) and uses the sink rate just before it.
- **New limits from real landings:** Normal is now BUTTER under 1.5 m/s, SMOOTH under 3, FIRM under 5, HARD under 8;
  Strict 1 / 2 / 3.5 / 6; Relaxed 2 / 4 / 6 / 10. Custom is unchanged.
- Each landing's sink rate and a short descent trace are written to the plugin log.

## 0.27.0 (beta)

- **OBS: no more six-widget limit.** Widgets and the dashboard now get live data over a WebSocket. With the old
  connection type browsers (and OBS) allowed only six at once, so a seventh widget stayed blank. Existing OBS sources
  keep working unchanged.
- **Death counter:** an instant death (backspace, explosion) no longer also counts as a down. Every one-off game event
  (spawn, seat, downed, dead) is written to the plugin log, for checking a missed count. The game occasionally doesn't
  report being downed; SeatDeck can only count what it sends.
- **Landing rating is less strict**, with a setting: Telemetry Link → *Landing rating*: Normal (new default: BUTTER
  under 1 m/s, SMOOTH under 2, FIRM under 3.5, HARD under 6), Strict (the old limits), Relaxed, or Custom.
- **OBS widgets** show what they're waiting for during their first 20 seconds instead of staying blank (`&idle=show`
  keeps it). A mistyped widget address shows **UNKNOWN WIDGET** instead of the warning lights.
- **Health, oxygen, hunger and thirst now match the game**: percentages are rounded down like the game shows them
  (99.7 is 99%, not 100%).
- **Docs:** Quick start at the top of the README and User Guide; Sign in with FleetYards in the guide.

## 0.26.0 (beta)

- **Sign in with FleetYards** (optional, main page): SeatDeck reads your own FleetYards profile, hangar and fleets
  (read-only) and matches your hangar to the ship you're in on your PC. Nothing from the game is sent to FleetYards.
  It reads your hangar at sign-in and then only when you press *Update my hangar now*; no automatic checks.
- New key items: **My ship's name** (the name you gave it, flagship or loaner) and **My hangar size**.
- New dashboard/OBS panel **My hangar** (`hangar`): account, ships, fleets, wishlist, flagship, and the ship you're
  flying. The *Ship details* panel shows "in your hangar" with your ship's name.
- *Sign out* deletes the sign-in and the hangar copy from your PC.

## 0.25.1 (beta)

- **New SeatDeck icon**: the dart-in-hexagon mark as the plugin icon, and a white version for the Stream Deck
  action list.
- Support links: Patreon and Buy Me a Coffee in the README and the repository's Sponsor button.
- Release announcements can go to more than one Discord channel.

## 0.25.0 (beta), first public release

SC Deck is now **SeatDeck**.

- **New name, new plugin ID** (`com.lawnd4rt.seatdeck`). Uninstall SC Deck first: both use the same local ports.
  Keys need to be placed again and the Telemetry Link settings entered again.
- **Your data carries over**: dashboard layouts, death counter, FleetYards pictures and the localhost certificate are
  copied from `%APPDATA%\SC Deck` to `%APPDATA%\SeatDeck` on first start.
- **No keystroke code**: the small Windows helper now only plays alarm sounds. Every game action goes through the
  game's own `TriggerGameAction`.
- New licence: PolyForm Strict 1.0.0 (free to use, source visible; no modified versions or redistribution).
- Docs: the SeatDeck User Guide (was the Tester Guide), the Theme Guide and the theme gallery.

### Carried over from SC Deck 0.16–0.24

- Star Citizen 5.0 telemetry: status keys, command keys, Flight Instrument dial, Ship View key.
- Every telemetry field available as a key, dial mode, dashboard panel or OBS widget: fuel (hydrogen, quantum),
  every flight assist and HUD setting, every power switch, doors and locks, master mode, weapons, environment,
  session, force feedback and more.
- Dashboard and iCUE (Xeneon Edge) layouts, separate per output, with automatic mining, salvage and combat layouts.
- 13 themes, blended or card style, second theme by situation.
- Death counter, Performance and Connection panels (game Debug Info), FleetYards ship details and pictures.
- Pages go idle when the game isn't sending telemetry.
