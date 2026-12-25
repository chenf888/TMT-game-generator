# 07 — Engine Traps, Crash Tables & Engine Facts (F1–F40)

This is a reference of **real engine behaviour and past failure modes**, not a design
checklist. Parts A/B/F/G are technical traps worth knowing cold. Parts D/E are legacy
suggested steps — read them only if useful, never as mandatory gates. Your game can have
1 layer or 100, 0 upgrades or 200, any tree topology (or no tree at all).

## Part A — Hard rules (breaking any of these breaks the game)

1. **Decimal-only math.** All currency/cost/effect values are `Decimal`. Never use `+ - * / % ** < > <= >= ===` on them. Use `.add/.sub/.times/.div`, `.gt/.gte/.lt/.lte/.eq/.neq` (see [01](01-Core-Rules-and-Decimal.md)). There is **no `.mod()`** in this engine's break_eternity build.
2. **Register every file.** Any new layer file must be listed in `modInfo.modFiles` (paths relative to `js/`), or it silently never loads and `addLayer` never runs.
3. **`modInfo.id` is permanent.** It keys the savefile. Set it once at creation; changing it later erases all player saves. If omitted, saves key off `name-author` instead — always set an explicit id.
4. **Register custom action-functions.** Any non-official function inside `layers` that performs an action (rather than returning a value) must be named in `doNotCallTheseFunctionsEveryTick` in mod.js, or TMT calls it every tick.
5. **Defining `doReset` replaces default reset behavior.** If a layer defines `doReset`, the engine will NOT auto-reset it — you must call `layerDataReset(layer, keep)` yourself (usually only when `layers[resettingLayer].row > this.row`).
6. **`startData()` must include `unlocked` and `points`** (points as `new Decimal(...)`). Missing fields cause NaN cascades or crashes on first render/save-load.
7. **Normal/static layers need `baseResource`, `baseAmount()`, `requires`.** Missing any of these crashes the prestige button.
8. **Implement every described effect.** Descriptions are text only — wire each promised bonus into `getPointGen()`, `gainMult()`, `update()`, etc. (wiring map in [06 §3](06-Idioms-and-Complete-Examples.md)).
9. **Vue 2 syntax only; basic HTML in display strings.** No Vue 3 APIs, no `v-if`/`{{ }}` in display text — use functions returning strings.
10. **Grid ids are base-100** (`101, 102…`, `201, 202…`). One `grid` per layer; for more, use `layer-proxy`. `maxRows`/`maxCols` are required (and static) whenever `rows`/`cols` are dynamic.
11. **Clickable state is number or string only** (not Decimal/array/object). Buyable amounts ARE Decimals.
12. **Bar `direction` uses the constants** `UP/DOWN/LEFT/RIGHT`, never strings; `width`/`height` are bare numbers (no "px").
13. **`unlocked()` of subtabs/microtabs cannot use `this`** (it runs unbound).
14. **No microtabs inside a `layer-proxy`.**
15. **`slider` cannot bind Decimals**; `text-input` can.
16. **Static-layer boost semantics are inverted.** On `"static"` layers `gainMult()` smaller = cheaper cost, `gainExp()` larger = cheaper cost. On `"normal"` layers they're intuitive (bigger = more gain).
17. **Don't balance around offline progress.** Keep `offlineLimit` small and disable offline production while testing, or you'll build around fake timewalls.

## Part B — Deprecated / broken things to avoid

| Item | Status | Use instead |
|---|---|---|
| Challenge `goal` + `currency*` fields | deprecated | `canComplete()` (custom win condition) |
| Achievement `goalTooltip` / `doneTooltip` | deprecated | a dynamic `tooltip` function |
| `resetBuyables(layer)` (called in the demo's respec example) | **does not exist in the engine** — demo bug | `respecBuyables(layer)`, or `doReset(layer, true)` inside your `respec()` |
| Raw numbers where Decimals belong (`cost: 100`) | fragile | `cost: new Decimal(100)` |
| Native math on Decimals | crashes/NaN | Decimal methods |
| Vue 3 features / most Vue directives in display text | unsupported | function-returning-string + basic HTML |

## Part C — Common crash causes (debug quickly)

| Symptom | Likely cause |
|---|---|
| Blank page / console error at load | Syntax error in a mod file; layer file not in `modFiles`; duplicated layer id |
| Layer node missing from tree | `layerShown()` false; wrong `row`; file never loaded |
| Prestige button errors | Missing `requires`/`baseAmount`/`baseResource`/`type`; `baseAmount` returning a non-Decimal |
| NaN displayed in currency | A `new Decimal(0)` missing in `startData` for a custom variable; math on undefined; division by zero kept raw |
| Upgrade can't be bought | `cost` missing while no `fullDisplay`; currency fields misconfigured; already owned; layer deactivated |
| Hotkey does nothing | `onPress` missing permission check (`player[layer].unlocked` or `canReset`) |
| Save lost on reload | `modInfo.id` changed between runs |
| Grid tiles invisible | Ids outside the rows×cols range (remember base-100), or `getUnlocked` false |
| Everything runs 20×/sec | A custom action function not in `doNotCallTheseFunctionsEveryTick` |
| Page stuck on "Loading..." with raw `{{…}}` mustaches | A component hook threw at RENDER time (e.g. Decimal methods on a plain-number field), aborting the Vue mount — bisect by opening tabs; the throw never reaches the boot-error list |
| Gains explode uncontrollably | Missing `softcap` tuning; effect feeding back into its own input each tick without a cap |

## Part D — Game generation workflow (step by step)

### Step 0 — Design before code
Decide and write down: theme/narrative, layer count and prestige chain (which layer resets which), each layer's resource name/color/symbol/id, core loop timing (seconds-to-first-prestige, target session length), endgame target, and the feature mix per layer (upgrades/milestones/challenges/buyables/etc.). A TMT game is a **tree of prestige layers** — design the tree first.

### Step 1 — Set up the project
- [ ] Copy the entire template folder; this folder is the game.
- [ ] `js/mod.js`: set `modInfo.name`, **unique `modInfo.id`**, `author`, `pointsName`, `offlineLimit` (small), `initialStartPoints`.
- [ ] `modFiles` lists every layer file you plan to write.
- [ ] Set `VERSION = {num: "0.1", name: ...}` and an initial `changelog`.

### Step 2 — Core economy
- [ ] `getPointGen()`: base gain with real constants (start at 1/sec).
- [ ] `canGenPoints()` if gating point production.
- [ ] `isEndgame()`: a concrete Decimal target.
- [ ] `winText`.

### Step 3 — Layers, one at a time (bottom row first)
For each layer:
- [ ] `addLayer(id, {...})` with: `startData()` (unlocked/points + custom vars), `color`, `resource`, `row`, `position`, `symbol`.
- [ ] Prestige config: `type` + `baseResource`/`baseAmount()`/`requires` (+`exponent` for normal, `base`/`roundUpCost`/**`canBuyMax` — mandatory for static**, see [03 §4.1](03-Layers-Complete-API.md)).
- [ ] `gainMult()`/`gainExp()` returning `new Decimal(1)` initially.
- [ ] `layerShown()`; `hotkeys` with safe `onPress`.
- [ ] `branches: [...]` pointing at the layer(s) it resets, and tree `position`s that don't collide.
- [ ] Content: upgrades (row-col ids), milestones (chain via `unlocked()`), challenges/buyables/clickables/bars/infoboxes as designed.
- [ ] `doReset(resettingLayer)` ONLY if this layer must keep things on reset — then `layerDataReset(this.layer, keep)` inside it.
- [ ] Register the file in `modFiles`.

### Step 3.5 — Reset lifecycle (the invariants that only fail in play)
Each of these shipped broken once and passed every other rule with 0 FAIL. See [03 §4.1](03-Layers-Complete-API.md).
- [ ] Any layer whose milestones read `best`/`total` keeps **both** in its `doReset` keep list — or has an explicit `doReset`, since a layer without one is wiped with a default list containing neither.
- [ ] Every `doReset` guards `layerDataReset` with the vanilla line `if (!(layers[resettingLayer].row > this.row)) return` — the engine calls the hook during the layer's OWN prestige and its same-row siblings' (07 Part F17).
- [ ] Milestones score on `.best`, never on live `.points`.
- [ ] `autoPrestige`'s milestone set **implies** `resetsNothing`'s (the engine prestiges from the game loop with no player toggle). Automation that wipes its own safety milestone's currency is not automation.
- [ ] If a keep list preserves `"auto"`, some code reads `player[layer].auto`; otherwise the text must not say "toggleable".
- [ ] No `update()` assigns `player[layer].points` — use `addPoints()`. On a static layer it is fatal (the reset gain subtracts the counter).
- [ ] Every static layer defines `canBuyMax()`.

### Step 4 — Wire everything
- [ ] Every upgrade/milestone/achievement/challenge/buyable promise implemented exactly once (wiring map [06 §3](06-Idioms-and-Complete-Examples.md)).
- [ ] Every effect that scales unbounded has a softcap (`effect()` internal cap or layer `softcap`).
- [ ] Challenge handicaps gate on `inChallenge`, rewards on `hasChallenge`.
- [ ] Automation milestones set flags consumed by `automate()`/`autoPrestige`/`passiveGeneration`; toggles re-check `hasMilestone`.

### Step 5 — Polish
- [ ] Tooltips on nodes (`tooltip`/`tooltipLocked`) and components.
- [ ] Infobox(es) explaining the core loop; `displayThings` for status lines.
- [ ] `shouldNotify`/`glowColor` where a meaningful action is available.
- [ ] Achievements layer (`row: "side"`) with real, checkable goals.
- [ ] Per-layer colors/symbols distinct; optional per-layer CSS classes.
- [ ] Particles/interactive tree nodes only if they add feedback (not noise).

### Step 6 — Verify (functional QA)
- [ ] Serve statically (`node tools/serve.js` — no-store; a plain `python -m http.server`
      once made a fix look ineffective via Chrome's heuristic cache), open `index.html`;
      **console shows no errors**.
- [ ] First prestige reachable in a few minutes; `hotkey` works.
- [ ] Each layer: prestige → upgrades purchasable → effects visible in numbers.
- [ ] Resets cascade correctly: prestiging a high row resets lower layers and keeps what `doReset`/`layerDataReset` intend.
- [ ] **Prestige a high row with milestones earned, then check the ladder survived** — the defects in Step 3.5 are invisible until the reset that erases them actually fires.
- [ ] Count the GENERATED files, not your generator edits: if a bulk fix was applied inside a template with two code paths, confirm the number of affected components dropped to zero.
- [ ] Challenges: enter resets, goal completable, reward applies, exit restores.
- [ ] Save → reload → state intact; export/import works; hard reset works.
- [ ] Offline time behaves (capped by `offlineLimit`); no NaN after long absence.
- [ ] Endgame: `isEndgame()` triggers win screen, "keep going" continues.
- [ ] All number displays use `format()`/`formatWhole()`; no raw Decimal strings anywhere.

### Step 7 — Balance sanity
- [ ] Early costs: first upgrade ~1 prestige point; layer unlocks ~10 base currency; each next layer ~100× the previous.
- [ ] Normal layers: `exponent` 0.5 (classic); consider 0.4–0.6.
- [ ] Static layers: `base` 2–5; expect 1-gain-per-reset pacing with milestones enabling buy-max.
- [ ] Every runaway feedback loop (effect boosts its own source) has a softcap.
- [ ] Timewalls are intentional and < ~15–30 min for a jam-scale game.
- [ ] Test with offline progress OFF; tune `offlineLimit` last.

## Part E — File-by-file output map for a generated game

| File | Must contain |
|---|---|
| `js/mod.js` | modInfo (with unique id), VERSION, changelog, winText, doNotCallTheseFunctionsEveryTick, getStartPoints, canGenPoints, getPointGen, addedPlayerData, displayThings, isEndgame, backgroundStyle, maxTickLength, fixOldSave |
| `js/layers.js` (or one file per layer, all in modFiles) | One `addLayer(id, {...})` per layer, bottom row first |
| `js/tree.js` | layoutInfo (startTab/startNavTab/showTree, optional treeLayout), optional addNode spacers/buttons, the `tree-tab` layer |
| `css/`, images | Optional per-game theming |

## Part F — Engine behaviour established in real generated builds

Everything below was paid for in debugging time on a generated game, is invisible to a
text-level rule, and is not in the official docs. Each entry names the build it came from.

| # | Fact | Consequence |
|---|---|---|
| F1 | **`format()` renders anything below `1e-4` as `0.00`** unless `modInfo.allowSmall` is set (`formatSmall()` also exists). | Any game whose currency starts or can dip below `1e-4` (a 1e-64 opener, negative-exponent starts) prints a screenful of `0.00`. Set `allowSmall: true` in `modInfo`. *(The Truth Tower)* |
| F2 | **`layeradd(x, base)` needs a plain NUMBER.** Passing a Decimal silently returns NaN or leaves the value unchanged — no throw. | The tetration endgame silently does nothing. Call `.toNumber()` at the call site. *(The Truth Tower)* |
| F3 | **mod.js top-level code runs BEFORE the layer files load** (loader.js inserts them afterwards). A top-level throw therefore kills every later `var`/`let` initializer in mod.js. | A `winText` that interpolates `format(player.t.points)` at top level threw, left the endgame constant `undefined`, made `isEndgame()` true on tick 1 and fired the win screen at load — which looks like a hang. **Make `winText`/`displayThings` functions, never interpolated at top level.** *(The Truth Tower)* |
| F4 | **Purchases are validated against cached `tmp` fields**, refreshed once per tick (~50 ms). | A synchronous harness that sets state and buys in the same tick gets silent refusals. Humans never see this; a simulator will, and will report phantom "dead automation". Advance a tick between state changes. *(The Truth Tower)* |
| F5 | **Component ids are object keys.** `row*10 + col` breaks at col ≥ 10: ids collide across rows and the engine loses entries to key collisions, silently. | Keep columns single-digit — or move to a wider base (`row*100 + col`, which is why grid ids are base-100). A 15-column upgrade row is arithmetically impossible on the `row*10` scheme. *(The Truth Tower)* |
| F6 | **`resetsNothing()` short-circuits a layer's own reset** (game.js:211) — after `addPoints` has banked the gain, but before the base is zeroed and the cascade runs. | This does **not** condemn the standard `autoPrestige`+`resetsNothing` package: that is the required safe automation for static layers (03 §4.1; design 12 rule 26; check 19), where `autoPrestige`'s milestone set must imply `resetsNothing`'s. The failure is narrower — the layer's gain (or the milestone granting automation) is priced in a currency or state that only the reset `resetsNothing` suppresses would refresh, so auto-prestige banks a gain every tick whose source never resets. Re-scope the milestone so the gain's source survives without that reset. *(The True Color Tree)* |
| F7 | **`main-display` hard-codes the English words** `You have` / `(x/sec)` — in stock v2.7. | The bundled template now wraps every chrome string in `L()` (main-display, resource-display, upgrade cards, overlay, options, info, end screen), so a T2 game gets bilingual chrome for free. Override `mainDisplay` only when you need custom markup; a stock (unpatched) engine still leaks English into every other language mode. *(The Ties-Tree; template patched 2026-12-12)* |
| F8 | **`componentStyles` is evaluated once per LAYER, not per component.** `this.id` does not exist there. | Using `this.id` inside `componentStyles` crashed the game on the first tick. Also usually redundant: the engine's own `achievementStyle()` (technical/displays.js:39) already greys and desaturates uncompleted achievements, which satisfies "visible but dimmed". *(The Ties-Tree)* |
| F9 | **Buy-max on a static layer computes `raw − currentPoints + 1`.** | A buyable denominated in the static layer's OWN counter drives it negative, and the next buy then *removes* floors. Denominate such buyables in the resource that pays for the layer, not in the layer's counter. *(The Ties-Tree)* |
| F10 | **This engine has no `player.totalPoints`.** | Lifetime currency tracking must be declared in `addedPlayerData()`. Any achievement or story line scoring on "total ever earned" silently reads `undefined` otherwise. *(The Ties-Tree)* |
| F11 | **Text-based static rules only parse inline `addLayer("id", { ... })` literals.** Runtime factories/loops are fine at runtime — `tools/smoke.js` and `tools/verify_browser.js` inspect the real loaded objects and run the real engine. | If you generate layers via factories or loops, rely on `smoke.js` + `verify_browser.js` (not `static_checks.js`) to catch contract bugs, and make sure the resulting runtime objects satisfy `startData`, `unlocked`, and component contracts. |
| F12 | **`requires` as a function is the sanctioned escape** for volume-denominated or cross-currency requirements. | Written as a literal, a requirement expressed in a *different* currency than the row below is compared against that row and fails the ladder check backwards. Switch it to `requires: function() { … }` and justify it in the brief. *(The True Color Tree)* |
| F13 | **Buyable feedback exponent = `ln(effectMult) / ln(costMult)`.** At ≈1 the buyable funds its own next purchase and income goes `income^(≈1)`; above 1 it detonates. | One build shipped buyables with effect ×1.4–2.0 against cost ×2–3.0 and composed income ∝ income^≈2 — the game exploded to 1e73 and was finished in 2.5 h. Keep the exponent comfortably below 1 (the fixed build used effect ×1.15–1.3). This is the buyable form of the self-scaling budget in Stage 4; N-SELFTOTAL only scans upgrades. *(The True Color Tree)* |
| F14 | **A milestone built from an exploding formula makes every later milestone unreachable** — and with it the whole automation ladder. | The brief promised six automation steps; the thresholds ran to `10^(10^60)` and steps 2–6 never fired. Milestone thresholds must be table-driven per era, not computed from a runaway expression. *(The Truth Tower)* |
| F15 | **A discrete endgame purchase must be unaffordable until the ladder before it is finished.** | Priced below the previous ladder's top, a greedy run buys it immediately and skips the entire final era — measured live as a 0.1 h finale. Price the rungs just past the ladder's end. *(The Truth Tower)* |
| F16 | **Coupled feedback (milestone → income → banking → milestone) creates mid-game cliffs** even when the multiplier budget is correct. | A single layer unlock moved income from 1e6 to 1e60 in one cascade. Bound each milestone's production reward relative to the NEXT milestone's threshold; this is invisible to a static rule and only a simulator shows it. *(The True Color Tree)* |
| F17 | **`rowReset(row, layer)` calls `doReset` on the resetting layer ITSELF and its same-row siblings, and the prestige is granted (`addPoints`) BEFORE the hook runs.** An unconditional `layerDataReset(this.layer, keep)` inside `doReset` therefore wipes the currency just earned and the upgrades just bought. | Guard with the vanilla line `if (!(layers[resettingLayer].row > this.row)) return` before any `layerDataReset`: only a DEEPER row sweeps a layer; own prestige and row-mates leave it alone. Keeping only `"points"` is not enough (upgrades/buyables still vanish). Symptom when missing: best rises, points stay 0. *(The Double Ninth Tree D15/D24; the guard is now in the template idiom)* |
| F18 | **`keep` cannot carry arrays/objects.** `layerDataReset` → `layOver(obj1, obj2)` recurses into nested objects/arrays and mutates them IN PLACE, so the "saved" reference is zeroed before it is restored. | Copy such fields (a `grid`, `maxpoints` trial peaks) into fresh values before `layerDataReset` and reassign them after. Also note the engine's default keep is only `{unlocked, forceTooltip, noRespecConfirm, prevTab}` + your list. *(The Double Ninth Tree D16/D18)* |
| F19 | **Achievements must live under `achievements: {}` on the layer.** Top-level numeric keys on the layer are ignored by `setupLayer`/`updateAchievements`; `hasAchievement` stays false forever. | One build shipped 50 achievements as layer keys — the whole set was dead. Nest them; give the layer `type: "none"` so no bogus prestige button appears. *(The Double Ninth Tree D19)* |
| F20 | **`respecBuyables()` returns early unless `layers[id].buyables.respec` exists.** | A respec button that does nothing means the layer never defined `buyables.respec()` — implement refund + `getStartBuyables` + `spentOnBuyables = decimalZero` there. *(The Double Ninth Tree D20)* |
| F21 | **Buyable `effect()` is not auto-consumed** — the N-UNWIRED rule only scans upgrades. | Six buyables shipped as pure sinks before each was wired into a gain function or an `onClick`. Audit every `effect()` for a named reader, buyables included. *(The Double Ninth Tree D21)* |
| F22 | **Same-layer `buyableEffect` reads are one tick stale** — the layer function is cached before its nested `buyables` in `updateTempData`. | A test that buys and reads in the same pass sees the old value; call `updateTemp()` twice before asserting. *(The Double Ninth Tree)* |
| F23 | **`exportSave()` is `btoa(JSON.stringify(player))` (Latin1-only) while `save()` uses the UTF-8-safe form.** Any game whose `player` holds non-ASCII (bilingual microtab keys do) throws `InvalidCharacterError` on the engine's Export button — silently. | Ship a mod-side `saveToText()`/`loadFromText()` pair (UTF-8-safe base64) in the settings tab; leave the engine file alone. *(The Solar Terms Tree D22)* |
| F24 | **`onPrestige(gain)` runs only on the non-forced prestige path** — a trial/challenge calls `doReset(layer, true)` and skips it. | Counters that must not be inflated by trial resets belong in `onPrestige` (e.g. a year counter that only real rituals advance). *(The Solar Terms Tree)* |
| F25 | **`addNode(id, data)` IS `layers[id] = data`.** Calling it with a real layer id DESTROYS that layer — every layer degrades to a stub and the tree collapses. | `addNode` is for tree-only nodes (spacers, buttons); `branches` is a LAYER property, not a node one. *(The Solar Terms Tree)* |
| F26 | **Grid tile ids are `row*100 + col`** (`getStartGrid`, base-100). Tiles are clickable by default via `getCanClick`. | Random-reveal code must generate ids in `100*row+col` over the declared rows×cols — `start + random(count)` picks invalid ids. Make tiles display-only (`getCanClick → false`) when a paid clickable is the intended reveal. *(The Double Ninth Tree D16)* |
| F27 | **Dynamic mod scripts must set the IDL property `script.async = false`** — `setAttribute("async", "false")` creates the boolean attribute, i.e. async=true, so mod files race (`TUNING is not defined`, missing layers, half-fixed saves). And dynamically inserted scripts do not reliably delay `window.onload`, so `<body onload="load()">` boots into a half-built `layers` object. | The bundled template's `loader.js` already does both (property + counting each script's `onload`, then `load()`). Keep it when re-targeting a fork; the tests assert it. *(The Double Ninth Tree D25; The Braille Tree §12.1)* |
| F28 | **`update()` runs for LOCKED layers too.** `layerShown()` is a teaser flag, not a production gate. | Guard production with `if (!player[this.layer].unlocked) return` as the first line of every producing `update()`, and set that flag from an upstream threshold — a custom layer whose `canReset()` needs its own state otherwise can never be opened (static rules D-UPDATELOCK / D-CANRESETDEAD). *(The Braille Tree §11.1/§12.2–3)* |
| F29 | **Numbers ≥ 9e15 are break_eternity LAYER 1** (mag = log10). Stock `commaFormat()` corrupts them (`1e16` → `"1e20"`). The bundled template already fixes `commaFormat` to fall back to `exponentialFormat` above `9e15`. | If you patch number formatting (e.g. full-digit display or custom notation), test around `1e15`–`1e20` and guard `commaFormat` against strings containing `"e"`. |
| F30 | **The autobuyer passes STRING ids; a click passes numbers.** `buyUpg()` compares with `includes(id)`, so a click-bought upgrade is bought — and charged — a second time once `autoUpgrade` turns on; arrays end up holding both `11` and `"11"`, and an upgrade-count achievement reads double. | Guard ownership in the engine (`hasUpgrade(layer, id)` in `buyUpg` — the bundled template does) or in every upgrade's `canAfford()` (`!hasUpgrade(...)`); static rule N-AUTOBUYGUARD fails otherwise. Count distinct ids when scoring "N upgrades owned". *(The Riemann Theorems Tree B12; live in The-Tree-Tree and The-Smallpox-Tree saves)* |
| F31 | **`buyMaxBuyable()` has NO caller in stock v2.7** — the buyable button's click handler only runs `buy()`. A `buyMax()` written per the docs is dead code, while the formula panel advertises "Buy Max". | Route a modifier click in `buyBuyable()` (the template reads the click event's own `ctrlKey/shiftKey`, because automation can deliver a click with no keydown), or from the buyable's `buy()`. Static rule N-BUYMAXDEAD fails otherwise. *(The Riemann Theorems Tree B13)* |
| F32 | **The info tab prints `hotkeys[key].description` from the RAW definition object.** A `desc()` method renders as a blank line; a plain `description()` method renders its own source code. | Write a literal `description: "p: reset for prestige points"`, or a `get description()` getter when the text is bilingual. N-HOTKEYDESC reads array- and object-form hotkeys and flags a missing description. *(The Riemann Theorems Tree B15)* |
| F33 | **The main loop returns early on the end screen before `adjustPopupTime()` and `player.time = now`.** Popups triggered by the final tick never expire and cover the win text, and time spent on the end screen is banked into the first tick after Keep Going (up to `maxTickLength`). | The bundled `game.js` advances the popup timer and stamps `player.time` in that branch. Keep it when re-targeting a fork. *(The Riemann Theorems Tree B16)* |
| F34 | **A `resize` event can arrive before `load()` builds `tmp`** — `drawTree()` then throws `Cannot read properties of undefined (reading 'layerShown')`. | Guard the loop: `if (!tmp || !tmp[layer]) continue`. The bundled `technical/canvas.js` does. *(The Riemann Theorems Tree B17)* |
| F35 | **A grid component's `data` argument is a ROW LIST, not an id list.** The renderer builds each cell id as `row*10 + col` (`v-for="row in (data === undefined ? tmp[layer].upgrades.rows : data)"`), so `["upgrades", [11, 12]]` looks up id 111 and renders NOTHING — the page loads, every other gate is green, and the whole layer is blank. | Use the bare string `"upgrades"` (engine derives rows/cols from the id set), or the row list `["upgrades", [1, 2]]` for ids 11-15 / 21-25. Static rule N-TABSLOTROWS fails otherwise; `assets/harness/grid-audit.js` counts rendered boxes per layer × microtab. *(The-Softcap-Tree 2026-11-22: 24 slots in 9 layers, static 101 PASS / smoke 0 / sim 9 h all green)* |
| F36 | **Text-only power: an upgrade without `effect()` (or a milestone's `effectDescription`) promises "×2" while no consumer reads the id.** The power was supposed to live in `gainMult()`/`gainExp()`; nothing was wired there either. 54.4% of real upgrades have no `effect()` for the right reason — which is exactly why the text is the only evidence of intent. | Wire the id into the layer's formula (`if (hasUpgrade("x", 12)) ret = ret.times(2)`) or delete the promise. `unlocked()` chains do NOT count as consumers. Static rule N-PROMISEDEAD warns; N-UNWIRED covers the effect()-bearing half (its matcher now strips unlocked() bodies). *(The-Softcap-Tree: 9 dead effects, 7 text-only)* |
| F37 | **A milestone's displayed requirement number and its `done()` threshold drift apart after a rebalance.** Players grind toward a number that never fires; the milestone row still shows a label. | Single-source the ladder: one array read by both `requirementDescription` and `done()`. Static rule N-MSDONE compares the text number with the `gte(N)` literal. *(The-Softcap-Tree ov chain: 11 of 12 rows stale — display "4 Valves", actual 600)* |
| F38 | **Grid ids that can never render.** The loops run row 1..rows / col 1..cols, so id 0 (row 0 / col 0) is unreachable; and `setRowCol` derives cols from `id % 10`, so a tail-zero id (10, 20, …) sits at column 10 and stays invisible without an explicit `cols >= 10`. The bundled template now honours explicit rows/cols individually, lifts cols to 10 for tail-zero ids, and iterates row 0. | Keep ids ≥ 11 (the default); never start a collection at 0. Static rule N-GRIDIDDOMAIN warns on id 0 (and on tail-zero ids for unpatched engines). *(The-Softcap-Tree: 50 achievements ids 0-49 rendered as 45 cells)* |
| F39 | **A currency accumulator clamped with `.min(<non-zero>)` is a HARD ceiling.** If the design promises "no hard caps" (Q3 / brief §8), the clamp silently contradicts it: the value freezes and every read of it stops growing. | Compress instead of clamp — past the start, `v = CAP.times(v.div(CAP).pow(0.5))` (pow 0.3 when the value feeds its own gain exponent). Static rule N-MINCLAMP warns. *(The-Softcap-Tree: stress `.min(1e50)` while the brief declared no hard caps)* |
| F40 | **A grant registry plus a key-array whitelist can disagree** — a key present in the registry (so "how many grants do I own" loops count it) but absent from every consumer array (so its effect never applies). The purchase is a trap: it costs currency and can even make things worse (meta-compression counts it). | Add the missing key to the consumer array, or delete the registry row. Static rule N-REGDEAD compares registry keys against all key arrays and reports the difference. *(The-Softcap-Tree: ovU12/ovU25/ovM1 counted toward compression, applied nothing)* |

## Part G — Failure playbook (symptom → action)

Moved here from SKILL.md so there is exactly one copy. Part C above is the *crash* table
(symptoms that stop the game); this is the *behavioural* table (the game runs and is wrong).
Find the symptom, apply the action, and re-run Stage 5.

| Symptom | Action |
|---|---|
| `scaffold.js` can't find template | pass `--from <dir>` (template = folder containing `index.html` + `js/mod.js`) |
| Static check FAIL loops after two fix attempts | read the exact rule and line — if the checker's regex misparsed valid syntax, run `tools/smoke.js` and `tools/verify_browser.js` (runtime truth wins) |
| NaN in a currency | a `startData()` field or custom var isn't initialized to `new Decimal(0)` (07 Part C) |
| Layer node missing from tree | file not in modFiles, `row` wrong, `layerShown()` false — or the layer gates on `player.X.unlocked` that nothing ever sets: give the unlock upgrade `onPurchase()` (N-UNLOCKDEAD) |
| Something runs 20×/sec | custom action-function not registered in `doNotCallTheseFunctionsEveryTick` |
| Numbers explode / game beat in minutes | three causes, check in order: a cap-valued `upgradeEffect` wired into `getPointGen()` (N-CAPMULT), Σ self-scaling exponents in a `gainMult` ≥ 1 (N-SELFTOTAL), or a missing softcap (P12) — fix the formula, then rebalance the era's requires in the brief |
| Passive generation never kicks in, or a fork/custom layer sees it as 0 | `passiveGeneration()` returned a boolean or Decimal (N-PGBOOL): `new Decimal(true)` is 0 and `diff * Decimal` is NaN — return a plain number (`if (hasMilestone(...)) return 1`) |
| Engine misbehavior you can't explain | check `references/core/07` Part B for deprecated features (challenge `goal:`, `goalTooltip`) |
| **Upgrades buy fine but nothing in the game changes** | the classic generated-game failure: their `effect()` is never consumed (N-UNWIRED). Wire each id into a `gainMult`/`gainExp`/`passiveGeneration`/`getPointGen` branch, or drop the `effect()` if it is a token — see handbook 11 §2 |
| A challenge shows no reward text | you wrote `reward:`; the engine renders `rewardDescription` (N-GHOSTFIELD, 11 §6) |
| A challenge can never be beaten, or the completion count is stuck at 1 | you wrote `repeatable:`; use `completionLimit: n`, and `canComplete()` for the win condition |
| An achievement never triggers | you wrote `condition()`; layer achievements are evaluated by `done()` (N-GHOSTFIELD) |
| A layer hook reads `undefined` for `this.layer` / `this.id` | you wrote it as `() =>` — arrows have no own `this`. Use `function() {}` (N-ARROWTHIS) |
| The player's own balance is invisible in a layer | that layer's color is too dark for the page background; the engine renders the amount in it (N-CONTRAST) |
| The game "hangs" on load, or the win screen fires immediately | a top-level throw in mod.js killed every later `var`/`let`, so an endgame constant is `undefined` and `isEndgame()` is true on tick 1 (07 Part F3). `node tools/smoke.js` finds it in one second |
| The currency shows `0.00` for the whole opening | the game starts below 1e-4 and `modInfo.allowSmall` is unset (07 Part F1) |
| The endgame ritual does nothing | `layeradd(x, base)` with a Decimal instead of a plain number — silently a no-op (07 Part F2) |
| A layer's upgrades work but the content is half missing | `row*10 + col` ids collided at col ≥ 10 and the engine dropped entries as duplicate keys — no error (07 Part F5) |
| Prestige grants nothing / the things just bought vanish | a `doReset` calls `layerDataReset` unconditionally — the engine runs it for the layer's own prestige and its row-mates; guard with `row > this.row` (07 Part F17), and hand-copy array/object keep fields (F18) |
| Intermittent broken boots (`TUNING is not defined`, missing layers) | dynamic scripts raced — the IDL property `script.async = false`, never a set-attribute string, and boot waits for every script's onload (07 Part F27; the template loader already does both) |
| The achievements layer is empty and `hasAchievement` is always false | the entries sit on the layer, not inside `achievements: {}` (07 Part F19) |
| The engine's Export button does nothing (console: InvalidCharacterError) | `exportSave()` is Latin1-only and the save holds non-ASCII — ship a mod-side UTF-8-safe export/import pair (07 Part F23) |
| A custom/board layer is unreachable no matter what | its `canReset()` reads only its own state and nothing feeds or unlocks it (D-CANRESETDEAD / 07 Part F28) |
| Six automation milestones, none of them ever fires | the thresholds were computed from an exploding formula and are unreachable; table-drive them per era (07 Part F14) |
| Buying upgrades changes nothing at all | the classic `N-UNWIRED` defect — see handbook 11 §2 |
| The text is half in one language and half in another | missing keys silently fall back to the literal; run `node scripts/i18n_check.js <game>` if you used `js/lang/` (see `references/design/i18n.md`) |
| A number is displayed in one place and applied as another | a real defect: a display showed ×1.5 while the consumer applied ×2.5, and a buyable showed `x^1.5` against an applied `x^1.6`. Read the value out of the same expression the consumer reads |
| Players complain they pay twice for one layer | an upgrade gates a layer that still charges `requires` — switch to a threshold (N-UNLOCKPAYGATE) |
| Nobody knows the hotkey exists | the key is missing from the hotkey's `description` string (N-HOTKEYDESC) |
