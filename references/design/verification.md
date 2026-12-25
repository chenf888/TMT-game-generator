# Verification & Real-Engine Playtesting

Your goal is **a game that actually works when a human opens it and plays**, not a game that
passes a checklist. Use the three tools in order of cheapest feedback first.

All three tools live in the scaffolded game's `tools/` folder (and also in the skill's
`assets/harness/`). `tools/` is never listed in `modInfo.modFiles`.

---

## 1. `node tools/smoke.js` — 1-second load & NaN harness

Loads the real mod files with engine stubs, plus real `Decimal`.

- **Pass A (fresh save)**: file load throws, duplicate layer ids, `startData()` missing
  `unlocked` or Decimal `points`, hooks returning NaN/undefined/throwing, missing static
  `canBuyMax()`.
- **Pass B (maximal save)**: turns every `hasUpgrade`/`hasMilestone` gate TRUE, grants every
  upgrade/buyable/clickable, executes real `effect()` bodies. This catches crashes hidden
  behind ownership gates (e.g. `m = m * 1.03` on a Decimal inside a milestone branch).

Run after writing each coherent chunk of code. Fix every FAIL. `smoke.js` works with
factories/loops — it checks the real objects passed to `addLayer`.

## 2. `node <skill>/scripts/static_checks.js <game>` — technical static checks (core mode)

By default it runs **core mode**: only technical defects (`Decimal` misuse, `.mod()`,
missing `startData`/`points`, duplicate layer ids, arrow-`this` hooks, broken reset/keep
lifecycles, auto-buy wiping itself, unreachable `tabFormat` slots, unregistered files, etc.).

- **Exit code 1 (FAIL)** = real technical defect → fix the code (or, if you proved a rule
  misparsed valid syntax, note why and confirm via `smoke.js` + `verify_browser.js`).
- **WARN** = high-signal trap hint → inspect it; fix genuine bugs, keep intentional design.
- `--full` runs legacy design-heuristic WARNs (flat-mult share, row ratios, etc.). Optional
  and advisory only — ignore anything that conflicts with your design.

## 3. `node tools/verify_browser.js` — REAL Chrome/Edge verification + screenshots

Uses Chrome DevTools Protocol directly (Node ≥ 22 built-in `WebSocket`/`fetch`, zero npm
dependencies). Finds Chrome or Edge automatically (`--chrome <path>` overrides).

What it does in an isolated temporary browser profile:
1. Starts a `Cache-Control: no-store` static server and opens `index.html` in headless Chrome.
2. Waits for Vue to mount, checks `__bootErrors` (injected by `scaffold.js`) and captures
   **all runtime exceptions, `console.error` calls, and failed network requests**.
3. Runs `dom-audit.js` (NaN/undefined/`[object Object]` text, corrupted exponents, raw
   function source printed on screen, card overflow, empty grids on current tab) and
   `grid-audit.js` (walks every unlocked layer, every microtab family, every subtab and
   counts rendered component boxes — catches invisible empty grids).
4. Fast-forwards the **real engine** (`gameLoop(dt)` + real `doReset` + `buyUpg` +
   `buyBuyable` + `clickClickable` — not a re-implemented formula port) for up to `--play-max`
   simulated seconds and reports: time to first purchase, first unlock and first prestige of
   each layer, and per-tick cost (`avgTickMs`). Default runs at least 300 sim-seconds, stopping
   early once every main prestige layer has been reset at least once.
5. Prestiges each resettable layer through `doReset()`, checks for NaN, then tests
   `save()` → **page reload** → values intact.
6. Saves PNG screenshots to `<game>/tools/shots/` (boot, and with `--give`/`--at`: every
   unlocked layer's tab).

Typical commands:
```bash
node tools/smoke.js
node "E:/path/to/skill/scripts/static_checks.js" .
node tools/verify_browser.js .                                  # early playtest + save/reload
node tools/verify_browser.js . --give "player.points = new Decimal('1e30'); ['a','b'].forEach(l => { player[l].unlocked = true; player[l].points = new Decimal(1000); })"  # late tabs + screenshots
```

**Look at the screenshots with `read_image`!** This is non-negotiable for visual design:
DOM audits cannot tell you a page looks ugly, unbalanced, low-contrast, or like generic
template slop. Open `01-boot.png` and several `layer-*.png` images and judge them with your
own eyes.

### Custom interactions for bespoke mechanics

The greedy bot only understands standard upgrades/buyables/clickables/prestiges. If your
game's core loop is a board puzzle, a deck-builder, a timing minigame, or a multi-step ritual,
write a small script (e.g. `tools/playtest.js`) and run:

```bash
node tools/verify_browser.js . --custom tools/playtest.js
```

`tools/playtest.js` exports `async (page) => ({ ...results })` where `page` provides:
- `await page.evaluate("<js expression or IIFE string>")` — evaluated inside the real game
  page (can `return` an object; runs with `awaitPromise: true` so you can `await` sleeps).
- `await page.wait(ms)`
- `await page.screenshot("name")`
- `page.report(obj)`

Inside `page.evaluate` you have full access to `player`, `layers`, `tmp`, `doReset`,
`buyUpg`, `clickGrid`, `clickClickable`, `startChallenge`, `showTab`, `gameLoop`, `save`,
`Vue` and the DOM (`document.querySelector(...).click()` — clicking real DOM buttons tests
event bindings!). Any throw inside `page.evaluate` fails the verification with the stack.

Example custom script for a grid game:
```js
module.exports = async (page) => {
  await page.evaluate(`(() => {
    clearInterval(interval);              // manual control of ticks
    player.a.unlocked = true;
    showTab('a');
  })()`);
  const out = await page.evaluate(`(async () => {
    const res = [];
    for (let round = 0; round < 5; round++) {
      // click a real grid DOM cell:
      const el = document.getElementById('gridable-a-101') || document.querySelector('.grid .gridable');
      if (el) el.click(); else clickGrid('a', 101);
      gameLoop(0.1);
      res.push({ round, points: player.a.points.toString(), grid0: JSON.stringify(player.a.grid[101]) });
    }
    return res;
  })()`);
  await page.screenshot('minigame-after-5-moves');
  return out;
};
```

### Rules for using verification well
- Test **offline production disabled** during fast-forward (`verify_browser.js` sets
  `options.offlineProd = false`), so fake offline ticks don't mask pacing bugs.
- After fixing bugs found by the browser pass, re-run static checks + `verify_browser.js`.
- After changing CSS or display helpers, re-run `verify_browser.js` to a complete run (a
  display helper that throws in a summary path can crash the end-of-run report).
- Hand off with honest notes: what was measured (early timeline, layer reachability, save
  round-trip), what needs human feel (late-game strategy depth, hours 5–20 pacing).
