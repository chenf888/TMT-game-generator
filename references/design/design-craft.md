# Design Craft — How to Design an Incremental Game That Feels Like *This* Game

Read this when inventing or reshaping a concept. It is **inspiration and craft**, never a
checklist of quotas. The best TMT games do not feel like TMT games with new nouns — they feel
like a game that could only exist in TMT's declarative engine.

---

## 1. Start from a verb and a fantasy, not a tree template

The classic dead end is: *"theme = bees → currencies = honey / wax / pollen → normal →
static → hub."* Nothing about that game plays like beekeeping.

Instead ask:
1. **What does the player DO (or watch happen)?** One sentence with a verb: *"breed a hive
   until winter culls it"*, *"compress geological strata until mountains buckle"*, *"compose
   a chord whose harmonics feed back into each other"*.
2. **What changes qualitatively at minute 2, minute 15, and hour 2?** A structural shift
   (a new board, a new rule of physics, a rewritten formula, a hub that recontextualizes
   the old currencies) beats a bigger exponent every time.
3. **What is the natural topology of the theme?** A tree is one option. Other topologies
   that TMT handles natively:
   - **Radial hub-and-spokes**: one central `type: "custom"` hub layer, spokes unlocked by
     achievements/thresholds, spokes buff the hub.
   - **Stack / sediment**: layers that literally represent depth; `displayRow` offsets and
     `position` compress or invert visual order while keeping reset order logical.
   - **Constellation / branching DAG**: two or three parallel branches at the same row
     (`requires()` reads `player[id].unlockOrder` so parallel branches get progressively
     pricier), `branches: [...]` drawing coloured edges.
   - **Single monolith with eras**: ONE layer with rich internal phases — microtabs that
     unlock new subsystems, era state in `startData()`, rules mutating in `update(diff)`.
     Perfectly valid. Zero forced sub-layers.
   - **No classic tree at all**: `layoutInfo.showTree = false`, custom navigation tabs or
     dashboards, `addNode` interactive buttons for rituals/choices.

## 2. Theme = mechanics, not resource names

Test: **strip the resource names and swap them for "A, B, C". If the game is unchanged, the
theme is only a skin.**

Ways to make the theme structural:
- **Natural ceilings**: exam scores out of 150, battery charge 0–100%, organism maturity.
  Use `type: "custom"` or `softcap(x, cap, 0)` for genuine caps, and make *breaking* a cap
  a narrative event.
- **Physical / logical metaphors in formulas**: pressure = force / area → compression costs
  scale inversely with volume; market supply/demand → producing more of one good depresses
  its price until you diversify.
- **Themed verbs in components**:
  - `grid` (base-100 ids `row*100+col`): crafting inventories, circuit boards, Minesweeper,
    plant cross-breeding, constellation charts, Tetris-like placement.
  - `clickables` with string states: dialogue choices, deck/hand selection, narrative
    branching, state-machine machines (like the official demo's beep/boop machine).
  - `bars` + `update(diff)`: orbital decay, brewing kettles, tides, morale, erosion.
  - `type: "custom"` layers: crafting fusion (combine A and B to make C, no exponential
    prestige formula at all), reputation/faction standings, "prestige by spending X of A
    and Y of B in a ratio" (consumable reset).
  - `raw-html` / custom Vue components: actual canvas minigames, interactive SVG diagrams,
    custom sliders/palettes — all inside a TMT tab.

## 3. Proven ideas worth recombining (NOT a menu to order all of at once)

Pick only what the theme wants; leave the rest out without guilt:

- **Erosion / entropy**: something slowly decays or degrades between resets, and managing
  or embracing the decay is the strategy.
- **Tuning manifold**: allocate one shared pool across several resource exponents — a real
  tradeoff (too many points in A starves B). Avoids pure click-order gameplay.
- **Score-attack / push-your-luck runs**: enter a run, bank what you dared to risk, die or
  cash out. Challenges (`startChallenge` / `onEnter` / `canComplete`) are a built-in vehicle,
  or build it directly with `activeChallenge` + custom UI.
- **Synergy grids / loadouts**: choose 3 of 10 mutually exclusive upgrades (use `canAfford()`
  or `buyUpg` guards on owned slots), turning a linear shopping list into a buildcraft game.
- **Generator recursion / cascade**: outputs feed inputs (A produces B, B produces more A
  but also decays C). Very rich — and very dangerous mathematically: put hard caps or
  log/power compression on every closed feedback cycle and verify with simulation.
- **Achievements with real power**: fewer, sharper achievements whose `effect()` or
  threshold unlocks reshape the economy (P11-style backfill: `player.X.upgrades.push(id)`
  must always be guarded with `!hasUpgrade(...)`).

## 4. Pacing principles (from Acamaeda and real playtests)

- **First meaningful choice in ≤10 seconds.** Not a 60-second clicker warmup before anything
  happens. Even in an idle game, the player should make an interesting choice immediately.
- **A reset must make the next second faster than the last run's first second.** Immediate
  residual power — not only automation 5 milestones later.
- **If a cycle exceeds a minute, each reset pays something.** Either carry-in currency,
  permanent multipliers, kept upgrades, or a new mechanic unlocked per cycle.
- **Costs > softcaps for routine scaling** (`author-design.md`). Players understand "next one
  costs 3× more"; they distrust "you earned 10× less than the label said".
- **Economy detonation vs timewall**: both come from unmeasured feedback loops. Test early
  with `tools/verify_browser.js` (real engine greedy playtest reports time to first purchase
  and first unlock of each layer) and with your own pacing script when the game has bespoke
  mechanics (see `verification.md`).
- **Never force-reset a player's save** or punish them for clever play. Use `fixOldSave` to
  migrate inflated numbers, never `hardReset`.

## 5. Readability & player respect

- Show the currency a tab spends **inside that tab** (`resource-display`, `main-display`, or
  a custom header).
- Never show internal ids, raw decimals, or exponent internals in prose ("raise points^0.5"
  is jargon; "Gain +√points bonus" or themed language is better — though a Formula/Details
  panel for math lovers is a great touch).
- One screen = one clear focus. Put `next action / goal` in plain sight (a progress line, a
  `shouldNotify` glow, or a "Next unlock at …" display-text). Players quit when they don't
  know what to do next.
- Achievements should be visible as goals (dimmed when locked, highlighted when earned —
  the bundled template already does this; don't hide all unearned ones).
- Hotkeys: lowercase `key`, literal or getter `description` containing the key itself, and
  guard `onPress()` with `player[this.layer].unlocked` / `canReset(this.layer)`.
