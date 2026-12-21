# SeatDeck Theme Design Guide

How to design and add a theme for SeatDeck's dashboard, Xeneon Edge (iCUE) widget and OBS widgets. This file is written so it can be handed, as is, to a person or to an AI tool that generates themes.

> SeatDeck is an independent project and is neither endorsed nor supported by RSI or Cloud Imperium Games.

---

## 1. What a theme is

A theme is **one CSS rule block** in `com.lawnd4rt.seatdeck.sdPlugin/overlay/themes.css`. It sets a fixed list of CSS variables, plus, if needed, a few small extra rules scoped to the theme. It also has **one entry** in the theme list in `overlay/overlay.js`.

- The page applies a theme by setting `data-theme="<id>"` on `<html>`. The default theme (MFD) has no attribute. Its values are the `:root` block in `overlay/overlay.css`.
- Every widget (lights, charts, pills, bars, gauges, touch buttons, ship view) reads only these variables. **A theme never changes HTML or JavaScript.**
- Themes apply to the web outputs only: the dashboard (`dashboard.html`), the iCUE/Xeneon Edge widget (the same page with `?profile=icue`) and OBS widgets (`overlay.html?w=…`). **Stream Deck keys do not use themes.** Their colours are fixed in `src/ui/mfd.ts`.

## 2. Hard rules

1. **Original design only.** Don't use game, studio or franchise artwork, logos, ship renders, HUD replicas, trade dress, or names taken from Star Citizen or any other IP. Describe a mood ("bridge console", "amber CRT") and never name a real product as the source.
2. **Fonts: only SIL Open Font License (OFL) fonts, bundled locally** in `overlay/fonts/` as `.woff2`, with their `OFL-<name>.txt` licence file. Never load from Google Fonts or any CDN: the pages must work offline and make no outside requests.
3. **No images or remote URLs.** Decoration comes from CSS only (gradients, borders, shadows, `repeating-linear-gradient`). Don't use `url()` except for a local font in `@font-face`.
4. **Status colours must mean the same thing in every theme:**
   - `--ok`: good, on, ready (green family)
   - `--warn`: caution, standby, low (amber or yellow family)
   - `--bad`: danger, critical, hit (red family)
   - `--info`: neutral live value (blue or cyan family, or the theme's accent)
   - `--off`: unpowered or no data (desaturated)
   - `--idle`: an inactive lamp's fill (very dark or very faint)

   A single-hue theme (Amber CRT, Red Light) may shift every colour into one hue. It must then separate the states by brightness instead: `--bad` brightest, `--ok` and `--info` medium, `--off` and `--idle` dark. Flashing also marks critical states. In any other theme `--bad` must be clearly distinct from `--ok`, with `--warn` between them.
5. **Readability.** `--text` on `--panel-bg` should reach at least 4.5:1 contrast, and `--dim` at least 3:1. Values must stay readable at a distance on a 2560×720 Xeneon Edge and on a 1080p OBS scene.
6. **Theme id:** lowercase letters, digits and hyphens, starting with a letter, 31 characters at most (`^[a-z][a-z0-9-]{0,30}$`). The server rejects anything else.

## 3. Variables (all required)

Set every variable below. A missing variable falls back to the MFD default, and the result can look broken: for example dark MFD panels behind a light theme's dark text.

### Status colours (hex)
| Variable | Used for |
|---|---|
| `--ok` | on/good lamps, healthy bars, landed, ready |
| `--warn` | caution lamps, low fuel, standby, spooling |
| `--bad` | faults, hit/missile/proximity, critical levels |
| `--off` | no data, unpowered, disabled |
| `--info` | neutral live values, charts with no state |
| `--idle` | idle lamp fill |
| `--text` | main text and big numbers |
| `--dim` | panel titles, labels, units |

### Lines and surfaces
| Variable | Example | Used for |
|---|---|---|
| `--line` | `rgba(120,190,240,.28)` | panel borders, stat dividers |
| `--grid` | `rgba(120,190,240,.14)` | chart grid lines, dividers between blended panels |
| `--track` | `rgba(255,255,255,.1)` | empty part of progress bars |
| `--panel-bg` | `rgba(6,14,22,.72)` | panel background (keep some transparency for OBS) |
| `--panel-border` | `1px` | panel border width (`0px` for none) |
| `--panel-shadow` | `none` | any `box-shadow`, including inset accents |
| `--panel-blur` | `none` | `backdrop-filter`, e.g. `blur(12px)` |
| `--radius` | `14px` | panel corner radius |
| `--page-bg` | gradient or colour | dashboard page background behind the panels |

### Chips (lamps, pills, touch buttons)
| Variable | Example | Used for |
|---|---|---|
| `--chip-bg` | `rgba(0,0,0,.35)` | chip fill |
| `--chip-solid` | `rgba(5,10,15,.85)` | opaque fill drawn on canvas/SVG (heading tape box, ship view hull label) |
| `--chip-radius` | `9px` | chip corners |
| `--chip-border` | `2px` | chip border width; the border takes the state colour (`currentColor`) |
| `--lamp-glow` | `inset 0 0 18px -6px currentColor, 0 0 10px -4px currentColor` | `box-shadow` on lit lamps and pressed buttons (`none` for flat themes) |

### Type
| Variable | Example | Used for |
|---|---|---|
| `--font-head` | `Orbitron, "Segoe UI", sans-serif` | titles, big numbers, lamp labels |
| `--font-body` | `Rajdhani, "Segoe UI", sans-serif` | everything else |
| `--head-weight` | `500` | title weight |
| `--head-ls` | `3px` | title letter spacing |
| `--head-case` | `uppercase` | title `text-transform` |
| `--big-weight` | `700` | big number weight |

### Canvas and SVG (charts, gauges)
These are read by JavaScript, so the exact format matters.

| Variable | Format | Used for |
|---|---|---|
| `--line-w` | **plain number**, e.g. `3` | chart line width in px |
| `--glow-blur` | **plain number**, e.g. `10` | canvas `shadowBlur` on chart lines (`0` = no glow) |
| `--glow-blur-px` | **length**, e.g. `6px` | SVG `drop-shadow` on gauge arcs (`0px` = none) |

Colour variables used by charts must be plain colours (hex or rgba), **not gradients**. The canvas code resolves them with `getComputedStyle`.

### Mk II look (optional)

Themes can set how they look in the Mk II look (0.28). Leave them out to get the defaults shown. Users can override
each one on the main page or with `&frame=` / `&head=` / `&bg=` / `&num=`.

| Variable | Values | Default |
|---|---|---|
| `--mk-frame` | `notched`, `brackets`, `double`, `rounded`, `none` | `notched` |
| `--mk-head` | `bar`, `inverted`, `ticks`, `plain` | `bar` |
| `--mk-bg` | `grid`, `scanlines`, `glow`, `none` (dashboard page only) | `grid` |
| `--mk-num` | `solid`, `hollow` | `solid` |
| `--mk-accent` | a colour for frame corners and title bars | `var(--info)` |

Write the values without quotes. Mk II rules are scoped to `html.mk2`; a theme's own extra rules can use
`html.mk2[data-theme="<id>"] …` for Mk II-only touches. Digits of Orbitron, Rajdhani, Oswald and Antonio get an
equal-width copy automatically (`fonts/sdnum-*`), so numbers don't jitter; other fonts should have tabular digits.

## 4. Fonts available

These are already bundled (OFL), so a theme can use any of them with no extra files:

| `font-family` | Character | Weights |
|---|---|---|
| `Orbitron` | geometric sci-fi (MFD default heads) | 500, 700 |
| `Rajdhani` | squared technical sans (MFD default body) | 500, 600, 700 |
| `"Plex Sans"` | neutral office sans | 400, 600 |
| `"Plex Mono"` | neutral mono | 400, 600 |
| `"Share Tech Mono"` | thin technical mono | 400 |
| `VT323` | pixel terminal | 400 |
| `Antonio` | tall condensed | 600, 700 |
| `Oswald` | condensed sans | 600, 700 |
| `Atkinson` | Atkinson Hyperlegible, made for low vision | 400, 700 |

Always end a stack with a system fallback (`"Segoe UI", sans-serif` or `monospace`). To add a new font:
1. Put the `.woff2` (Latin subset) in `overlay/fonts/`.
2. Add its `OFL-<name>.txt`.
3. Add an `@font-face` at the top of `themes.css`, with a weight range that covers the weights you use.

`[data-theme] { font-synthesis: none; }` is already set, so a weight you didn't bundle won't be faked by the browser.

## 5. Things a theme must work with

Check every theme against all of these:

- **OBS widgets with and without a panel.** By default OBS widgets draw `--panel-bg`. With `&panel=0` they have no panel (`body:not(.panels)`), and text sits straight on the game scene with a dark text shadow. Both must read well over a bright snowfield and over black space. A light theme (like Bureau) must turn off the default text shadow:
  ```css
  [data-theme="<id>"] body:not(.panels) .panel { text-shadow: none; }
  ```
- **Blended dashboard (the default style).** All panels share one surface (`body.blended main` takes `--panel-bg`, `--panel-border`, `--radius`, `--panel-shadow`), and each panel's own background, border and shadow are removed. If your theme puts decoration on `.panel` (corner ticks, inset accents, stripes, scan lines), move it to `main` in blended mode and remove it from the panels. The existing Command, Hazard, Vector, Blueprint, Kneeboard and Amber rules at the end of `themes.css` show how.
- **Separate cards style** (`style: cards`): each panel draws its own `--panel-bg`, border and shadow.
- **Flashing.** Critical lamps blink with `opacity`. Don't animate anything else continuously: it costs GPU time while the game is running.
- **Second theme by situation.** Users can switch to a second theme under fire, in combat mode, in quantum, on foot, in an armistice zone or at set hours. Themes meant for that (for example a red-light night theme) should look clearly different from the main theme at a glance.

## 6. Adding a theme (step by step)

1. **CSS.** Add to `overlay/themes.css`, before the "Blended dashboard" section at the end:
   ```css
   /* <Name>: one line describing the mood. */
   [data-theme="<id>"] {
   	--ok: #…; --warn: #…; --bad: #…; --off: #…; --info: #…; --idle: #…; --text: #…; --dim: #…;
   	--line: rgba(…); --grid: rgba(…); --track: rgba(…);
   	--panel-bg: rgba(…); --panel-border: 1px; --panel-shadow: none; --panel-blur: none; --radius: 8px;
   	--chip-bg: rgba(…); --chip-solid: #…; --chip-radius: 6px; --chip-border: 2px; --lamp-glow: none;
   	--font-head: …; --font-body: …;
   	--head-weight: 500; --head-ls: 2px; --head-case: uppercase; --big-weight: 700;
   	--line-w: 2.5; --glow-blur: 0; --glow-blur-px: 0px;
   	--page-bg: …;
   }
   /* Optional extras: scope every selector to [data-theme="<id>"]. */
   ```
2. **List entry.** Add `["<id>", "<Display name>"]` to the `THEMES` array near the top of `overlay/overlay.js`. That's all it takes for the theme to appear in every theme picker (dashboard, iCUE, OBS, second-theme options).
3. **Check it:**
   - Run the plugin with the local web pages turned on (Telemetry Link settings).
   - Open `http://127.0.0.1:2943/dashboard.html?demo&theme=<id>` for the blended dashboard with demo data, and add `&style=cards` for separate cards.
   - Open `http://127.0.0.1:2943/overlay.html?w=lights&demo&theme=<id>` and repeat with `w=ship`, `w=speed`, `w=heading`, `w=fuel`, `w=ifcs`, `w=shipstatus`, `w=buttons`, each with and without `&panel=0`, and with `&bg=green` (OBS chroma background).
   - Check the Xeneon Edge size by setting the browser window to 2560×720.
   - Look for unreadable text, invisible lamps in their OFF/idle state, `--bad` versus `--ok` hard to tell apart, glow that bleeds into neighbouring panels, and decoration doubled in blended mode.
4. **Restart.** Changing `themes.css` or `overlay.js` needs no Stream Deck restart. Reload the page, and click **Refresh cache of current page** in OBS.

## 7. Style notes from the built-in themes

| Theme id | Idea | Technique worth copying |
|---|---|---|
| `mfd` (default) | cockpit glass | translucent dark panels, soft lamp glow, Orbitron/Rajdhani |
| `bureau` / `bureau-dark` | office minimalism | no glow, thin borders, Plex Sans, light theme turns off text shadow |
| `vector` | wireframe display | 0 radius, thin bright lines, corner ticks via background gradients |
| `command` | bridge console | big radius, thick inset left accent bar, Antonio condensed |
| `amber` | phosphor CRT | single hue, VT323, scan lines via `repeating-linear-gradient` |
| `blueprint` | drafting sheet | grid background, white lines on blue |
| `kneeboard` | paper checklist | light paper, ruled lines, dark ink |
| `redlight` | night vision | all reds, very low brightness |
| `glass` | frosted | `--panel-blur: blur(…)` |
| `hazard` | industrial | yellow/black stripe border |
| `neon` | synthwave | strong two-colour glow, text glow on big numbers |
| `contrast` | accessibility | black/white/yellow, thick borders, lit lamps filled solid |
| `phosphor` | green terminal (Mk II) | line-art brackets, tick-strip titles, outlined numbers, scan lines |
| `tactical` | combat display (Mk II) | red-orange accent, solid-band titles, notched frames, Oswald |

Read `overlay/themes.css` for the exact values of each.

## 8. Prompt for an AI tool

Give the AI tool this whole file (or this section plus sections 2–6). For working examples, also give it `themes/theme-template.css` and the built-in `themes.css` (in the theme kit zip as `reference/themes.css`, in the repo at `com.lawnd4rt.seatdeck.sdPlugin/overlay/themes.css`). Then fill in the brief:

> Create a new SeatDeck theme as a single CSS block for `themes.css`, plus its `THEMES` entry for `overlay.js`, following the SeatDeck Theme Design Guide exactly.
>
> Brief: **<mood in a sentence, e.g. "deep-sea sonar: teal on near-black, soft pulse glow, rounded">**. Main use: **<dashboard / Xeneon Edge / OBS over gameplay / all>**. Light or dark: **<light/dark>**.
>
> Requirements:
> - Set every variable in section 3; `--line-w` and `--glow-blur` are plain numbers, `--glow-blur-px` has `px`.
> - Use only fonts from section 4 (or name a new OFL font and say which file and licence must be added).
> - Original design only: no game, studio or franchise names, logos, art or HUD replicas; no images or remote URLs.
> - Keep status colour meanings (ok green-ish, warn amber-ish, bad red-ish, clearly different), text contrast ≥ 4.5:1 on `--panel-bg`.
> - Scope every extra rule to `[data-theme="<id>"]`, and include blended-dashboard rules if the theme decorates panels.
> - Output: (1) the CSS block, (2) the `["<id>", "<Name>"]` entry, (3) a two-line description of the look, (4) any font file to add.

## 9. Built-in theme gallery

Demo-data screenshots of every built-in theme in the blended dashboard style. The same folder has the separate-cards versions (`<id>-cards.png`) and `index.html`, an offline gallery that switches between the two. `themes/theme-template.css` is a blank theme with every variable to start from.

### MFD (default) (`mfd`)
Cockpit glass: translucent dark panels, soft lamp glow, Orbitron and Rajdhani.

![MFD (default)](themes/mfd.png)

### Bureau (`bureau`)
Office minimalism, light: no glow, thin borders, Plex Sans.

![Bureau](themes/bureau.png)

### Bureau Dark (`bureau-dark`)
Bureau on a dark ground.

![Bureau Dark](themes/bureau-dark.png)

### Vector (`vector`)
Wireframe display: square corners, thin bright lines, corner ticks.

![Vector](themes/vector.png)

### Command (`command`)
Bridge console: big radius, inset accent bar, Antonio condensed.

![Command](themes/command.png)

### Amber CRT (`amber`)
Phosphor terminal: one hue, VT323, scan lines.

![Amber CRT](themes/amber.png)

### Blueprint (`blueprint`)
Drafting sheet: white lines on blue over a grid.

![Blueprint](themes/blueprint.png)

### Kneeboard (`kneeboard`)
Paper checklist: light paper, ruled lines, dark ink.

![Kneeboard](themes/kneeboard.png)

### Red Light (`redlight`)
Night vision: all reds, low brightness.

![Red Light](themes/redlight.png)

### Glass (`glass`)
Frosted panels with backdrop blur over a soft gradient.

![Glass](themes/glass.png)

### Hazard (`hazard`)
Industrial: yellow and black stripe border.

![Hazard](themes/hazard.png)

### Neon (`neon`)
Synthwave: strong two-colour glow.

![Neon](themes/neon.png)

### High Contrast (`contrast`)
Accessibility: black, white and yellow, thick borders, solid lamps.

![High Contrast](themes/contrast.png)

### Phosphor (`phosphor`)
Green-screen terminal in thin lines: corner brackets, tick-strip titles, outlined numbers, scan lines. Made for Mk II.

![Phosphor](themes/phosphor.png)

### Tactical (`tactical`)
Dark red-orange combat display: notched frames, solid-band titles, Oswald. Made for Mk II.

![Tactical](themes/tactical.png)
