# Visual Design & Engine Freedom

Default stance of this skill: **you are allowed to build a real game, not a mod of a demo.**
The `#0f0f0f` background, `Lucida Console`, green `P` square and top row of grey buttons are
scaffolding, not a house style.

---

## 1. When to use stock look vs rebuild it

- **Rebuild / restyle** when the user asks for a polished game, a specific atmosphere, a
  non-tree interface, or anything bigger than a toy prototype. A small focused game with
  bespoke CSS can look far better than a huge default-styled tree.
- **Stock layout is fine** for quick prototypes or when the user explicitly asks for a
  classic mod-tree look — still give layers readable colors, symbols, `tabFormat` order,
  and sensible contrast.

## 2. What makes a TMT game look generic ("AI look")

If any of these appears unexamined, question it:
- Flat `#0f0f0f` + monospace + green/red/blue primary buttons with default shadows.
- One row of identical tabs on top, and every layer page being the exact same vertical stack:
  `main-display` → `prestige-button` → `upgrades` (15 cards) → `milestones` (10 rows).
- Purple-blue gradient + glassmorphism + large border-radius + glow on everything.
- Emoji used as the primary icon set everywhere, or two-letter text (`UP`, `CH`) in boxes.
- Ambient particles / pulsing borders that run constantly and carry zero information.
- Every button looks the same for "buyable", "unaffordable", and "owned" except a faint tint.

## 3. Building an actual visual identity (practical techniques)

1. **Material metaphor**: pick the physical material of the world — etched brass instrument,
   wet notebook paper, CRT phosphor oscilloscope, illuminated manuscript, loom threads,
   blueprint cyanotype — and let background texture, borders, fonts and icons come from it.
   - Paper/ink: warm off-white background, ink borders, serif headings, stamped red accents.
   - Oscilloscope: dark green-black, thin 1px traces, phosphor amber/cyan, scanline overlay,
     monospaced tabular numbers.
   - Printmaking: high-contrast off-black on bone paper, `clip-path` woodcut icons, halftone.
2. **Palette as CSS custom properties** in a game stylesheet (`css/game-theme.css`, linked in
   `index.html` **after** the other stylesheets with a version query `?v=1` — bump it when
   editing CSS so browsers don't cache stale CSS):
   ```css
   :root {
     --bg-0: #12100d; --bg-1: #1d1914; --ink-hi: #f2e8d5; --ink-mid: #b8a88e;
     --accent: #d99a3b; --danger: #c94f38; --good: #6fae6e; --line: rgba(242,232,213,.14);
   }
   body { background: var(--bg-0); color: var(--ink-hi); font-family: "Georgia", "Songti SC", serif; }
   ```
   Override component colors with classes rather than fighting inline styles everywhere
   (inline styles beat normal rules — use `!important` only on targeted selectors when needed).
3. **Icons without emoji**: TMT tree nodes render `symbol` inside `<button id="<layerId>"
   class="treeNode ...">`. Set `symbol: ""` and draw with CSS `::before` + `mask` or
   `clip-path`, or inline SVG (`data:image/svg+xml;utf8,...` or `<img>`/CSS background).
   Keep one stroke weight and shape family across all icons. Two-letter abbreviations are
   acceptable ONLY in a strong typographic system (engraved monograms, postage stamps).
4. **Layout variety**:
   - `layoutInfo.showTree = false` + custom left navigation or dashboard layer (`leftTab: true`)
     turns a tree into a multi-panel simulation game (factory floor, control room, ledger).
   - `tabFormat` `row` / `column` primitives place gauges beside controls instead of 3000px
     vertical scrolls. Subtabs / `microtabs` hide systems until unlocked.
   - Tree node custom styling: `nodeStyle`, `treeLayout` in `js/tree.js`, or `addNode` buttons.
   - Layer `style` can set per-tab background washes, padding, max-width, borders.
5. **Light backgrounds vs layer `color` (learned from real screenshots)**:
   - Layer `color` is used BOTH as node background AND as the **inline background-color of
     unbought upgrades, buyables, clickables and prestige buttons** (`components.js` binds
     `tmp[layer].color` directly to `background-color` on unlocked affordable cards). The
     text inside those cards defaults to black (`#000`).
   - On a light/paper theme, dark layer colours like `#5c4033` make dark-brown cards with
     near-black text — unreadable, even though `N-CONTRAST` passes (it only checks text on
     page background). Choose **light, saturated or pastel `color` values** (luminance high,
     e.g. `#c8a878`, `#9ab8c8`, `#d4b8b0`) OR explicitly override card text color via CSS
     (`.upg, .buyable, .clickable { color: #fff !important; }` — careful: affordable vs
     locked classes also set inline bg).
   - When you set `layoutInfo.showTree = false` and use left-side nav tabs, check what renders
     on the left rail: side icons are 40px glyphs/buttons (`leftTab` layers and `otherside`
     rows) — make sure navigation labels are legible (set `symbol` to a crisp character or
     customize `.leftTab` button styles in your theme CSS), and style the top-left settings /
     info gear icons so they contrast with your background (default icon SVGs may be white).
   - Always confirm this in `verify_browser.js` screenshots — DOM audits count boxes, not
     whether text-on-button contrast is legible.

6. **Motion that means something**: transition on unlock, purchase success, threshold near
   cap, chapter change. Respect `prefers-reduced-motion: reduce`. Avoid perpetual motion
   unless the mechanic itself is motion (a clock, an orbit, a pendulum).

## 4. Editing engine files — allowed, with discipline

You **may** edit `css/*`, `index.html`, `js/components.js`, `js/game.js`, `js/utils.js`,
`js/technical/*`, `js/tree.js` when the design genuinely needs it (e.g. a real canvas
mini-game component, custom hotkey handling, a nonstandard tab renderer, non-English chrome).

Non-negotiable invariants after ANY engine edit:

| # | Invariant | How to verify |
|---|---|---|
| 1 | Save round-trip: `save()` → reload → `load()` preserves state and Decimals | `verify_browser.js` runs this automatically |
| 2 | Decimal discipline in formulas: currencies stay `Decimal`, never native-mixed | `static_checks.js` + smoke pass B |
| 3 | Reset discipline: never clobber `player.points` accidentally in `doReset`; `layerDataReset` keeps only intended fields | `verify_browser.js` prestige probes |
| 4 | Tick idempotence & performance: `gameLoop` and `update(diff)` never double-count or mutate inside render hooks; 1000 ticks average well under a few ms | `verify_browser.js` reports `avgTickMs` |
| 5 | Numeric safety: no NaN/Infinity at `0` or `1e1000` inputs; `format()` never receives undefined | `smoke.js` Pass A/B + browser DOM audit |
| 6 | Zero console errors / zero uncaught exceptions, including after Vue renders every tab | `verify_browser.js` captures `Runtime.exceptionThrown` and `console.error` |

**Every engine edit you make:**
- Keep a concise record in the game's `README.md` ("Engine changes" section: file → what →
  why), and keep changes minimal/surgical so future updates are easy.
- Never delete the bundled `L(cn, en)` localization hooks in template chrome (`systemComponents.js`,
  `displays.js`, `components.js`, `index.html`) — the template already routes its chrome strings
  through `L()` for bilingual games. If you edit those files, preserve `L()`.
- Never break `script.async = false` + load-counting in `js/technical/loader.js`, or boot on
  `<body onload="load()">`. Both are load-order guarantees.

## 5. Multilingual games (brief)

- Simple two-language game (Chinese + English): the bundled template already defines
  `L(zh, en)` in `js/utils.js` reading `player.chinesemode`, and wires `L()` through engine chrome.
  Toggle lives in the **Settings / options tab** (wrap `layers["options-tab"].tabFormat` — see
  `references/design/i18n.md` for a copy-paste snippet), not a floating button. Keep `L` calls
  inside **functions** or Vue template bindings, never evaluated once at module load.
- For 3+ languages, put a `t(key)` dictionary in `js/lang.js` loaded before `js/mod.js` in
  `index.html` (modFiles load before engine scripts — `js/utils.js` defines the default `L()`
  AFTER `modFiles`, so call `L()` only inside runtime functions, never at file top level!).
