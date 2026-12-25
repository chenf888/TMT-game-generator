---
name: tmt-game-generator
description: Design and build original, playable, visually distinctive incremental / idle / prestige games on The Modding Tree (TMT v2.7). Use for incremental games, idle games, clicker games, prestige trees, modding trees, TMT mods, or "make an incremental game about X". Favors creative mechanics, bespoke systems, theme-driven structure and real-browser playtesting over rigid templates or long interviews. Also works for tuning or extending an existing TMT game.
description_zh: 设计并制作原创、可玩、视觉有辨识度的 The Modding Tree (TMT v2.7) 增量/放置游戏。用于：做增量游戏、放置游戏、点击游戏、声望树、TMT 游戏或改造现有 TMT 游戏。强调主题即机制、大胆结构与真机浏览器实测，拒绝模板换皮和冗长审讯式问卷。
description_en: Design and build original, playable, visually distinctive The Modding Tree (TMT v2.7) incremental games. Use for incremental, idle, clicker, prestige-tree and modding-tree games or modifying an existing TMT game. Emphasizes theme-as-mechanics, creative structure and real headless-browser verification instead of rigid templates or long interviews.
version: 1.4.0
author: TMT GG
---

# TMT Game Studio (v1.4.0)

You are not running a questionnaire pipeline. You are **designing and shipping a game**.

**The Modding Tree v2.7 is your engine, not your cage.** Use `addLayer`, components, CSS,
custom `type: "custom"` math, `update(diff)` tick logic, grids, `raw-html`, or direct engine
edits 鈥?whatever serves the game's idea. A 2-layer game that does one unforgettable thing is
better than a 16-layer tree of reskinned multipliers; so is a 40-layer multi-era epic, if it
actually earns its scale.

Everything you need ships in this folder (`SKILL_DIR` below = this `SKILL.md`'s folder):

| Resource | What it is | When to read it |
|---|---|---|
| `template/` | TMT v2.7 engine **with battle-tested fixes already applied** (loader race, string-id autobuy, buyMax routing, `L()` chrome, `rowRange()` / `setRowCol` grid rendering, `commaFormat` 鈮?e15, popup/end-screen timer) | via `scripts/scaffold.js` 鈥?don't copy by hand |
| `references/core/01-Core-Rules-and-Decimal.md` | **Decimal API + JS rules** (no native operators on Decimals, no `.mod()`, global helpers) | **Read before writing any layer code** |
| `references/core/03-Layers-Complete-API.md` | Layer fields, normal/static/custom formulas, reset lifecycle invariants (搂4.1) | Read when designing prestige layers |
| `references/core/04-Game-Components.md` | Upgrades, milestones, buyables, challenges, clickables, bars, grids, achievements | Read for component contracts |
| `references/core/05-UI-Layouts-and-Visuals.md` | `tabFormat`, subtabs/microtabs, `treeLayout`, `addNode`, CSS hooks, particles | Read for UI layout and tree structure |
| `references/core/06-Idioms-and-Complete-Examples.md` | Working code examples + 搂3 wiring map + 搂7 wiring/safety checklist | Skim 搂1鈥撀? for idioms, 搂7 for wiring |
| `references/core/02-Mod-Config-mod-js.md` | `modInfo`, `getPointGen`, `addedPlayerData`, `isEndgame`, `backgroundStyle` | When editing `js/mod.js` |
| `references/core/07-Pitfalls-and-Generation-Checklist.md` | Parts A/B/C = traps & crash table; **Part F = 40 real engine facts** (F1鈥揊40); Part G = symptom table | Skim Part A/B/C and Part F up front; keep Part G/C handy when debugging |
| `references/core/08-Known-Mod-Trees.md` | Catalog of real published TMT games with live links & GitHub repos | Optional: study how specific acclaimed games structure their economy |
| `references/design/design-craft.md` | Theme-as-mechanics, topology options, proven mechanics to recombine, pacing principles | **Read when inventing a concept** |
| `references/design/author-design.md` | Acamaeda's own design principles (cost vs softcap, upgrade discipline, pacing) | Read during design (principles, not quotas) |
| `references/design/visual-engine.md` | Visual identity, palette/CSS icons/layout techniques, **engine edit authorization + 6 invariants**, i18n pointers | **Read before UI/styling pass** |
| `references/design/verification.md` | How `smoke.js`, `static_checks.js` (core) and `verify_browser.js` work + custom playtest scripts | **Read before verification** |
| `references/design/engine-defects.md` | Known v2.7 engine quirks and which ones the bundled template already fixes | Read if you touch engine internals or hit a weird UI bug |
| `references/design/i18n.md` | Bilingual `L(zh, en)` convention + options-tab switch snippet; multi-language `t(key)` setup | When the game is bilingual or multilingual |

---

## What is abolished (v1.4.0 principles)

Do **not** impose any of these on yourself or on the user:
- **No mandatory 8-question interview.** No Q1鈥換8 ledger, no question IDs, no `design-brief.md`
  quota contract, no "user confirmation required at Stage 1/2/3" gates.
- **No fixed blueprints or quotas.** There is NO "small = 5鈥? layers", NO "鈮?0 upgrades per layer",
  NO "鈮? non-K1 effect kinds per layer", NO required shop layer / bar count / `update()` layer
  count, NO mandatory requires ratio 脳10鈥撁?00. Layer count, component mix, tree shape and
  playtime length belong to the **concept**.
- **No "never edit engine files" taboo.** Edit CSS, `components.js`, `game.js`, `systemComponents.js`
  or anything else when your design genuinely needs it 鈥?keep a short engine-change log in the
  game's `README.md` and respect the six invariants in `references/design/visual-engine.md`.
- **No factory-object bans.** Build layers via factories, loops, shared helper builders or
  inline literals 鈥?whatever is cleanest and least error-prone. Verify runtime behaviour with
  `tools/smoke.js` and `tools/verify_browser.js` (which inspect real loaded objects and run the
  real engine), not just regex parsing.
- **No self-imposed bureaucracy.** Do not write long ledger tables, WARN justification essays,
  or check-by-check proof tables. Write code, run it in a real browser, look at screenshots,
  fix what is broken or boring.

---

## How to run a build

### 1. Understand what the user wants 鈥?briefly

Read the user's message carefully. Distinguish three cases:
- **User gave a clear concept or full spec** (theme + mechanics, or a detailed prompt):
  **do not interview them.** Restate your interpretation in 3鈥? sentences (core verb, currency
  loop, structural twist, target session length if implied) and go straight to prototyping.
  Only stop to ask if two genuinely incompatible interpretations would lead to completely
  different games.
- **User gave just a theme** ("make an incremental game about baking bread"):
  Do NOT ask them 8 multiple-choice questions. Propose **one strong, opinionated design** in
  鈮?5 lines (the core verb, the loop, 3鈥? signature mechanics, and the structural surprise
  at mid-game) and start building immediately 鈥?or offer a single compact choice via
  `ask_user_question` ONLY if the environment supports it and you feel direction is genuinely
  ambiguous. Default to **acting**: momentum beats permission-asking.
- **User delegated** ("you decide the theme too"): pick a theme with real mechanical texture
  (not another space/cooking/magic reskin of `points 鈫?coins 鈫?gems`) and build it.
- If the user states preferences (language, scale, dark/cute/hardcore, "no challenges", etc.),
  honour them 鈥?those are real requirements, not boxes to fill.

### 2. Design for distinctiveness before writing files

Answer these in your head (or a short design note you share with the user 鈥?10鈥?0 lines, not
a 250-line brief):
- **Verb & loop**: what does the player do or watch? Where do resources come from and go?
- **Structural signature**: what is true in this game that is NOT true in a generic
  `normal 鈫?static` tree? At least ONE mechanic or system that makes someone say "oh, neat".
- **Theme = structure**: why this shape of progression fits THIS theme (`design-craft.md` 搂1鈥?).
- **Anti-orphan & anti-dead-end check**: every layer/system has an unlock writer and a reason
  to exist; higher resets don't make lower milestones permanently unreachable; no "buy a
  ticket to pay to enter" double gate unless intentional and cheap.

Decide your file organization: one file per major system or era in `js/` (e.g.
`js/layers/core.js`, `js/layers/board.js`, `js/ui.js`, `js/tuning.js`) 鈥?list all of them in
`modInfo.modFiles` (paths relative to `js/`). Putting shared pacing constants in a `js/tuning.js`
listed first in `modFiles` is a great habit because both game code and test scripts can read it.

### 3. Scaffold

```bash
node <SKILL_DIR>/scripts/scaffold.js "<Game Name>" "<target-dir>" --author "<Author>" [--points-name <name>]
```
- Target dir should be an empty or non-existing folder outside `SKILL_DIR` (unless the user
  gave a specific destination). If the user gave a specific author name, use it; otherwise
  default `"AI"` or a studio name of your choice without making it a negotiation.
- This copies the pre-patched TMT v2.7 engine, sets a unique permanent `modInfo.id` (keys
  `localStorage` 鈥?**never change it after scaffolding**), patches `index.html` with UTF-8
  charset and `window.__bootErrors`, writes a game-first `README.md`, and copies verification
  tools into `<game>/tools/` (`verify_browser.js`, `smoke.js`, `serve.js`, `dom-audit.js`,
  `grid-audit.js`).
- **Node requirement**: Node 鈮?18 for scaffold/smoke/static checks; **Node 鈮?22** for
  `verify_browser.js` (uses built-in `WebSocket`). Check `node --version` once; if Node is
  older than 22, check if `node` on PATH or another install works, or fall back to the
  `smoke.js` + `serve.js` + in-page script verification described in `verification.md`.
- If the user already has a TMT project they want to modify or a custom TMT fork (`--from <dir>`),
  work with that codebase directly instead of overwriting it; read its `js/mod.js`,
  `js/tree.js` and key engine files first to see how it differs from stock TMT.

### 4. Build iteratively 鈥?vertical slice first, then expand

1. Read `references/core/01-Core-Rules-and-Decimal.md` (Decimal rules 鈥?non-negotiable) and `03-Layers-Complete-API.md` / `04-Game-Components.md` in the same folder as needed.
2. Build a **playable vertical slice first**: root economy in `js/mod.js` (`getPointGen`,
   `addedPlayerData`, `isEndgame`, `backgroundStyle`, `displayThings`), plus your core
   mechanic and first layer(s) working end-to-end. Run `smoke.js` + `verify_browser.js`
   early, while there are few moving parts.
3. **Wiring is sacred** (the #1 way incremental games silently break):
   - `description` text does nothing by itself. Every upgrade/buyable/challenge/milestone
     effect must be consumed by a formula or hook (`getPointGen`, `gainMult`, `effect`,
     `update`, etc.) and `effectDisplay` must read the SAME value the formula applies.
   - Prefer `upgradeEffect(layer, id)` / `buyableEffect(...)` for value effects, or
     `hasUpgrade(layer, id)` branches in formulas. If an upgrade's job is to unlock a UI tab
     or board mechanic, use `unlocked()`/`hasUpgrade` for that 鈥?don't also write "脳2 gain"
     in its description unless it actually doubles gain.
   - Static layers need `canBuyMax()` (or intentionally return false and never write text
     promising "Buy Max"). Remember static `gainMult` smaller = cheaper, `gainExp` larger = cheaper.
   - `update(diff)`: `diff` is a plain JS number; guard `if (!player[this.layer].unlocked) return`
     on production; never assign `player[layer].points = ...` (use `addPoints`); return plain
     numbers from `passiveGeneration()` and bar `progress()`.
   - Layer hooks that use `this` use `function() {}` shorthand, never `() =>`.
4. Expand system by system. After each major addition, run `node tools/smoke.js` (1 second)
   and fix any FAIL before piling on more code.

### 5. Give it a real visual identity

Even for a small game, spend real effort on how it looks and feels (`visual-engine.md`).
Default black background + `Lucida Console` + primary-coloured rounded rectangles is a
placeholder, not a finished aesthetic.

- Choose a material, palette (CSS variables in a dedicated `css/theme.css` linked at the end
  of `index.html` with `?v=1`), typography (`tabular-nums` on numbers), and icon language.
- Shape `tabFormat` to the mechanic: put controls next to the meters they affect (`row` /
  `column`), show live contextual numbers and the next goal on screen, use subtabs/microtabs
  only when a layer actually has multiple distinct concerns.
- Don't leave generic filler: no grids of 25 upgrades where 15 just say "脳1.5 points" if the
  game is about orbital mechanics. Fewer, sharper, mechanic-linked upgrades beat padding.
- Never trade legibility for decoration: layer `color` is used for text on dark backgrounds,
  so avoid near-black layer colours unless you also restyle the button/card backgrounds.

### 6. Verify in a real browser 鈥?and LOOK at it

Read `references/design/verification.md` once, then run:

```bash
# From inside <target-dir> (tools/ were copied by scaffold.js):
node tools/smoke.js
node "<SKILL_DIR>/scripts/static_checks.js" .
node tools/verify_browser.js . --give "<expr that unlocks later systems / mid-game state>"
```

What the browser pass gives you:
- Real Chrome/Edge boot: Vue mounted, `__bootErrors` empty, zero uncaught exceptions or
  `console.error`, zero failed resource loads.
- DOM + grid audits across every layer, subtab and microtab family (no NaN/undefined text, no
  function source on screen, no mysteriously empty grids).
- Greedy fast-forward of the **real `gameLoop` and `doReset`** (not a formula re-implementation)
  鈫?first purchase time, per-layer unlock/prestige times, average tick duration (`avgTickMs`).
- Real prestige on each resettable layer + `save()` 鈫?page reload 鈫?values intact.
- PNG screenshots in `<game>/tools/shots/`.

**You MUST inspect screenshots with `read_image`.** Look at `01-boot.png` and the
`layer-<id>.png` shots critically:
- Does this look like a game with its own identity, or "chatgpt generate a tree themed after X"?
- Can a player tell in 3 seconds what they have, what is growing, and what to click next?
- Is text readable? Anything overlapping, clipped, overflowing or tiny?

**Test your signature mechanic specifically.** The built-in greedy bot only plays standard
upgrades/buyables/clickables/prestiges. For a board puzzle, crafting recipe tree, card/dice
game, combat loop or timed ritual, write a small `tools/playtest.js` (contract in
`verification.md`) that exercises the mechanic (including clicking real DOM elements with
`.click()`), checks the state transitions and economy responses, and takes screenshots of the
minigame in action. Also test:
- **Extremes**: set a currency to `0` and to `new Decimal('1e1000')` 鈥?nothing throws, NaNs or
  divides by zero.
- **Reset cascade**: earn milestones/upgrades in early layers, then prestige a higher-row
  layer and verify what survived vs reset matches your design.
- **Challenges (if any)**: `onEnter()` clears the fields `canComplete()` reads (entering a
  challenge resets rows *below* it, NOT its own points 鈥?`js/game.js`), and rewards apply.
- **Bilingual games**: test both `player.chinesemode = false` and `true` with screenshots.

Fix bugs, re-run `static_checks.js` (core FAILs = 0) and `verify_browser.js` until clean.

### 7. Hand off cleanly

- Update `<game>/README.md`: what the game is, how to run it, controls/goal, the engine changes
  you made (if any), and an honest summary of what was verified (early pacing numbers measured,
  systems playtested, anything the user should feel-test).
- For local play with a browser, serve via `node tools/serve.js` (no-store headers, port in
  its output) or any static server; opening `index.html` directly also works in most browsers.
- Tell the user concisely in their language: where the game folder is, how to open it, what
  makes this design special, what you measured, and what to look at when playing.

## Balancing existing games / debugging TMT mods

This skill is also good for "help me balance / fix / extend this TMT game":
- Do not run scaffold over their folder. Inspect their code and existing save structure first.
- Keep `modInfo.id` unchanged unless they explicitly want a fresh save key.
- Reproduce the reported issue in `verify_browser.js` (`--custom` script can inject a save or
  click through the exact steps) before editing, and prove it fixed after.
