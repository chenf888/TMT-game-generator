# 16 — Engine known defects (TMT v2.7) and their patch status

Every entry below was found by shipping a real game, and every one of them is **invisible to
static checks, the load-time harness and the pacing simulator** unless a rule was written for it
afterwards. The list exists so a new build inherits the fixes instead of rediscovering them.

Two layers of defence:

1. **The bundled `template/` is already patched** for the entries marked *template: fixed*. A
   game scaffolded from it inherits the fix with no action. A game built on a stock/foreign
   engine copy needs the patch applied by hand.
2. **Static rules and the browser auditor** cover regressions: `scripts/static_checks.js` (rule
   ids below) and `assets/harness/dom-audit.js` (the display audit in SKILL.md Stage 6.5 item 6).

| # | Defect | Symptom the player sees | Template status | Guard |
|---|---|---|---|---|
| 1 | break_eternity switches to **layer 1 at 9e15** (mag = log10); stock `commaFormat()` writes layer-1 values as `mantissa + "e" + exponent` and then groups that string | `formatWhole(1e16)` → **"1e20"** — a wrong number, not just a wrong style. Full-digit patches that delegate the whole ≥1e9 range to `commaFormat` break here | n/a (game-side display policy) | `dom-audit.js` e-notation check; `N-TEXTSCI` for prose |
| 2 | The autobuyer passes **STRING ids** while a click passes numbers; `buyUpg()` matches with `includes(id)` | Once `autoUpgrade` turns on, every click-bought upgrade is bought and **charged again**; upgrade arrays hold `11` and `"11"`; "own N upgrades" achievements overcount | **fixed** — `buyUpg()` uses `hasUpgrade(layer, id)` | `N-AUTOBUYGUARD` |
| 3 | `buyMaxBuyable()` has **no caller** in stock v2.7 — the click handler only runs `buy()` | `buyMax()` is dead code; the Formula panel advertises "Buy Max" and nothing happens | **fixed** — `buyBuyable()` routes a modifier click; `buyMaxPressed()` reads the click event's own modifiers | `N-BUYMAXDEAD` |
| 4 | The info tab prints `hotkeys[key].description` from the **raw definition object** | `desc()` → blank Hotkeys list; a plain `description()` method → its source code on screen | **fixed** — `hotkeyDesc()` accepts literal / method / getter | `N-HOTKEYDESC` |
| 5 | The main loop returns early on the end screen **before** `adjustPopupTime()` and `player.time = now` | Final-tick popups never expire and cover the win text; end-screen time is banked into the first tick after Keep Going (≤ `maxTickLength`) | **fixed** — the branch advances the timer and stamps the time | manual (Stage 6.5 endgame+KeepGoing state) |
| 6 | A `resize` can arrive **before `load()` builds `tmp`** | One-off `Cannot read properties of undefined (reading 'layerShown')` in `drawTree` at boot | **fixed** — `if (!tmp || !tmp[layer]) continue` | manual (boot gate) |
| 7 | Engine chrome was hard-coded English (`Currently:`, `Cost:`, `You have`, the whole options tab, popup titles, end screen) | A game with a language toggle still shows half the UI in English | **fixed** — chrome calls `L()`; microtabs take `tabLabel()`; locked nodes take `tooltipLocked()` | `N-LANGCHROME`, `N-MAINSTR` |
| 8 | The simulator stubs `format()` and has **no `commaFormat`** | A display patch that calls `commaFormat` throws while the simulator builds its **final report** — a 26 h run ends with no numbers | **fixed** — `commaFormat` stub + `safeFormat` around the report | n/a (harness) |
| 9 | The options tab assigned `needsCanvasUpdate` (typo) | Harmless (canvas repaints on its own 500 ms timer), but the typo is an implicit global | **fixed** — `needCanvasUpdate` | — |
| 10 | `setRowCol()` only honoured `rows`/`cols` when **both** were preset (`if (upgrades.rows && upgrades.cols) return`), and derived cols from `id % 10` | An explicit `cols: 10` was silently overwritten; a tail-zero id (10, 20, …) landed at column 10 and never rendered; ids 1-9 (row 0) never rendered because the grid loops started at row 1. The-Softcap-Tree 2026-11-22: 50 achievements (ids 0-49) drew 45 cells, 11 invisible | **fixed** — rows/cols honoured individually, tail-zero ids lift cols to 10, `rowRange()` makes the components iterate row 0 | `N-GRIDIDDOMAIN` (id 0; tail-zero on unpatched engines), `grid-audit.js` |
| 11 | A layer with a `tabFormat` / `microtabs` **replaces** the default layout (`main-display`, `prestige-button`, upgrades, milestones, buyables, clickables, challenges, bars) — any group the custom layout omits is simply never rendered | An upgrade says "Unlock the buyable 'Pebble'", its effect is wired into the formula, and there is no button anywhere to buy it. The-Ouroboros-Tree 2026-11-15: the player found it; `D-MICROTABS` (any layout present?) and `N-BUYABLEDEAD` (any consumer?) were both green | n/a (game-side layout) | `N-COMPREACH` (source); `grid-audit.js` (rendered boxes) |
| 12 | **Vue 2 swallows render errors**: a template expression that throws on `undefined` blanks its own region and prints nothing to the console | A whole microtab row disappears with a clean console. Trigger seen live: `player.subtabs[layer]` is an **object** keyed by microtab family; assigning it a string makes the template index `undefined[key]` | n/a (engine behaviour) | none possible in source — diagnose by comparing data against DOM (14 §5.2 "the injection contract"); treat a blank region + clean console as a render throw, never as a passing tab |

## Rules that read the rendered page, not the source

The following defect classes only exist on screen. They are covered by
`assets/harness/dom-audit.js` (SKILL.md Stage 6.5 item 6), not by the static checker:

- scientific notation anywhere in visible text (defect 1's failure mode);
- `undefined` / `NaN` / `[object Object]` amounts;
- a function's source rendered as text (defect 4's failure mode);
- text overflowing its 120 px upgrade/buyable card (long full-digit numbers and formula tokens);
- multiplier readouts rounded to integers (`formatWhole(1.1)` → "×1") — `N-MULTROUND` catches the
  source form, the auditor catches any survivors;
- **an empty content grid on the visible page** — a layer defines upgrades/buyables but zero
  boxes render (the id-list-vs-row-numbers class, 07 Part F35). `dom-audit.js` checks the
  current page; `assets/harness/grid-audit.js` sweeps every layer × microtab and is the gate
  that catches the whole game at once.

## Keeping this list alive

When a new build finds an engine-level defect that no rule caught:

1. Add a row here with the symptom, the patch status, and the guard.
2. If it is expressible in source, add a rule to `scripts/static_checks.js` (header catalogue
   first, then the rule block) and a fixture injection in `tests/fixture-bad`.
3. If it only exists on screen, add a check to `assets/harness/dom-audit.js` and a Stage 6.5
   checklist line in `references/design/14 §5`.
4. Patch the bundled template when the fix is engine-level, and assert it in `tests/run_tests.js`
   (see test 3b, the template boot regression) so a future template refresh cannot silently
   revert it.
