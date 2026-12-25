# TMT Game Studio — an agent skill for The Modding Tree

A self-contained [SKILL.md](https://agentskills.io) agent skill that lets an AI agent
**design and ship original, playable, visually distinctive [The Modding Tree](https://github.com/Acamaeda/The-Modding-Tree)
(TMT v2.7) incremental games**.

Version 1.4.0 is a ground-up redesign for modern models: **no 8-question interviews, no
question ledgers, no small/medium/large blueprint quotas, no per-layer component floors.**
Instead, the skill supplies a pre-patched TMT v2.7 engine, crisp API/trap reference docs,
design craft principles, and zero-dependency real-browser verification tools so the model
can spend its intelligence on **mechanics, economy, structure and aesthetics**.

## What changed in 1.4.0 (and why)

Older versions of TMTGG tried to guarantee quality by adding rules: 107 static checks,
23 brief self-checks, K1/K2 effect quotas, fixed blueprints, and a mandatory interview
audited by a question-ledger static rule. In practice, this squeezed games into the same shape
(normal opener → normal branches → static floors → achievement strip) with only resource
names changed.

v1.4.0 cuts everything that blocks a capable model from showing its real capability, and
doubles down on what genuinely makes generated games good:

| Kept & strengthened | Cut |
|---|---|
| Pre-patched TMT v2.7 engine template (`template/`) — loader, buyMax, string-id autobuy, grid row/col, localization hooks, `commaFormat` ≥9e15 fixes | Fixed blueprints (`blueprints.json`), numeric defaults files, `fun-quota.json` |
| Concise Decimal / Layer / Component / UI API docs (`references/core/`) and 40 engine facts (F1–F40) | Interview questionnaire (Q1–Q8, Q4b) and question ledger |
| Acamaeda's design principles (`references/design/author-design.md`) as guidance, not law | `type-registry.json`, `classify.js` routing gates, `types.test.js` |
| New design craft + visual identity guides (`design-craft.md`, `visual-engine.md`) — including **explicit permission to edit engine files** | "Never edit engine files" taboo and stock-look lock-in |
| **Core static checker**: default `static_checks.js` checks only objective technical defects; `--full` optional legacy design hints | Quota-based FAILs on row ratios, layer density, effect kinds |
| **Real browser verification** (`assets/harness/verify_browser.js`): zero-dependency Chrome DevTools Protocol driver that boots the game, plays via real `gameLoop`/`doReset`/`buyUpg`, reloads saves, runs DOM/grid audits, and saves PNG screenshots for the model to inspect with vision | Approximate 850-line Node prestige port (`simulate.js`) and "paste this into your browser console" manual steps |
| Runtime smoke harness (`smoke.js`) — now accepts factory/loop-generated layers and checks the real loaded objects | "Inline object literal only" restriction (`N-FACTORY` FAIL / `S-FACTORY`) |
| Factory/loop layer generation supported in `static_checks.js` core mode | Ledger table `design-brief.md` requirements |

## Requirements

- Any agent tool that loads `SKILL.md` skills (DSH, Claude Code, Codex, Cursor, ZCode, …).
- **Node.js ≥ 18** for `scaffold.js`, `smoke.js`, `static_checks.js` (zero npm packages).
- **Node.js ≥ 22 + Chrome or Edge** for `verify_browser.js` (uses built-in `WebSocket` and
  `fetch` to talk to Chrome DevTools Protocol; zero npm packages). Automatically locates
  Chrome/Edge on Windows/macOS/Linux or takes `--chrome <path>`.

## Install

Build the package (`pack.js` enforces the platform rule that the shipped folder name equals
`SKILL.md`'s `name` field, `tmt-game-generator`):

```bash
node scripts/pack.js
# -> ./dist/tmt-game-generator/  (custom location: node scripts/pack.js --out <dir> --force)
```

Copy `dist/tmt-game-generator/` into your tool's skills directory (e.g. `~/.claude/skills/`,
`.agents/skills/`, `.dsh/skills/`, etc.). Then start a session and ask:

- "Make me an incremental game about deep-sea hydrothermal vents"
- "做一个讲北宋漕运和漕粮调配的声望树游戏"
- "Design a tiny TMT game about fermenting wine, dark and atmospheric"
- Paste your own detailed game spec — 1.4.0 treats it as a design, not an interview form.

## Repository layout

```
SKILL.md                       # the skill itself (concise, principle-driven)
template/                      # TMT v2.7 engine with fixes applied (MIT licenses included)
references/
  core/                        # 00–08 engine & Decimal API references, traps (F1–F40), game catalog
  design/
    design-craft.md            # theme-as-mechanics, topology ideas, pacing principles
    author-design.md           # Acamaeda's design notes distilled (principles, not quotas)
    visual-engine.md           # visual identity, CSS/icon/layout craft, engine-edit invariants
    verification.md            # how to run and extend smoke.js / static_checks.js / verify_browser.js
    engine-defects.md          # known TMT v2.7 defects & template patch status
    i18n.md                    # L(zh, en) bilingual pattern & options-tab switch snippet
assets/harness/
  verify_browser.js            # CDP headless-browser verifier + real-engine greedy playtest + screenshots
  smoke.js                     # fast Node load-time & NaN harness (fresh + maximal save)
  serve.js                     # Cache-Control: no-store static dev server
  dom-audit.js                 # in-page display/DOM sanity audit
  grid-audit.js                # in-page rendered-box counter across layers, subtabs, microtabs
scripts/
  scaffold.js                  # copies template, patches mod.js/index.html, writes tools/ and README
  static_checks.js             # core technical static checks by default; --full for legacy advisory hints
  i18n_check.js                # optional text-layer checker for the legacy js/lang/ pool convention
  pack.js                      # builds dist/tmt-game-generator/
tests/
  run_tests.js                 # end-to-end tests incl. real headless Chrome pass
  fixture-good/, fixture-bad/, fixture-ghost/, fixture-reach/, fixture-maxgate/
```

## Verify this repo

```bash
node tests/run_tests.js
```

If Node ≥ 22 and Chrome/Edge are installed, the test suite also scaffolds a game and runs the
full headless browser verification (boot, greedy playtest, save→reload round-trip, DOM
audits, screenshot output) on it.

## License & credits

- Skill code, docs and tooling: **MIT** — see [LICENSE](LICENSE).
- Bundled engine (`template/`): The Modding Tree, MIT © 2020 Acamaeda — see `template/LICENSE`
  and `template/Prestige-tree-license` (Prestige Tree, MIT © 2020 Jacorb).
