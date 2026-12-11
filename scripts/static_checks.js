#!/usr/bin/env node
/*
 * static_checks.js — post-generation static checks for a TMT game folder.
 *
 * Usage:
 *   node static_checks.js <game-folder> [--json]
 *
 * Exit code: 1 if any FAIL finding, else 0. WARNs must be individually accepted
 * with a written reason in the design brief (SKILL.md Stage 5 policy).
 *
 * Rules (ids, levels, provenance):
 *   Hard rules (07-Pitfalls Part A/B, FAIL unless noted):
 *     M-INFO        modInfo object parseable in js/mod.js
 *     M-ID          modInfo.id present (07 rule 3: keys the savefile)
 *     M-FIELDS      modInfo.name / author / pointsName present
 *     M-VER         VERSION present
 *     M-LOG         changelog present
 *     M-WIN         winText present
 *     M-END         isEndgame() present;  M-END-PLACEHOLDER (WARN) template placeholder still in place
 *     M-POINTGEN    getPointGen() present
 *     M-DNC         (WARN) doNotCallTheseFunctionsEveryTick declared
 *     M-FILES       every modInfo.modFiles entry exists on disk
 *     M-UNREG       a modder-scope js file defines addLayer/addNode but is not in modFiles (07 rule 2)
 *     M-VERCMP      (WARN) VERSION.num is unsafe for the engine's STRING comparison (utils/save.js:301):
 *                   a component >= 10 sorts below a single-digit one ("0.10" < "0.9"), and a num
 *                   below what the changelog documents is a downgrade that rewrites every save it
 *                   opens and skips fixOldSave()
 *     C-MOD         `.mod(` call — this engine's Decimal has no .mod (07 Part A 1)
 *     C-RESETBUY    `resetBuyables(` — nonexistent engine function, official-demo bug (07 Part B)
 *     C-EXPANTA     `ExpantaNum` reference — framework-swap mod code copied into a standard game (09 §6)
 *     C-RAWNUM      raw number where a Decimal belongs: cost/requires/purchaseLimit/initialStartPoints (07 Part B)
 *     C-NATIVEOPS   (WARN) native operator applied to a player currency (07 Part A 1)
 *   Design assertions (09 §5 anti-patterns + phase-④ incidents):
 *     D-DUPID       duplicate layer/node id
 *     D-STARTDATA   every real layer's startData() has unlocked + points as new Decimal (07 rule 6)
 *     D-PRESTIGE    normal/static layers have baseResource + baseAmount() + requires (07 rule 7)
 *     D-ROWMISSING  main rows not contiguous from 0 (09 A2 — The Tree of Vote incident)
 *     D-ROW-UNSET   (WARN) main layer without a row property
 *     D-REQLADDER   requires ladder decreases as rows deepen (09 A1 — The Click Tree incident)
 *     D-REQRATIO    (WARN) adjacent-row requires ratio outside the measured x10–x100 band (09 §4 / P2)
 *     D-DUPKEY      same layer-level property defined twice in one addLayer (silent last-wins bug)
 *     D-AUTOCOLLIDE (WARN) two strings in one layer both claim the same automation grant
 *                   (Mario Maker 2 Tree "//冲突点位" incident; 09 P4/P17)
 *     D-PUSHGUARD   (WARN) achievements-backfill .push() without a !has* idempotence guard (09 P11)
 *     D-BRANCH      branches edge points at a nonexistent layer/node id
 *   Phase-⑪ pattern-library guardrails (2026-10-24, P18–P63 merged into 09 §2):
 *     D-SOFTCAPSEG  (WARN) same-line softcap segment whose .gte threshold and .div divisor are
 *                   different Decimal.pow(10, n) constants — the c0v1d u-12 typo class (09 P45)
 *     D-IMPLICITGLOBAL (WARN) assignment to an undeclared 3+ char identifier (mult = ... without
 *                   let/var/const) — leaks to window and collides across layers (09 P45 source)
 *     D-GOALEXHAUST (WARN) goal()/done() whose every return sits inside an if — returns undefined
 *                   past the last branch (c0v1d u-11 goal shape; 09 P18 pairing law)
 *     D-LAYERSHOWNBOOL (WARN) layerShown(){ return "string" } truthy-string trick — make it an
 *                   explicit boolean so visibility audits stay sound (09 P63)
 *     D-KNOCKOUT    (WARN) a doomed/knockout state exists (09 P23) but some main layer never
 *                   references it in unlocked() — knockout would strand that layer visible
 *     D-GACHADATA   (FAIL) player.<id>.<neff|ncalc|gacha|pool|roll|draw…>[…] read somewhere but
 *                   that layer's startData() never declares the array (09 P21 bus contract)
 *     D-FARMCHAL    (WARN) farm challenge (canComplete:false) without countcalc, or an onExit
 *                   that doesn't .max() the banked value (09 P18 regression guard)
 *     D-AUTOINVERT  (WARN) per-tick setBuyableAmount(... .add(1)) auto-buy — never catches up
 *                   offline and hides non-invertible costs; prefer closed-form inverse (09 P27/P54)
 *     D-BATTLELOCK  (WARN) onClick writes a .location while the layer has battle state but no
 *                   canClick guard on that state — players can flee mid-fight (09 P49)
 *     D-QLEDGER     (WARN) design-brief.md missing from the game folder, or its §2 question
 *                   ledger lacks a question ID / holds a blank answer — the "AI decided by
 *                   itself" tripwire (SKILL.md Stage 1 ledger law, Stage 2 check 22)
 *     N-BUYABLEDEAD (WARN) a layer's buyables have no consumer outside their own layer — they
 *                   go stale in later rows, which is why generated games always shipped
 *                   upgrade autobuyers but never buyable ones (user report 2026-10-24;
 *                   09 P4 step 5 autoBuyable / P27/P54)
 *     B-DEPRECATED  (WARN) deprecated features: challenge goal:, goalTooltip/doneTooltip (07 Part B)
 *   Fun-density assertions (handbook 10 §2/§3/§5; phase-⑤b; thresholds in assets/fun-quota.json):
 *     D-EFFECTMONO  (WARN) main layer with >=8 upgrades where >60% are flat multipliers
 *                   (inline constant effect or externally-wired no-effect upgrades) — 10 §2
 *     D-MICROTABS   content items without tabFormat/microtabs: >=16 FAIL, >=10 WARN — 10 §3
 *     D-MECHQUOTA   (WARN) game with >=4 main layers and zero challenges/clickables/bars/grids
 *                   anywhere — 10 §5 mechanic floor
 *     D-NOUPDATE    (WARN) game with >=4 main layers and no update() tick logic — 10 §5
 *   Phase-⑥ second validation (2026-10-02, The Yeast Tree):
 *     M-CHARSET     (WARN) index.html without a charset meta — theme glyphs (×, —, emoji)
 *                   garble on servers that default to latin-1 (the template ships without one)
 *     C-CONTENT1ELEM  1-element content arrays like ["upgrades"] render as NOTHING — the engine's
 *                   row/column content renderer handles bare strings and 2/3-element arrays only
 *   Phase-⑩ browser-verified rules (2026-10-17, The-Solar-Terms-Tree):
 *     M-LAYOUT      (FAIL) layoutInfo missing, or startTab/startNavTab naming a layer that does
 *                   not exist. save.js:13 reads it inside load(); the ReferenceError leaves
 *                   `player` undefined and the page blank, with every other check still green.
 *   Phase-⑦ negative-example rules (2026-10-02 second pass, The Yeast Tree as the bad specimen):
 *     N-ACHVIS      (FAIL) achievementStyle() hides uncompleted achievements with
 *                   visibility:hidden (stock engine default) — always show them, dimmed
 *     N-UNLOCKDEAD  (FAIL) layers gate layerShown() on player[X].unlocked but no mod file
 *                   defines any onPurchase — the tree dead-ends after layer 1
 *     N-UNLOCKTEXT  (WARN) an upgrade whose text promises "Unlock X" (and is not a
 *                   buyable/tab ticket) has neither onPurchase nor a layerShown hasUpgrade ref
 *     N-CAPMULT     (FAIL) a cap-valued upgrade effect (softcap/tolerance constants) is wired
 *                   into getPointGen() — multiplies the base currency by ~1e12+ (y-22 incident)
 *     N-SELFTOTAL   (FAIL ≥1 / WARN ≥0.75) Σ self-scaling exponents a layer wires into its own
 *                   gainMult via player[this.layer].points.pow(p) effects — Σp ≥ 1 compounds
 *                   superlinearly per prestige and explodes within the layer (y summed 1.25)
 *     N-PGBOOL      (WARN) passiveGeneration() returns a bare boolean. The docs promise a plain
 *                   NUMBER: stock v2.7 only coerces true→1 via a temp.js normalization line, and
 *                   new Decimal(true) is ZERO — so forks or custom code reading
 *                   tmp[layer].passiveGeneration as a Decimal silently zero it. Decimals are also
 *                   wrong here: game.js does diff * passiveGeneration, which is NaN for objects.
 *                   Return 1 / 0 / 0.5 — plain numbers only (found via a player report on a
 *                   generated game)
 * Phase-⑧ corpus rules (2026-10-03, from the full numeric archive of 329 real TMT games —
 *   numeric archive's guide §1–§2). Every threshold below is a MEASURED corpus value,
 *   not a guess:
 *     N-UNWIRED    (FAIL) an upgrade defines effect() but its id is referenced NOWHERE else in
 *                   the mod files — the effect is never read and buying it changes nothing.
 *                   Corpus: 7,472 of 13,746 upgrades (54.4%) have no effect() of their own
 *                   because their power is wired into gainMult/gainExp/passiveGeneration instead;
 *                   only 2 of 1,156 layers do that wiring inside their own file. This is the
 *                   #1 way a generated TMT game runs perfectly and does nothing.
 *     D-LOCALWIRE  (WARN) a main layer with >=3 effect-bearing upgrades whose production
 *                   hooks reference NONE of them. The hook set is DERIVED from the layer
 *                   (every top-level method minus display/lifecycle ones), so a refactor that
 *                   moves the multipliers into zoneList() — or any new method — cannot blind it
 *     N-GHOSTFIELD (WARN) component keys the engine never reads: challenges{reward, repeatable,
 *                   canBypass, countTowardsCompletion}, milestones{persistent},
 *                   achievements{condition, secret}, layer{grids}. Grounded in the engine
 *                   source, NOT in corpus absence: js/components.js:148 renders
 *                   rewardDescription (not reward) and js/technical/layerSupport.js:109-110
 *                   defaults completionLimit to 1, so challenges ARE repeatable.
 *     D-EFFECTSHAPE (WARN) all of a layer's effects are flat multiplies — corpus op frequencies
 *                   are pow 4,830 / add 3,364 / log 3,350 / mul 1,652 / softcap 39
 *     D-COSTSPAN   (WARN) a layer's literal costs span <3 orders of magnitude — corpus: 38.7% of
 *                   the 5,038 literal costs are >=1e10; real ladders span 6+ orders
 * Handbook-12 rules (2026-10-03) — design notes by Acamaeda, the author of TMT
 *   (2020-10 .. 2023-04), collected in references/design/12-Author-Design-Wisdom.md.
 *   These outrank the corpus statistics where the two disagree.
 *     N-ARROWTHIS   (FAIL) a layer/component hook written as an arrow function whose body
 *                   uses `this`. Arrows have no own `this`, so this.layer / this.id are
 *                   undefined and the component context is lost ("Don't use the () =>
 *                   notation because you can't use the 'this' keyword", 2020-10-07).
 *     N-CONTRAST    (WARN, aggregated) layer colors too dark to read as TEXT on the page
 *                   background #0f0f0f (css/general-style.css:5). The engine renders the
 *                   layer's currency amount in this color (js/components.js:239), so a dark
 *                   color hides the player's own balance. The opposite direction (pale color
 *                   behind the near-white upgrade-button highlight, js/components.js:176) is
 *                   design guidance, not a defect: the tree node needs a LIGHT color behind
 *                   dark text (css/tree-node.css:7), so the two uses cannot both be satisfied
 *                   by one value without restyling ("your layer colors make the text hard to
 *                   read", 2023-04-17).
 *     N-UNLOCKPAYGATE (WARN, aggregated) an upgrade whose job is to admit the player to a
 *                   layer that still charges a `requires` toll — pay twice, second price
 *                   invisible ("not good to have to buy an upgrade to unlock something you
 *                   also have to pay to use", 2022-06-26). Use a threshold instead.
 *     N-HOTKEYDESC  (WARN) a hotkey whose description text omits the key itself
 *                   ("You need to have the key in the description", 2020-10-07).
 * Lifecycle rules (2026-10-04) — from the The Galaxy Nebula postmortem
 * (the Galaxy Nebula generated game's FINDINGS.md). All three of that game's player reports were
 * of ONE shape — each part individually reasonable, the COMBINATION unrecoverable — and all
 * three passed the entire rule set above with 0 FAIL. The rules above check wiring and
 * magnitude; these check what SURVIVES a reset:
 *     N-MSDESTROY   (FAIL) a milestone condition reads a field an upper-row reset erases.
 *                   layerDataReset() (game.js:140) rebuilds the layer from startData() and keeps
 *                   only {unlocked, forceTooltip, noRespecConfirm, prevTab} + the caller's keep
 *                   list; rowReset() (game.js:136) fires it for every lower-row layer with no
 *                   doReset hook. A milestone demanding 1e8 lifetime floors can never fire,
 *                   because the resets that reach it erase the record it is scored against.
 *     N-AUTOWIPE    (FAIL) an automation hook that can fire while the reset is still
 *                   destructive. The engine calls doReset() from the game loop with NO player
 *                   toggle in the path (game.js:369/:378), and resetsNothing() (game.js:211) is
 *                   the only brake. THE INVARIANT: autoPrestige's condition must IMPLY
 *                   resetsNothing's — compare milestone SETS, not numbers. 52 of 98 automated
 *                   layers in that game wiped their own supply every frame. (WARN) a keep list
 *                   preserving an "auto" flag that no code ever reads, so "toggleable" is an
 *                   empty promise.
 *     N-POINTSWRITE (FAIL static / WARN normal) update() assigning player[layer].points instead
 *                   of going through addPoints() (game.js:165), the only writer of best/total.
 *                   On a static layer it is far worse: the reset gain is
 *                   `…floor().sub(player[layer].points).add(1)` (game.js:24), so every trickled
 *                   floor is one the next prestige cannot bank. Only ASSIGNMENT is a defect —
 *                   TMT's Decimal is immutable, so `points.add(1).pow(0.5)` is a read.
 *     N-STATICMAX   (FAIL) a static layer with no canBuyMax(): getResetGain() short-circuits to 1
 *                   (game.js:21) and doReset() clamps the payout to 1 (game.js:186), so the layer
 *                   banks exactly ONE floor per prestige and its whole upgrade ladder is dead.
 * Phase-⑨ structural rules (2026-10-17) — from three generated games read against their own
 *   design briefs (The True Color Tree, The Truth Tower, The Ties-Tree). Each of these defects
 *   shipped with 0 FAIL from all 68 rules above, because none is visible in the source of a
 *   single component: they are properties of a whole layer, of a whole file set, or of the
 *   economy's trajectory (that last class is out of a text checker's reach by construction —
 *   see assets/harness/ and references/design/14).
 *     N-FACTORY     (FAIL) addLayer()'s second argument is not an object literal. Every rule
 *                   resolves a layer by locating the `{` after the call, so a factory or a
 *                   shared object reference makes row/startData/components invisible and the
 *                   checker approves an empty shell (True Color Tree: 8 unrelated FAILs)
 *     N-COMPID      (FAIL) two components of one layer share an id. Ids are object keys, so a
 *                   duplicate is last-wins: the earlier definition is unreachable and the
 *                   engine reports nothing (Truth Tower: `row*10+col` collides at col ≥ 10)
 *     N-ALLOWSMALL  (WARN) a value below 1e-4 exists but modInfo.allowSmall is unset, so
 *                   format() prints the game's opening currency as "0.00" (Truth Tower: 1e-64)
 *     N-AUTOFLAG    (FAIL) a layer's text promises an automation flag that no code grants to
 *                   that layer — the milestone sells a chore it never removes (True Color
 *                   Tree: played by hand end to end; Truth Tower: the ladder was dead code)
 *     N-COMPSTYLETHIS (FAIL) componentStyles reads this.id/this.layer. It runs once per LAYER,
 *                   so `this` carries no component id and the call throws on the first tick
 *                   (The Ties-Tree)
 *     N-EFFECTHONEST (WARN, per layer) a displayed multiplier (×1.5 / 1.5x / ^1.5) appears
 *                   nowhere in the layer's code — the readout and the applied value differ
 *                   (Truth Tower: ×1.5 shown against ×2.5 applied; a buyable showed x^1.5
 *                   against an applied x^1.6)
 *     N-MAINSTR     (WARN, aggregated) a non-English language mode is declared but layers still
 *                   render the stock "main-display", which hard-codes You have / (x/sec)
 *                   (The Ties-Tree: the one string the translator cannot reach)
 *     N-SELFTOTAL   (extended, see above) the buyable form of the same budget: a buyable whose
 *                   effect and cost both grow multiplicatively per purchase has feedback
 *                   exponent ln(effect)/ln(cost); at ≥1 it funds its own next purchase
 *                   (True Color Tree: income ∝ income^≈2, peaked at 1e73, beaten in 2.5 h)
 *   Type-profile rules (SKILL.md Q4b, assets/type-registry.json, references/design/13).
 *   These run ONLY when a type is declared, via .tmt-profile.json in the game folder
 *   (written by scaffold.js --type) or the --profile flag; --no-profile turns them off.
 *   A game with no declared type emits no T-* output and every threshold falls back to the
 *   values below — its report is byte-identical to the pre-type checker.
 *     T-CLICKABLE  (FAIL) a clickable with no canClick() and/or no onClick() — the button
 *                  renders but does nothing; (WARN) clickables whose state has no home in
 *                  startData(), so it resets every load. (handbook 10 §6; 07 hard rule 11)
 *     T-GRID       (FAIL) a grid missing getStartData or a rows/cols spec. 22 real files use
 *                  `grid: {` and every one declares both; the old rules counted grids but
 *                  never opened one. (hard rule 10 — ids are base-100)
 *     T-TICKREG    (FAIL) a hook slot pointing at a name no mod file defines and the engine
 *                  does not provide; (WARN) doNotCallTheseFunctionsEveryTick listing such a
 *                  name. M-DNC only ever checked that the declaration EXISTS. (07 rule 4)
 *   Phase-⑪ browser-verified rules (2026-10-24) — the escapes three generated games shipped
 *   past every rule above, each found only by opening the page (SKILL.md Stage 6.5 exists so
 *   the generator finds them first; every rule encodes one such escape permanently):
 *     D-UPDATELOCK   (WARN) production inside update() with no unlocked guard — the engine
 *                    runs update() for LOCKED layers too; layerShown() is a teaser, .unlocked
 *                    is the production gate (The Braille Tree §11.1/§12.3: three layers
 *                    produced from boot until their first reset).
 *     D-CANRESETDEAD (FAIL) a custom layer whose canReset() reads only its own state, with
 *                    no external producer of its points and no unlocked writer anywhere —
 *                    the engine opens a custom layer only when canReset() is true, so the
 *                    layer can never be opened (The Braille Tree §12.2: the six/eight
 *                    board deadlock).
 *     D-GRIDZERO     (WARN) a board's target list is first filled by a loop whose counter
 *                    starts at 0 and is used as a mask — a fresh save's board IS the empty
 *                    mask, so the first "match" is free (The Braille Tree §12.8: the
 *                    untouched eight-dot grid counted as matched; first prestige for free).
 *     C-CONTENTSTR   (FAIL) a tab/microtab `content:` property given a bare string naming
 *                    a component — the engine iterates content as a LIST and renders the
 *                    string per character (The Braille Tree §12.4: "u", "p", "g"…).
 *   Phase-⑫ late-game display & engine-API rules (2026-12-12, The Riemann Theorems Tree
 *   whole-game bug hunt — every rule encodes a defect that shipped past all rules above):
 *     D-TEXTCODE     (FAIL) a prose string literal contains raw JavaScript (player./new
 *                    Decimal()/tmp[) — a code expression was baked into player-facing text
 *     N-TEXTSTYLE    (WARN) method-call notation in prose (".log10", ".pow(") — reads as code
 *     N-TEXTSCI      (WARN) scientific notation in prose ("1e4") — amounts print in full digits
 *     N-AUTOBUYGUARD (FAIL) autoUpgrade present with no ownership guard: the autobuyer passes
 *                    STRING ids while clicks pass numbers, so buyUpg()'s includes(id) re-buys
 *                    and re-charges every click-bought upgrade (engine patch or canAfford guard)
 *     N-BUYMAXDEAD   (FAIL) a buyable defines buyMax() but nothing can reach it — stock
 *                    buyBuyable() never calls buyMaxBuyable() in v2.7
 *     N-MULTROUND    (WARN) effectDisplay() formats a fractional multiplier with formatWhole()
 *                    — ×1.1 prints as "×1"
 *     N-SINGLETAB    (WARN) object-form tabFormat with exactly one key renders a lone subtab
 *                    button labelled with that key
 *     N-LANGCHROME   (WARN) a language mode exists but engine chrome is hard-coded English
 *   Phase-⑫ render & wiring rules (2026-12-12, The-Softcap-Tree audit — all six were green on
 *   every other gate while the game shipped broken):
 *     N-TABSLOTROWS  (FAIL) ["upgrades", [ids…]] passes component ids where the renderer
 *                    expects ROW numbers (cell id = row*10+col) — every list renders EMPTY
 *     N-PROMISEDEAD  (WARN) an upgrade without effect() / a milestone effectDescription that
 *                    promises ×N / double / rate and whose id no consumer ever reads
 *     N-MSDONE       (WARN) milestone requirementDescription number != its done() threshold
 *     N-GRIDIDDOMAIN (WARN) grid ids that can never render: id 0 (row 0/col 0) and, on an
 *                    unpatched setRowCol, ids ending in 0 (column 10)
 *     N-MINCLAMP     (WARN) a currency accumulator clamped with .min(<non-zero>) — a hidden
 *                    hard ceiling, contradicting a "no hard caps" design
 *     N-REGDEAD      (WARN) a grant-registry key missing from every consumer key array —
 *                    counted as owned, applied by nothing (trap purchase)
 *   Phase-⑬ reachability & bilingual rules (2026-12-12, The-Ouroboros-Tree feedback round —
 *   every one of these shipped past all existing gates):
 *     N-COMPREACH    (WARN) a component group defined on a layer whose custom tabFormat/
 *                    microtabs never renders it (the ri-Pebbles bug: a buyable whose effect
 *                    was wired into the root formula, with no tab anywhere to buy it)
 *     N-LGARITY      (FAIL <2 args / WARN >2) lg() called with the wrong number of branches —
 *                    a one-argument call returns undefined in EVERY language ("undefinedundefined")
 *     N-LGDRIFT      (WARN) an lg() call whose zh and en branches state different numbers
 *                    (a retune updated one branch only: 1e9 vs 2.5e9)
 *     N-DECNATIVE    (FAIL) a native *, /, +, - applied to a variable declared as a
 *                    Decimal — it becomes a plain NaN and the next .times() throws, but
 *                    only once the branch is reached (The-Hundred-Days-Tree tuning.js:298
 *                    `m = m * 1.03`, behind a milestone; found by smoke pass B)
 *   (N-LGARITY/N-LGDRIFT run only when the game defines its own two-parameter lg();
 *   games using plain ternaries are untouched. N-DECNATIVE measured 1 hit / 0 false
 *   positives across 20 real games — the one hit was the shipped crash.)
 *   (N-HOTKEYDESC now reads object-form hotkeys too, and warns when an entry has no
 *   description at all; D-IMPLICITGLOBAL treats every engine-declared global as known.
 *   N-UNWIRED and N-PROMISEDEAD strip unlocked() bodies before matching consumers — an
 *   unlock chain is not an effect consumer.)
 *
 *   Type gating: the locked type's acceptance.exemptRules are skipped entirely — notably
 *   passive-prestige is exempt from D-NOUPDATE, because having no tick is that type's correct
 *   shape. D-MECHQUOTA also narrows to challenges-only for passive-prestige.
 *
 *   Thresholds are read at run time from assets/fun-quota.json:
 *   staticCheckThresholds for the global ones, byBlueprint[<blueprint>] for the per-scale
 *   ones (maxK1SharePerLayer, microtabsRequiredAtContentItems). The literals in this file are
 *   only the fallback for running the checker without the skill's assets folder.
 *   --profile <typeId> forces a type; --no-profile forces the untyped behaviour.
 *
 * The scanner is comment/string/template-literal aware (same pitfalls catalogued in
 * crawl/extract_metrics.js: apostrophes in comments, CR line endings, interpolation braces).
 * No third-party dependencies. Node >= 18.
 */
"use strict";

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const flagSet = new Set();
const optVals = {};
const positionals = [];
for (let i = 0; i < args.length; i++) {
    const a = args[i];
    // --profile takes a value, so consume the next token: without this, a naive
    // "first non-flag" scan would pick the profile id up as the game directory.
    if (a === "--profile") { optVals["--profile"] = args[++i]; continue; }
    if (a.startsWith("--")) { flagSet.add(a); continue; }
    positionals.push(a);
}
const asJson = flagSet.has("--json");
const profileOff = flagSet.has("--no-profile");
const profileFlag = optVals["--profile"] || null;
const gameDir = positionals[0];
if (!gameDir) {
    console.error("Usage: node static_checks.js <game-folder> [--json] [--profile <typeId>] [--no-profile]");
    process.exit(2);
}
const jsDir = path.resolve(gameDir, "js");
if (!fs.existsSync(path.resolve(gameDir, "index.html")) || !fs.existsSync(path.join(jsDir, "mod.js"))) {
    console.error(`ERROR: ${path.resolve(gameDir)} does not look like a TMT game (need index.html and js/mod.js).`);
    process.exit(2);
}

// ---------------------------------------------------------------------------
// game-type profile
// The type is orthogonal to the blueprint; both come from the .tmt-profile.json that
// scaffold.js --type/--blueprint writes. Absent that file (or with --no-profile) every
// threshold below falls back to its hardcoded value and every rule runs — a game with no
// declared type is checked exactly as it was before types existed.
// ---------------------------------------------------------------------------
function readJsonQuiet(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (_) { return null; } }

const REGISTRY = readJsonQuiet(path.resolve(__dirname, "..", "assets", "type-registry.json"));
const FUN_QUOTA = readJsonQuiet(path.resolve(__dirname, "..", "assets", "fun-quota.json"));

const profile = profileOff ? null : readJsonQuiet(path.join(path.resolve(gameDir), ".tmt-profile.json"));
const PROFILE_TYPE = profileFlag || (profile && profile.type) || null;
const PROFILE_BP = profile && profile.blueprint;
const EXEMPT = new Set(
    PROFILE_TYPE && REGISTRY && REGISTRY.types && REGISTRY.types[PROFILE_TYPE]
        ? (REGISTRY.types[PROFILE_TYPE].acceptance.exemptRules || [])
        : []
);
const PROFILE_MODIFIERS = new Set((profile && profile.modifiers) || []);

// assets/fun-quota.json is the single authority for thresholds; the literals below are only
// the fallback for when the skill is used without its assets folder.
const TQ = (FUN_QUOTA && FUN_QUOTA.staticCheckThresholds) || {};
const BPQ = (PROFILE_BP && FUN_QUOTA && FUN_QUOTA.byBlueprint && FUN_QUOTA.byBlueprint[PROFILE_BP]) || {};
const TH = {
    effectMonoUpgradeFloor: TQ.effectMonoUpgradeFloor || 8,
    effectMonoK1Share: BPQ.maxK1SharePerLayer || TQ.effectMonoK1Share || 0.6,
    // A smaller "required at" number is a STRICTER bar: a large game should warn
    // no later than the global 10, not at 12–14. Take the minimum, not the
    // blueprint value blindly (the old code raised the bar for big blueprints).
    microtabsWarn: Math.min(
        BPQ.microtabsRequiredAtContentItems || Infinity,
        TQ.microtabsWarnAtContentItems || 10),
    microtabsFail: Math.min(
        BPQ.microtabsRequiredAtContentItems || Infinity,
        TQ.microtabsWarnAtContentItems || 10) + 2,
    mechQuotaMinMainLayers: TQ.mechQuotaMinMainLayers || 4,
    effectShapeMinEffects: TQ.effectShapeMinEffects || 5,
    costSpanMinUpgrades: TQ.costSpanMinUpgrades || 8,
    costSpanMinOrders: TQ.costSpanMinOrders || 3,
    costSpanMinOrdersStatic: TQ.costSpanMinOrdersStatic || 1,
    localWireMinEffects: TQ.localWireMinEffects || 3,
};

// ---------------------------------------------------------------------------
// findings
// ---------------------------------------------------------------------------
const findings = [];
function add(level, rule, file, idx, msg, fix) {
    if (EXEMPT.has(rule)) return; // the locked type declares this rule inapplicable to it
    findings.push({ level, rule, file: path.relative(path.resolve(gameDir), file).replace(/\\/g, "/"), line: idx == null ? null : lineOf(fileRecs.get(file).lines, idx), msg, fix: fix || null });
}
const FAIL = "FAIL", WARN = "WARN", PASS = "PASS";
function pass(rule, msg) { if (EXEMPT.has(rule)) return; findings.push({ level: PASS, rule, file: null, line: null, msg, fix: null }); }

// ---------------------------------------------------------------------------
// source scanning: comment/string/template-aware
// states: 0 code, 1 string, 2 template, 3 comment
// ---------------------------------------------------------------------------
function scanSource(src) {
    const n = src.length;
    const clean = src.split("");
    const mask = new Uint8Array(n);
    let i = 0;
    while (i < n) {
        const ch = src[i], next = i + 1 < n ? src[i + 1] : "";
        if (ch === "/" && next === "/") {
            const start = i;
            while (i < n && src[i] !== "\n") i++;
            for (let j = start; j < i; j++) { clean[j] = " "; mask[j] = 3; }
            continue;
        }
        if (ch === "/" && next === "*") {
            const start = i;
            i += 2;
            while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
            i = Math.min(n, i + 2);
            for (let j = start; j < i; j++) { clean[j] = src[j] === "\n" ? "\n" : " "; mask[j] = 3; }
            continue;
        }
        if (ch === "'" || ch === '"') {
            const q = ch, start = i;
            i++;
            while (i < n) {
                if (src[i] === "\\") { i += 2; continue; }
                if (src[i] === q || src[i] === "\n") { i++; break; }
                i++;
            }
            for (let j = start; j < i; j++) mask[j] = 1;
            continue;
        }
        if (ch === "`") {
            const start = i;
            i++;
            while (i < n) {
                if (src[i] === "\\") { i += 2; continue; }
                if (src[i] === "`") { i++; break; }
                if (src[i] === "$" && src[i + 1] === "{") {
                    i += 2;
                    let d = 1;
                    while (i < n && d > 0) {
                        const c = src[i];
                        if (c === "'" || c === '"') { // nested string inside interpolation
                            const q2 = c; i++;
                            while (i < n && src[i] !== q2 && src[i] !== "\n") { if (src[i] === "\\") i++; i++; }
                            i++; continue;
                        }
                        if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
                        if (c === "/" && src[i + 1] === "*") { i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++; i = Math.min(n, i + 2); continue; }
                        if (c === "{") d++;
                        else if (c === "}") d--;
                        i++;
                    }
                    continue;
                }
                i++;
            }
            for (let j = start; j < i; j++) mask[j] = 2;
            continue;
        }
        i++;
    }
    return { clean: clean.join(""), mask };
}

function makeLineIndex(src) {
    const lines = [0];
    for (let i = 0; i < src.length; i++) if (src[i] === "\n") lines.push(i + 1);
    return lines;
}
function lineOf(lines, idx) {
    if (idx == null) return null;
    let lo = 0, hi = lines.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lines[mid] <= idx) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
}

// Mask-aware scan for the matching closer of `openChar`, starting AT openChar's index.
function matchBracket(clean, mask, openIdx) {
    const open = clean[openIdx];
    const close = open === "(" ? ")" : open === "{" ? "}" : open === "[" ? "]" : null;
    let d = 0;
    for (let i = openIdx; i < clean.length; i++) {
        if (mask[i] !== 0) continue;
        const c = clean[i];
        if (c === open) d++;
        else if (c === close) { d--; if (d === 0) return i; }
    }
    return -1;
}

// Strip the bodies of named methods (`unlocked(...) { ... }`) from plain text.
// Used by the wiring rules: an upgrade whose only mention is the NEXT upgrade's
// unlocked() chain has no effect consumer at all — buying it changes nothing.
// The non-nested form covers the realistic shape (a one-line `return ...`); a body
// with braces inside is left intact, which errs toward NOT reporting.
function stripMethodBodies(text, name) {
    return text.replace(new RegExp("\\b" + name + "\\s*\\([^)]*\\)\\s*\\{[^{}]*\\}", "g"), " ");
}
const unlockedFreeCache = new WeakMap(); // rec -> clean text with unlocked() bodies stripped
function unlockedFreeText(rec) {
    if (!unlockedFreeCache.has(rec)) unlockedFreeCache.set(rec, stripMethodBodies(rec.clean, "unlocked"));
    return unlockedFreeCache.get(rec);
}

// All regex matches whose start sits in CODE state.
function codeMatches(clean, mask, re) {
    const out = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(clean))) {
        if (mask[m.index] === 0) out.push(m);
        else re.lastIndex = m.index + 1;
    }
    return out;
}

// Extract top-level calls like addLayer("id", {...}) / addNode("id", {...}).
function extractCalls(rec, callName) {
    const { clean, mask } = rec;
    const results = [];
    const re = new RegExp("\\b" + callName + "\\s*\\(", "g");
    let m;
    while ((m = re.exec(clean))) {
        if (mask[m.index] !== 0) continue;
        const openParen = m.index + m[0].length - 1;
        const closeParen = matchBracket(clean, mask, openParen);
        if (closeParen < 0) break; // unbalanced — let syntax checks elsewhere handle it
        const args = clean.slice(m.index, closeParen + 1);
        const idM = args.match(new RegExp("^" + callName + "\\s*\\(\\s*[\"']([^\"']+)[\"']"));
        results.push({
            id: idM ? idM[1] : null,
            code: args,
            start: m.index,
            end: closeParen + 1,
        });
        re.lastIndex = closeParen + 1;
    }
    return results;
}

// Collect all string-literal contents (single/double quotes + template text).
function stringLiterals(rec, from, to) {
    const { src, mask } = rec;
    const out = [];
    let i = from, cur = null, buf = "";
    const flush = () => { if (cur !== null && buf) out.push(buf); cur = null; buf = ""; };
    while (i < to && i < src.length) {
        const st = mask[i];
        if (st === 1 || st === 2) {
            if (cur !== st) flush();
            cur = st;
            buf += src[i];
        } else flush();
        i++;
    }
    flush();
    return out;
}

// ---------------------------------------------------------------------------
// load files
// ---------------------------------------------------------------------------
const fileRecs = new Map(); // abs path -> {src, clean, mask, lines}
function loadRec(file) {
    if (fileRecs.has(file)) return fileRecs.get(file);
    const src = fs.readFileSync(file, "utf8");
    const { clean, mask } = scanSource(src);
    const rec = { src, clean, mask, lines: makeLineIndex(src) };
    fileRecs.set(file, rec);
    return rec;
}

const modJsPath = path.join(jsDir, "mod.js");
const modRec = loadRec(modJsPath);

// modInfo.modFiles
const ENGINE_FILES = new Set(["components.js", "game.js", "utils.js"]);
const ENGINE_DIRS = new Set(["technical", "Demo", "utils"]);
function walkModderFiles(dir) {
    let out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) { if (!ENGINE_DIRS.has(ent.name)) out = out.concat(walkModderFiles(p)); }
        else if (ent.isFile() && ent.name.endsWith(".js") && !ENGINE_FILES.has(ent.name)) out.push(p);
    }
    return out;
}
const allModderCandidates = walkModderFiles(jsDir);

// parse modInfo
function extractModInfo(rec) {
    const m = rec.clean.match(/modInfo\s*=\s*\{/);
    if (!m || rec.mask[m.index] !== 0) return null;
    const open = m.index + m[0].length - 1;
    const close = matchBracket(rec.clean, rec.mask, open);
    if (close < 0) return null;
    return { code: rec.clean.slice(open, close + 1), start: open, end: close + 1 };
}
const modInfo = extractModInfo(modRec);

let modFilesList = [];
if (modInfo) {
    const mf = modInfo.code.match(/modFiles\s*:\s*\[([^\]]*)\]/);
    if (mf) {
        let mm;
        const qre = /["']([^"']+)["']/g;
        while ((mm = qre.exec(mf[1]))) modFilesList.push(mm[1]);
    }
}
const modFilesAbs = new Set(modFilesList.map((f) => path.resolve(jsDir, f)));

// ---------------------------------------------------------------------------
// mod.js checks
// ---------------------------------------------------------------------------
if (!modInfo) {
    add(FAIL, "M-INFO", modJsPath, 0, "no parseable `modInfo = {...}` object in js/mod.js", "Restore the modInfo object (references/core/02).");
} else {
    if (!/\bid\s*:\s*["'][^"']+["']/.test(modInfo.code))
        add(FAIL, "M-ID", modJsPath, modInfo.start, "modInfo.id is missing — saves would key off name-author instead", "Add id: \"<unique-slug>\"; set it once and never change it (07 rule 3).");
    else pass("M-ID", "modInfo.id present");

    const missingFields = ["name", "author", "pointsName"].filter((f) => !new RegExp("\\b" + f + "\\s*:").test(modInfo.code));
    if (missingFields.length)
        add(FAIL, "M-FIELDS", modJsPath, modInfo.start, "modInfo missing: " + missingFields.join(", "), "Set every modInfo field (references/core/02).");
    else pass("M-FIELDS", "modInfo.name/author/pointsName present");

    if (!/offlineLimit\s*:/.test(modInfo.code))
        add(WARN, "M-OFFLINE", modJsPath, modInfo.start, "modInfo.offlineLimit not set", "Set offlineLimit: 1 (hours); do not balance around long offline time (07 rule 17).");
    else pass("M-OFFLINE", "modInfo.offlineLimit present");
}

// M-CHARSET — index.html must declare a charset (phase-⑥ second validation incident)
try {
    const indexHtml = fs.readFileSync(path.resolve(gameDir, "index.html"), "utf8");
    if (!/charset/i.test(indexHtml))
        add(WARN, "M-CHARSET", path.resolve(gameDir, "index.html"), null, "index.html has no <meta charset> — theme glyphs (x, em-dash, emoji) garble on servers that serve latin-1 by default", 'Add <meta charset="utf-8" /> right after <head>.');
    else pass("M-CHARSET", "index.html declares a charset");
} catch (e) { /* unreadable index.html — not this rule's job */ }

// C-CONTENT1ELEM — 1-element content arrays render as NOTHING (phase-⑥ second validation:
// tabFormat [["microtabs","stuff"], ["upgrades"]] silently showed an empty layer — the engine's
// row/column content renderer handles bare strings and 2/3-element arrays only).
const CONTENT_COMPONENTS = new Set(
    ("main-display|prestige-button|resource-display|blank|raw-html|display-text|display-image|row|column|toggle|text-input|slider|drop-down|microtabs|bar|infobox|grid|tree|upgrades|milestones|challenges|achievements|buyables|clickables|upgrade-tree|buyable-tree|clickable-tree|layer-proxy|respec-button|master-button|sell-one|sell-all|upgrade|milestone|challenge|buyable|clickable|achievement|gridable|h-line|v-line").split("|"));
(function scanContent1Elem(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== "Demo") scanContent1Elem(p); // js/Demo is engine-shipped, not modder code
            continue;
        }
        if (!e.name.endsWith(".js")) continue;
        const rec1 = loadRec(p);
        const re1 = /\[\s*(["'])([A-Za-z][A-Za-z-]*)\1\s*\]/g;
        let m1;
        while ((m1 = re1.exec(rec1.clean))) {
            if (rec1.mask[m1.index] !== 0) continue;
            if (!CONTENT_COMPONENTS.has(m1[2])) continue;
            // `content: ["upgrades"]` is the whole content list — correct, and the only way
            // to give a microtab a single component. The bug is a 1-element array used as
            // an ITEM inside a list, e.g. tabFormat: ["main-display", ["upgrades"]].
            const before = rec1.clean.slice(Math.max(0, m1.index - 24), m1.index);
            if (/content\s*:\s*$/.test(before)) continue;
            add(FAIL, "C-CONTENT1ELEM", p, m1.index, "content item [\"" + m1[2] + "\"] is a 1-element array — the engine renders NOTHING for it", "Use the bare string \"" + m1[2] + "\" or a 2/3-element array [\"" + m1[2] + "\", data] in tabFormat/microtab content.");
        }
    }
})(jsDir);

// N-TABSLOTROWS — a grid component's `data` argument is a ROW LIST, not an id list.
// The stock renderer builds each cell id as `row*10 + col` (components.js: `v-for="row in
// (data === undefined ? tmp[layer].upgrades.rows : data)"` then `row*10+col`), so passing
// the ids you defined — ["upgrades", [11, 12, 13]] — looks up 110…113 and renders an EMPTY
// layer. Legal shapes: the bare string "upgrades", or row numbers ["upgrades", [1, 2]]
// (ids 11-15 / 21-25). Found on The-Softcap-Tree 2026-11-22: all 24 slots in 9 layers were
// id lists, every upgrades/buyables list rendered blank, and static/smoke/sim were all green.
let tabSlotHits = 0; // module-level: the scanner recurses into subdirectories
(function scanTabSlotRows(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== "Demo") scanTabSlotRows(p); // js/Demo is engine-shipped
            continue;
        }
        if (!e.name.endsWith(".js")) continue;
        const rec1 = loadRec(p);
        const re1 = /\[\s*["'](upgrades|buyables|clickables|challenges|achievements)["']\s*,\s*\[([0-9][0-9,\s]*)\]\s*(?=[,\]])/g;
        let m1;
        while ((m1 = re1.exec(rec1.clean))) {
            if (rec1.mask[m1.index] !== 0) continue;
            const nums = m1[2].split(",").map((s) => Number(s.trim())).filter((n) => !isNaN(n));
            if (!nums.length || Math.max(...nums) <= 9) continue; // row numbers are 0..rows
            tabSlotHits++;
            add(FAIL, "N-TABSLOTROWS", p, m1.index,
                `content slot ["${m1[1]}", [${nums.join(", ")}]] passes COMPONENT IDS where the engine expects ROW NUMBERS — the renderer builds cell ids as row*10+col, so it looks up ${nums[0] * 10 + 1}… and renders nothing. Every ${m1[1]} list on this layer is blank while the page still loads and all other checks pass.`,
                `Use the bare string "${m1[1]}" (engine derives rows/cols from the id set), or the row list ["${m1[1]}", [1, 2]] for ids 11-15 / 21-25. Same contract for clickables/challenges/achievements.`);
        }
    }
})(jsDir);
if (!tabSlotHits) pass("N-TABSLOTROWS", "every grid slot passes row numbers (or nothing)");
if (!/\bVERSION\s*=\s*\{/.test(modRec.clean)) add(FAIL, "M-VER", modJsPath, null, "VERSION object missing", "Add let VERSION = { num: \"0.1\", name: \"...\" } (references/core/02).");
else pass("M-VER", "VERSION present");
if (!/let changelog\s*=/.test(modRec.clean)) add(FAIL, "M-LOG", modJsPath, null, "changelog missing", "Add `let changelog = ...` (references/core/02).");
else pass("M-LOG", "changelog present");
if (!/let winText\s*=/.test(modRec.clean)) add(FAIL, "M-WIN", modJsPath, null, "winText missing", "Add `let winText = ...` — shown on the endgame screen.");
else pass("M-WIN", "winText present");
const endgameM = modRec.clean.match(/function isEndgame\s*\(/);
if (!endgameM) add(FAIL, "M-END", modJsPath, null, "isEndgame() missing — the game can never be won", "Add function isEndgame() { return player.<x>.gte(new Decimal(\"...\")) }.");
else {
    pass("M-END", "isEndgame() present");
    if (/e280000000/.test(modRec.clean))
        add(WARN, "M-END-PLACEHOLDER", modJsPath, endgameM.index, "isEndgame still contains the template placeholder target e280000000", "Replace with the design brief's real endgame target.");
}
if (!/function getPointGen\s*\(/.test(modRec.clean)) add(FAIL, "M-POINTGEN", modJsPath, null, "getPointGen() missing — the core economy", "Implement getPointGen() (references/core/02; wiring map references/core/06 §3).");
else pass("M-POINTGEN", "getPointGen() present");
if (!/doNotCallTheseFunctionsEveryTick/.test(modRec.clean))
    add(WARN, "M-DNC", modJsPath, null, "doNotCallTheseFunctionsEveryTick not declared", "Declare it (even empty) — any custom layer action-function must be listed there (07 rule 4).");
else pass("M-DNC", "doNotCallTheseFunctionsEveryTick declared");

// M-VERCMP — VERSION.num is compared to the save's stored version as a STRING.
// utils/save.js:301 reads `if (player.versionType == getModID() && VERSION.num > player.version)`,
// and JS `>` on two strings is lexicographic: "0.10" < "0.9", "0.1.10" < "0.1.9". So a version
// with a component >= 10 makes every later release look OLDER, the migration guard never
// fires, and — worse — line 307 then writes the bogus version back into the player's save.
// The mirror failure is a DOWNGRADE: a build whose VERSION.num is below what the changelog
// already documents rewrites every save it opens and skips fixOldSave(). Both happened in a
// real generated game (regeneration silently re-stamped the mod from 0.3.1 back to 0.1).
{
    const verObj = /\bVERSION\s*=\s*\{/.exec(modRec.clean);
    const numM = verObj ? new RegExp("\\bnum\\s*:\\s*(\"[^\"]*\"|'[^']*'|[0-9][0-9.]*)").exec(modRec.clean.slice(verObj.index, verObj.index + 400)) : null;
    if (!numM) {
        add(WARN, "M-VERCMP", modJsPath, verObj ? verObj.index : null, "VERSION.num not found — save migration cannot be reasoned about", "Set VERSION = { num: \"0.1\", name: \"...\" }.");
    } else {
        const at = verObj.index + numM.index;
        const raw = numM[1];
        const problems = [];
        if (raw[0] !== "\"" && raw[0] !== "'") {
            problems.push(`VERSION.num is the bare number ${raw}, not a string — the engine stores and re-reads it as a string (save.js:307), so the two can disagree about which is newer`);
        }
        const ver = raw.replace(/["']/g, "");
        const parts = ver.split(".");
        for (const p of parts) {
            if (/^\d+$/.test(p) && parseInt(p, 10) >= 10)
                problems.push(`component "${p}" in VERSION.num "${ver}" is >= 10 — the engine compares as text, and "0.1.10" sorts BELOW "0.1.9", so every release after this one would look older and skip fixOldSave()`);
        }
        // downgrade: the changelog already documents a version newer than VERSION.num.
        // Only version-SHAPED tokens count (a "v" prefix, or a dotted number in a
        // heading) — bare numbers in prose ("97 pay-to-enter gates", "10 of 11 upgrades")
        // are not versions, and reading them as one invented phantom downgrades.
        const chM = /let\s+changelog\s*=/.exec(modRec.clean);
        if (chM) {
            const chBody = modRec.src.slice(chM.index, chM.index + 8000);
            const seen = new Set();
            for (const mm of chBody.matchAll(/\bv(\d+(?:\.\d+)+)\b/g)) seen.add(mm[1]);
            for (const mm of chBody.matchAll(/<h[1-6][^>]*>\s*v?(\d+(?:\.\d+)+)\s*</gi)) seen.add(mm[1]);
            const newest = [...seen].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
            if (newest && newest.localeCompare(ver, undefined, { numeric: true }) > 0)
                problems.push(`VERSION.num is "${ver}" but the changelog already documents v${newest} — this build is a DOWNGRADE. It rewrites every save it opens (save.js:307) and skips fixOldSave(), because the text compare "${ver}" > "${newest}" is false`);
        }
        if (problems.length)
            add(WARN, "M-VERCMP", modJsPath, at,
                `VERSION.num is not safe for the engine's string comparison (utils/save.js:301): ${problems.join("; ")}. Version bumps are load-bearing — they gate fixOldSave() and decide whether an old save is migrated or silently overwritten.`,
                'Keep VERSION.num a dot-separated string with every component < 10 and at most two components ("0.1" → "0.9" → "1.0"). Never regenerate a mod without re-reading its changelog: a lower num than the changelog documents downgrades every save that opens the game.');
        else pass("M-VERCMP", `VERSION.num "${ver}" compares correctly as a string`);
    }
}

// ---------------------------------------------------------------------------
// file registration
// ---------------------------------------------------------------------------
for (const rel of modFilesList) {
    const abs = path.resolve(jsDir, rel);
    if (!fs.existsSync(abs))
        add(FAIL, "M-FILES", modJsPath, null, `modFiles entry "${rel}" does not exist on disk (paths are relative to js/)`, "Fix the path or remove the entry (07 rule 2).");
}
for (const f of allModderCandidates) {
    if (f === modJsPath) continue;
    const rec = loadRec(f);
    const defines = codeMatches(rec.clean, rec.mask, /\b(addLayer|addNode)\s*\(/g).length > 0;
    if (defines && !modFilesAbs.has(f))
        add(FAIL, "M-UNREG", f, null, "file defines addLayer/addNode but is not listed in modInfo.modFiles — it will never load", `Add "${path.relative(jsDir, f).replace(/\\/g, "/")}" to modInfo.modFiles (07 rule 2).`);
}

// ---------------------------------------------------------------------------
// whole-file banned patterns (every modder file)
// ---------------------------------------------------------------------------
let minClampHits = 0;
let decNativeHits = 0;
for (const f of allModderCandidates) {
    const rec = loadRec(f);
    for (const m of codeMatches(rec.clean, rec.mask, /\.mod\s*\(/g))
        add(FAIL, "C-MOD", f, m.index, "`.mod(` — this engine's Decimal has no .mod method", "Compute modulo manually (07 Part A 1).");
    for (const m of codeMatches(rec.clean, rec.mask, /\bresetBuyables\s*\(/g))
        add(FAIL, "C-RESETBUY", f, m.index, "resetBuyables() does not exist in the engine (official-demo bug)", "Use respecBuyables(layer) or doReset(layer, true) (07 Part B).");
    for (const m of codeMatches(rec.clean, rec.mask, /\bExpantaNum\b/g))
        add(FAIL, "C-EXPANTA", f, m.index, "ExpantaNum reference — code copied from a framework-swapped mod", "Rewrite with Decimal (09 §6 caveat; 07 Part A 1).");
    for (const m of codeMatches(rec.clean, rec.mask, /\b(cost|requires|purchaseLimit|initialStartPoints)\s*:\s*\d[\d.eE+]*\s*[,}\s]/g))
        add(FAIL, "C-RAWNUM", f, m.index, `raw number where a Decimal belongs: "${m[0].trim().replace(/\s+/g, " ")}"`, "Wrap it: new Decimal(<n>) — or use a string like \"1e10\" for big values (07 Part B).");
    for (const m of codeMatches(rec.clean, rec.mask, /player\s*\[\s*this\s*\.layer\s*\]\s*\.(points|best|total)\s*[-+*/%]|player\s*\[[^\]]+\]\s*\.(points|best|total)\s*[-+*/%]|player\.[A-Za-z_]\w*\.(points|best|total)\s*[-+*/%]/g))
        add(WARN, "C-NATIVEOPS", f, m.index, `native operator applied to a player currency: "${m[0].replace(/\s+/g, " ").trim()}"`, "Use Decimal methods: .add/.sub/.times/.div, .gt/.gte (07 Part A 1).");
    for (const m of codeMatches(rec.clean, rec.mask, /[^a-zA-Z]goal\s*:|goalTooltip|doneTooltip/g))
        add(WARN, "B-DEPRECATED", f, m.index, `deprecated feature used: "${m[0].trim()}"`, "07 Part B: use canComplete() for challenges, dynamic tooltip() for achievements.");
    // N-MINCLAMP — a resource accumulator clamped with .min(<non-zero>) is a HARD wall.
    // A game that promises "no hard ceilings" (Q3 / brief §8 "none") must compress with a
    // hyperbolic tail instead: past the start, x = start * (x/start)^0.5 (or ^0.3 when the
    // clamped value feeds its own gain exponent). The-Softcap-Tree 2026-11-22: stress was
    // .min(1e50) while the brief declared no hard caps — invisible to every other gate.
    for (const m of codeMatches(rec.clean, rec.mask, /player(?:\.[A-Za-z_$][\w$]*|\[[^\]]+\])\s*\.\s*(?:points|best|total|stress|harden)\s*=[^;\n]{0,240}?\.min\s*\(\s*([^)]*?)\)/g)) {
        const arg = (m[1] || "").trim();
        if (/^(?:0|new\s+Decimal\s*\(\s*0\s*\))$/.test(arg)) continue; // clamping negatives is fine
        minClampHits++;
        add(WARN, "N-MINCLAMP", f, m.index,
            `resource accumulator clamped with .min(${arg.slice(0, 40)}) — that is a HARD ceiling on a currency. If the design says "no hard caps" (Q3 / brief §8), this silently contradicts it and freezes every read of the value once reached.`,
            "Replace the clamp with a hyperbolic tail applied after the add: `if (v.gte(CAP)) v = CAP.times(v.div(CAP).pow(0.5))` — growth continues, compressed. Use pow 0.3 when the value feeds its own gain exponent.");
    }
    // N-DECNATIVE — a native operator applied to a variable that was declared as a
    // Decimal. `var m = new Decimal(1); … m = m * 1.03` turns m into a plain NaN and
    // the next .times() throws — but only once that branch is reached. The-Hundred-
    // Days-Tree shipped exactly this behind a milestone: every subject layer's
    // getResetGain threw the moment the player earned 错题本 m2 (found by smoke pass B,
    // 2026-12-12). C-NATIVEOPS watches player currency fields; this watches locals.
    for (const dm of codeMatches(rec.clean, rec.mask, /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+Decimal\s*\(/g)) {
        const name = escapeRe(dm[1]);
        // scan to the end of the enclosing function body
        let depth = 0, end = rec.clean.length;
        for (let i = dm.index; i < rec.clean.length; i++) {
            if (rec.mask[i] !== 0) continue;
            const c = rec.clean[i];
            if (c === "{") depth++;
            else if (c === "}" && --depth < 0) { end = i; break; }
        }
        const base = dm.index + dm[0].length;
        // a re-declaration or a parameter of the same name starts a different variable —
        // stop there rather than guess scopes
        const shadow = codeMatches(rec.clean, rec.mask, new RegExp(
            "\\b(?:(?:var|let|const|function|class)\\s+" + name + "\\b|[(,]\\s*" + name + "\\s*[,)=>]|\\b" + name + "\\s*=>)", "g"))
            .find((s) => s.index >= base && s.index < end);
        const limit = shadow ? shadow.index : end;
        const ops = [
            new RegExp("(?<![\\w$.])" + name + "\\s*[*/](?!=)", "g"),
            new RegExp("(?<![\\w$.])" + name + "\\s*\\+(?![+=])", "g"),
            new RegExp("(?<![\\w$.])" + name + "\\s*-(?![\\-=])", "g"),
            new RegExp("(?<![*])[*]\\s*" + name + "\\b", "g"),
            new RegExp("(?<![*\\w])/\\s+" + name + "\\b", "g"),
            new RegExp("[\\w)\\]]\\s+[+-]\\s+" + name + "\\b", "g"),
        ];
        for (const re of ops) {
            const hit = codeMatches(rec.clean, rec.mask, re).find((s) => s.index >= base && s.index < limit);
            if (!hit) continue;
            decNativeHits++;
            const lineStart = rec.clean.lastIndexOf("\n", hit.index) + 1;
            add(FAIL, "N-DECNATIVE", f, hit.index,
                `"${dm[1]}" was declared as a Decimal but meets a native operator here: ${rec.clean.slice(lineStart, hit.index).trim().slice(-30)}${hit[0]}… — a native *, /, +, - on a Decimal yields a plain NaN, and the next .times()/.add() throws`,
                "Use the Decimal method: `.times(x)`, `.div(x)`, `.add(x)`, `.sub(x)` (07 Part A 1).");
            break;
        }
    }
}
if (!minClampHits) pass("N-MINCLAMP", "no resource accumulator is clamped with .min()");
if (!decNativeHits) pass("N-DECNATIVE", "no Decimal-declared variable meets a native operator");

// ---------------------------------------------------------------------------
// layer-level checks
// ---------------------------------------------------------------------------
const layers = [];  // {id, file, code, start, type, row, requiresNum, requiresDyn, isSide, isUtility}
const nodeIds = new Set();
const layerIds = new Set();
const branchTargets = []; // {id, target, file, idx}

for (const f of allModderCandidates) {
    const rec = loadRec(f);
    for (const n of extractCalls(rec, "addNode")) {
        if (n.id) {
            if (nodeIds.has(n.id)) add(FAIL, "D-DUPID", f, n.start, `duplicate tree node id "${n.id}"`, "Ids must be unique across layers and nodes.");
            nodeIds.add(n.id);
        }
        for (const b of extractBranches(rec, n, f)) branchTargets.push(b);
    }
    for (const L of extractCalls(rec, "addLayer")) {
        if (!L.id) {
            add(FAIL, "D-DUPID", f, L.start, "addLayer call with unparseable id (first argument must be a string literal)", "Quote the layer id.");
            continue;
        }
        if (layerIds.has(L.id) || nodeIds.has(L.id))
            add(FAIL, "D-DUPID", f, L.start, `duplicate layer id "${L.id}"`, "Layer ids must be unique — a collision breaks the registry and the tree.");
        layerIds.add(L.id);

        const info = { id: L.id, file: f, code: L.code, start: L.start, end: L.end, type: "none", row: null, rowDyn: false, isSide: false, isUtility: false, requiresNum: null, requiresDyn: false, color: null };
        {
            const cm = L.code.match(/\bcolor\s*:\s*(["'`])(#[0-9a-fA-F]{3,8})\1/);
            if (cm) info.color = cm[2];
        }

        const tm = L.code.match(/\btype\s*:\s*["'](normal|static|custom|none)["']/);
        if (tm) info.type = tm[1];

        if (/\bleftTab\s*:\s*true/.test(L.code) || L.id === "tree-tab") info.isUtility = true;
        if (/row\s*:\s*["']side["']/.test(L.code)) { info.isSide = true; }
        else {
            const rm = L.code.match(/\brow\s*:\s*(-?\d+)/);
            const fnM = L.code.match(/\brow\s*:\s*(function|\(\s*\)\s*=>)/) || L.code.match(/\brow\s*:\s*[A-Za-z_$][\w$.]*\s*[,}]/);
            if (rm) info.row = parseInt(rm[1], 10);
            else if (fnM) info.rowDyn = true;
            else if (!info.isUtility) { /* row unset on a main layer */ }
        }
        if (info.rowDyn && !info.isSide && !info.isUtility)
            add(WARN, "D-ROWDYN", f, L.start, `layer "${L.id}" has a dynamic row — cannot verify row contiguity`, "Keep rows static; use displayRow (OVERRIDE) for visual shifts (03 §2).");
        if (!info.isSide && !info.isUtility && info.row === null && !info.rowDyn)
            add(WARN, "D-ROW-UNSET", f, L.start, `layer "${L.id}" has no row property`, "Set row (0 = first row) or row: \"side\" for side layers.");

        // startData (07 rule 6) — utility tab layers like tree-tab are exempt
        if (!info.isUtility) {
            const sd = L.code.match(/\bstartData\s*\(/);
            if (!sd) add(FAIL, "D-STARTDATA", f, L.start, `layer "${L.id}" has no startData()`, "Add startData() returning { unlocked: ..., points: new Decimal(0) } (07 rule 6).");
            else {
                const body = functionBody(L.code, sd.index);
                const hasUnlocked = /\bunlocked\s*:/.test(body);
                const hasPoints = /\bpoints\s*:\s*new\s+Decimal/.test(body);
                if (!hasUnlocked || !hasPoints)
                    add(FAIL, "D-STARTDATA", f, L.start, `layer "${L.id}" startData() missing ${[!hasUnlocked && "unlocked", !hasPoints && "points: new Decimal(...)"].filter(Boolean).join(" and ")} — NaN cascades on first render/save`, "Return both fields from startData() (07 rule 6).");
                else pass("D-STARTDATA", `layer "${L.id}" startData ok`);
            }
        }

        // prestige requirements (07 rule 7)
        if (info.type === "normal" || info.type === "static") {
            const miss = [];
            if (!/\bbaseResource\s*:/.test(L.code) && !/\bbaseResource\s*\(\s*\)\s*\{/.test(L.code)) miss.push("baseResource");   // the engine accepts both a value and a function (tmp eager-calls it per tick)
            if (!/\bbaseAmount\s*\(/.test(L.code)) miss.push("baseAmount()");
            if (!/\brequires\s*:/.test(L.code)) miss.push("requires");
            if (miss.length)
                add(FAIL, "D-PRESTIGE", f, L.start, `${info.type} layer "${L.id}" missing ${miss.join(", ")} — the prestige button crashes`, "Add all three (07 rule 7; references/core/03 §3).");
            else pass("D-PRESTIGE", `${info.type} layer "${L.id}" prestige fields ok`);

            const reqFn = /\brequires\s*:\s*(function|\(\s*\)\s*=>)/.test(L.code) || /\brequires\s*\(\s*\)\s*\{/.test(L.code);
            if (reqFn) info.requiresDyn = true;
            else {
                const rm = L.code.match(/\brequires\s*:\s*new\s+Decimal\s*\(\s*("[^"]*"|'[^']*'|[0-9][0-9.eE+]*)\s*\)/);
                if (rm) {
                    const raw = rm[1].replace(/["']/g, "");
                    const num = Number(raw);
                    if (isFinite(num)) info.requiresNum = num;
                }
            }
        }

        for (const b of extractBranches(rec, L, f)) branchTargets.push(b);

        // duplicate layer-level property keys (silent last-wins)
        const LAYER_KEYS = ["autoPrestige", "autoUpgrade", "passiveGeneration", "resetsNothing", "automate", "gainMult", "gainExp", "softcap", "softcapPower", "update"];
        const layerMask = rec.mask.slice(L.start, L.end);
        for (const key of LAYER_KEYS) {
            const defRe = new RegExp("(?:^|[,{\\n])\\s*" + key + "\\s*[(:]", "g");
            const defs = codeMatches(L.code, layerMask, defRe);
            if (defs.length >= 2)
                add(FAIL, "D-DUPKEY", f, L.start, `layer "${L.id}" defines "${key}" ${defs.length} times — later definition silently wins`, "Merge into one definition (duplicated keys are a copy-paste bug).");
        }

        // automation-grant collisions between milestone texts (Mario Maker "//冲突点位" incident)
        const AUTO_KEYWORDS = ["autoUpgrade", "autoPrestige", "passiveGeneration", "resetsNothing"];
        const strs = stringLiterals(rec, L.start, L.end).map((s) => s.toLowerCase());
        for (const kw of AUTO_KEYWORDS) {
            const hits = strs.filter((s) => s.includes(kw.toLowerCase())).length;
            if (hits >= 2)
                add(WARN, "D-AUTOCOLLIDE", f, L.start, `layer "${L.id}": ${hits} different strings mention "${kw}" — check no two milestones claim the same automation grant (Mario Maker 2 conflict-point incident)`, "One milestone (or one achievement path) per automation flag; combine the rest with || in the layer property.");
        }

        // achievements-backfill push guards (09 P11)
        for (const m of codeMatches(L.code, rec.mask.slice(L.start, L.end + 1), /\.(upgrades|milestones)\s*\.\s*push\s*\(/g)) {
            const lineStart = L.code.lastIndexOf("\n", m.index) + 1;
            const lineEnd = L.code.indexOf("\n", m.index);
            const line = L.code.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
            if (!/!\s*has(Upgrade|Milestone|Achievement|Challenge)/.test(line))
                add(WARN, "D-PUSHGUARD", f, L.start, `layer "${L.id}" pushes into ${m[1]} without a !has* idempotence guard — duplicate array entries are a real save-bug source`, 'Guard it: if (hasX(...) && !hasUpgrade("layer", id)) player.layer.upgrades.push(id) (09 P11).');
        }

        layers.push(info);
    }
}

// M-LAYOUT — layoutInfo must exist and its two tab ids must name real layers.
// (2026-10-17, The-Solar-Terms-Tree: the generated js/tree.js emitted only addNode() calls, so
//  `layoutInfo` was undefined. utils/save.js:13 reads layoutInfo.startTab inside
//  startPlayerBase() -> load(); the ReferenceError aborted load() before `player` was ever
//  assigned, and the browser showed a blank page with no console-visible cause in the mod
//  files. Every static rule and the load-time smoke harness passed. This rule closes that hole:
//  the definition is required, and startNavTab="tree-tab" needs the tree-tab layer to exist.)
{
    let defFile = null, defIdx = null;
    for (const p of allModderCandidates) {
        const rec = loadRec(p);
        const m = rec.clean.match(/(?:var|let|const)\s+layoutInfo\s*=/);
        if (m && rec.mask[m.index] === 0) { defFile = p; defIdx = m.index; break; }
    }
    if (!defFile) {
        add(FAIL, "M-LAYOUT", path.join(jsDir, "tree.js"), null,
            "layoutInfo is never defined in modder scope — utils/save.js reads layoutInfo.startTab when it builds a new save, so load() throws ReferenceError and the game never starts (blank page)",
            'Declare it in js/tree.js: var layoutInfo = { startTab: "none", startNavTab: "tree-tab", showTree: true, treeLayout: "" }.');
    } else {
        const rec = loadRec(defFile);
        const code = rec.clean.slice(defIdx);
        const grab = (key) => { const m = code.match(new RegExp(key + '\\s*:\\s*"([^"]*)"')); return m ? m[1] : null; };
        const startTab = grab("startTab"), startNavTab = grab("startNavTab");
        if (startTab === null) add(FAIL, "M-LAYOUT", defFile, defIdx, "layoutInfo.startTab is not a string literal — startPlayerBase() stores it as player.tab", 'Set startTab to a layer id or "none".');
        if (startNavTab === null) add(FAIL, "M-LAYOUT", defFile, defIdx, "layoutInfo.startNavTab is not a string literal — startPlayerBase() stores it as player.navTab", 'Set startNavTab to a layer id or "none".');
        const known = new Set(layers.map((l) => l.id).concat(["none"]));
        let layoutBad = startTab === null || startNavTab === null;
        for (const [key, val] of [["startTab", startTab], ["startNavTab", startNavTab]]) {
            if (val !== null && !known.has(val)) {
                layoutBad = true;
                add(FAIL, "M-LAYOUT", defFile, defIdx, `layoutInfo.${key} = "${val}" but no layer with that id is declared — the game opens on an empty tab`,
                    'Point it at a real layer id (the engine\'s own nav tab is "tree-tab", declared with addLayer("tree-tab", { tabFormat: [["tree", ...]], leftTab: true })).');
            }
        }
        if (!layoutBad) pass("M-LAYOUT", "layoutInfo present, startTab/startNavTab resolve to declared layers");
    }
}

// helper: plain-text bracket matcher used only inside an already-clean call string
function matchBracketFrom(text, openIdx) {
    const open = text[openIdx];
    const close = open === "(" ? ")" : open === "{" ? "}" : null;
    let d = 0;
    for (let i = openIdx; i < text.length; i++) {
        if (text[i] === open) d++;
        else if (text[i] === close) { d--; if (d === 0) return i; }
    }
    return -1;
}

// branches: parse `branches: [...]` and return targets with locations
function extractBranches(rec, call, file) {
    const out = [];
    const { clean, mask } = rec;
    const re = /\bbranches\s*:\s*\[/g;
    let m;
    while ((m = re.exec(call.code))) {
        const openAbs = call.start + m.index + m[0].length - 1;
        if (mask[openAbs] !== 0) continue;
        const closeAbs = matchBracket(clean, mask, openAbs);
        if (closeAbs < 0) break;
        const arrText = clean.slice(openAbs + 1, closeAbs);
        // split top-level elements (mask-aware depth over [ ] within the slice)
        const elems = [];
        let d = 0, cur = "";
        for (let i = 0; i < arrText.length; i++) {
            const c = arrText[i];
            if (mask[openAbs + 1 + i] === 0) {
                if (c === "[") d++;
                else if (c === "]") d--;
            }
            if (c === "," && d === 0) { elems.push(cur); cur = ""; }
            else cur += c;
        }
        if (cur.trim()) elems.push(cur);
        for (const el of elems) {
            const idm = el.match(/["']([^"']+)["']/);
            if (idm) out.push({ id: call.id, target: idm[1], file, idx: openAbs });
        }
        re.lastIndex = m.index + m[0].length;
    }
    return out;
}

// Given the index of a keyword, extract its function body `{ ... }` (plain-text match —
// bodies passed here are already comment-stripped and rarely contain braces in strings).
function functionBody(text, kwIdx) {
    let i = text.indexOf("(", kwIdx);
    if (i < 0) return "";
    const pEnd = matchBracketFrom(text, i);
    if (pEnd < 0) return "";
    let j = pEnd + 1;
    while (j < text.length && /\s/.test(text[j])) j++;
    if (text[j] !== "{") return "";
    const bEnd = matchBracketFrom(text, j);
    return bEnd < 0 ? text.slice(j) : text.slice(j, bEnd + 1);
}

for (const b of branchTargets) {
    if (!layerIds.has(b.target) && !nodeIds.has(b.target))
        add(FAIL, "D-BRANCH", b.file, b.idx, `layer "${b.id}" has a branch edge to "${b.target}", which is not a defined layer or node`, "Fix the id, or define the target layer (broken edges break tree rendering).");
    else pass("D-BRANCH", `branch ${b.id} → ${b.target} ok`);
}

// ---------------------------------------------------------------------------
// tree-shape assertions (09 §5 A1/A2)
// ---------------------------------------------------------------------------
const mainLayers = layers.filter((L) => !L.isSide && !L.isUtility);
const rowSet = new Map(); // row -> [layers]
for (const L of mainLayers) {
    if (L.row === null) continue;
    if (!rowSet.has(L.row)) rowSet.set(L.row, []);
    rowSet.get(L.row).push(L);
}
const rows = [...rowSet.keys()].sort((a, b) => a - b);
if (rows.length > 0) {
    const maxRow = rows[rows.length - 1];
    const missing = [];
    for (let r = 0; r <= maxRow; r++) if (!rowSet.has(r)) missing.push(r);
    if (missing.length)
        add(FAIL, "D-ROWMISSING", layers[0] ? layers[0].file : modJsPath, null, `main rows are not contiguous from 0 — missing row ${missing.join(", ")} (anti-pattern A2: The Tree of Vote rendered a broken tree)`, "Renumber rows contiguously from 0; side layers use row: \"side\".");
    else pass("D-ROWMISSING", `rows contiguous 0..${maxRow}`);
    if (rows[0] < 0)
        add(WARN, "D-ROWNEG", layers[0] ? layers[0].file : modJsPath, null, `negative row ${rows[0]} in use — corpus games start at row 0`, "Prefer rows 0..N; use displayRow for visual offsets.");

    // requires ladder (A1): min numeric requires per row must not decrease
    //
    // `unresolved` counts layers in the row whose `requires` is a function, so their
    // value is not statically known. Comparing the remaining layers produces a ratio
    // against the wrong denominator — a real generated game reported a phantom ×7.2
    // this way while the engine's actual adjacent-row ratios were all ×18. When either
    // row has an unresolved layer, skip the comparison instead of guessing.
    const rowReq = [];
    for (const r of rows) {
        const inRow = rowSet.get(r);
        const reqs = inRow.filter((L) => L.requiresNum != null).map((L) => L.requiresNum);
        rowReq.push({ row: r, req: reqs.length ? Math.min(...reqs) : null, unresolved: inRow.length - reqs.length });
    }
    for (let i = 1; i < rowReq.length; i++) {
        const prev = rowReq[i - 1], cur = rowReq[i];
        if (prev.req == null || cur.req == null) continue;
        if (prev.unresolved > 0 || cur.unresolved > 0) continue;
        const ratio = cur.req / prev.req;
        if (ratio < 1)
            add(FAIL, "D-REQLADDER", layers[0] ? layers[0].file : modJsPath, null, `backwards requires ladder (A1): row ${cur.row} requires ${fmtNum(cur.req)} but row ${prev.row} requires ${fmtNum(prev.req)} — later rows must require MORE (The Click Tree incident: 100000→50→30→…)`, "Raise the deeper row's requires; adjacent rows should sit x10–x100 apart (P2).");
        else if (ratio < 10 || ratio > 100)
            add(WARN, "D-REQRATIO", layers[0] ? layers[0].file : modJsPath, null, `adjacent-row requires ratio row ${prev.row}→${cur.row} is ×${fmtNum(ratio)} — measured corpus band is ×10–×100 (median ×25)`, "Justify in the design brief (multi-row leap like Mario Maker e86) or rebalance.");
        else pass("D-REQRATIO", `requires ladder row ${prev.row}→${cur.row}: ×${fmtNum(ratio)}`);
    }
}

function fmtNum(x) {
    if (!isFinite(x)) return String(x);
    if (x >= 1e6 || (x < 1e-3 && x > 0)) return x.toExponential(2);
    return String(Math.round(x * 100) / 100);
}

// ---------------------------------------------------------------------------
// fun-density assertions (handbook 10; phase-⑤b)
// ---------------------------------------------------------------------------

// Top-level `ident:` keys of the object literal spanning [from, to) (absolute idx).
// depth 1 = directly inside the object; strings/comments skipped via mask.
function topLevelKeys(clean, mask, from, to) {
    const keys = [];
    let depth = 0, ident = "", identStart = -1;
    for (let i = from; i < to; i++) {
        if (mask[i] !== 0) continue;
        const c = clean[i];
        if (c === "{" || c === "(" || c === "[") { depth++; ident = ""; }
        else if (c === "}" || c === ")" || c === "]") { depth--; ident = ""; }
        else if (depth === 1) {
            if (/[A-Za-z0-9_$]/.test(c)) { if (!ident) identStart = i; ident += c; }
            else { if (ident && c === ":") keys.push({ key: ident, idx: identStart }); ident = ""; }
        }
    }
    return keys;
}

// Count entries of a component collection spanning [openIdx, closeIdx]
// (object form: depth-0 `ident:` keys except rows/cols; array form: depth-0 `{` elements).
// Scan starts AFTER the opening brace, so direct children sit at depth 0.
function countCollectionEntries(clean, mask, openIdx, closeIdx) {
    const isArray = clean[openIdx] === "[";
    let count = 0, depth = 0, ident = "";
    for (let i = openIdx + 1; i < closeIdx; i++) {
        if (mask[i] !== 0) continue;
        const c = clean[i];
        if (c === "{" || c === "(" || c === "[") { depth++; if (isArray && c === "{" && depth === 1) count++; ident = ""; }
        else if (c === "}" || c === ")" || c === "]") { depth--; ident = ""; }
        else if (depth === 0 && !isArray) {
            if (/[A-Za-z0-9_$]/.test(c)) ident += c;
            else { if (ident && c === ":" && !/^(rows|cols)$/i.test(ident)) count++; ident = ""; }
        }
    }
    return count;
}

// Per-upgrade spans of an `upgrades: {...}` collection (object form only).
// Scan starts AFTER the opening brace: entry keys at depth 0, entry value `{` → depth 1.
function upgradeEntrySpans(clean, mask, openIdx, closeIdx) {
    const spans = [];
    let depth = 0, ident = "", pendingKey = null;
    for (let i = openIdx + 1; i < closeIdx; i++) {
        if (mask[i] !== 0) continue;
        const c = clean[i];
        if (c === "{" || c === "(" || c === "[") {
            depth++;
            if (depth === 1 && pendingKey && /^[0-9A-Za-z_$]+$/.test(pendingKey) && c === "{") {
                const end = matchBracket(clean, mask, i);
                if (end > 0) { spans.push({ key: pendingKey, start: i, end }); i = end; depth--; } // jump skips the closer — keep depth honest
            }
            if (depth <= 1) pendingKey = null;
            ident = "";
        }
        else if (c === "}" || c === ")" || c === "]") { depth--; ident = ""; if (depth <= 0) pendingKey = null; }
        else if (depth === 0) {
            if (/[A-Za-z0-9_$]/.test(c)) ident += c;
            else { if (ident && c === ":") pendingKey = ident; ident = ""; }
        }
    }
    return spans;
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

// Classify one upgrade entry (handbook 10 §2): varied / mult-const / unlock / wired-other.
function classifyUpgrade(clean, mask, start, end, layerId) {
    const text = clean.slice(start, end);
    const isUnlock = /\bunlock/i.test(text);
    // inline effect(...) — match in code state only
    let effBody = null;
    const effRe = /(?:^|[^A-Za-z_$])effect\s*\([^)]*\)\s*\{/g;
    let m;
    while ((m = effRe.exec(text))) {
        const absIdx = start + m.index + m[0].length - 1;
        if (mask[absIdx] !== 0) continue;
        const closeAbs = matchBracket(clean, mask, absIdx);
        if (closeAbs > 0) effBody = clean.slice(absIdx + 1, closeAbs);
        break;
    }
    if (effBody === null) return isUnlock ? "unlock" : "wired-other";
    const nonMult = /\.pow\s*\(|\.root\s*\(|expRoot|\.log|\.max\s*\(|\.min\s*\(|\bsoftcap\s*\(|\.add\s*\(|\.sub\s*\(|\bif\s*\(|\?/.test(effBody);
    const idEsc = escapeRe(layerId);
    const cross = new RegExp(
        "player\\s*\\.\\s*(?!this\\b|" + idEsc + "\\b|points\\b)[A-Za-z_$][\\w$]*|" +
        "player\\s*\\[\\s*[\"'](?!this\\b|" + idEsc + "\\b)|" +
        "hasUpgrade|hasMilestone|hasChallenge|hasAchievement|inChallenge|" +
        "upgradeEffect|buyableEffect|challengeEffect|milestoneEffect|clickableEffect|" +
        "getBuyableAmount|challengeCompletions"
    ).test(effBody);
    return (nonMult || cross) ? "varied" : "mult-const";
}

// Parse one addLayer call: component counts, upgrade kinds, organization flags.
const FUN_COMPONENTS = ["upgrades", "milestones", "challenges", "buyables", "clickables", "bars", "grids", "grid"];
function layerContentInfo(rec, L) {
    const info = { counts: {}, upgradeKinds: [], organized: false, hasUpdate: false };
    for (const c of ["upgrades", "milestones", "challenges", "buyables", "clickables", "bars", "grids"]) info.counts[c] = 0;
    const objStart = rec.clean.indexOf("{", L.start);
    if (objStart < 0 || objStart >= L.end) return info;
    const keys = topLevelKeys(rec.clean, rec.mask, objStart, L.end);
    for (const k of keys) {
        if (k.key === "tabFormat" || k.key === "microtabs" || k.key === "subtabs") info.organized = true;
        if (!FUN_COMPONENTS.includes(k.key)) continue;
        const comp = k.key === "grid" ? "grids" : k.key;
        // value start: first code-state char after the colon
        let i = k.idx + k.key.length;
        while (i < L.end && rec.mask[i] !== 0) i++;
        while (i < L.end && /\s/.test(rec.clean[i])) i++;
        if (rec.clean[i] !== ":" ) continue;
        i++;
        while (i < L.end && (rec.mask[i] !== 0 || /\s/.test(rec.clean[i]))) i++;
        const openCh = rec.clean[i];
        if (openCh !== "{" && openCh !== "[") continue; // variable ref — skip (conservative)
        const closeIdx = matchBracket(rec.clean, rec.mask, i);
        if (closeIdx < 0 || closeIdx > L.end) continue;
        info.counts[comp] = countCollectionEntries(rec.clean, rec.mask, i, closeIdx);
        // A `grid: { rows, cols, getStartData, ... }` is ONE definition object, not a map of
        // `name: {...}` entries, so the counter above sees zero keys. Without this the grid
        // is invisible to D-MECHQUOTA and to T-GRID — and to the indexer, which is why
        // archive/data/tmt_index.json reports grids=0 for all 329 files.
        if (comp === "grids" && info.counts.grids === 0 && openCh === "{") info.counts.grids = 1;
        if (comp === "upgrades" && openCh === "{") {
            for (const s of upgradeEntrySpans(rec.clean, rec.mask, i, closeIdx))
                info.upgradeKinds.push(classifyUpgrade(rec.clean, rec.mask, s.start, s.end, L.id));
        }
    }
    const layerText = rec.clean.slice(objStart, L.end);
    const um = /\bupdate\s*\(/g;
    let mm;
    while ((mm = um.exec(layerText))) {
        if (rec.mask[objStart + mm.index] === 0) { info.hasUpdate = true; break; }
    }
    return info;
}

// Declared at module scope, not inside the per-layer block: the T-* type rules below
// run after that block closes and still need the per-layer component counts.
const contentByLayer = new Map();

{
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        const info = layerContentInfo(rec, L);
        contentByLayer.set(L.id, info);

        if (L.isUtility) continue;
        const items = Object.values(info.counts).reduce((s, x) => s + x, 0);

        if (!L.isSide) {
            if (process.env.DBG_FUN) console.error(`DBG ${L.id} kinds=[${info.upgradeKinds.join(",")}] items=${items}`);
            // D-EFFECTMONO — flat-mult monotony (10 §2)
            const total = info.upgradeKinds.length;
            if (total >= TH.effectMonoUpgradeFloor) {
                const mono = info.upgradeKinds.filter((k) => k === "mult-const" || k === "wired-other").length;
                if (mono / total > TH.effectMonoK1Share)
                    add(WARN, "D-EFFECTMONO", L.file, L.start, `layer "${L.id}": ${mono}/${total} upgrades are flat multipliers (inline constant or externally-wired) — 10 §2 effect-kind quota violated`, "Vary effects: K2 pow/log/root shapes, K3 cross-resource sources, K4 meta ^effects, K5 cap-play, K7 unlocks (handbook 10 §2).");
            }
            // D-MICROTABS — content organization (10 §3)
            if (items >= TH.microtabsFail && !info.organized)
                add(FAIL, "D-MICROTABS", L.file, L.start, `layer "${L.id}" stacks ${items} content items with no tabFormat/microtabs — long-scroll wall (10 §3; seen in a real generated game: 24 heavy layers, 0 microtabs)`, "Add tabFormat with [\"microtabs\",\"stuff\"] groups (upgrades / milestones / secondary currency / challenges), each unlocked()-gated.");
            else if (items >= TH.microtabsWarn && !info.organized)
                add(WARN, "D-MICROTABS", L.file, L.start, `layer "${L.id}" stacks ${items} content items without tabFormat — add at least ["main-display","prestige-button","upgrades"] (10 §3)`, "Give the layer a tabFormat; microtabs once it has >=3 content groups.");
        }
    }

    // D-MECHQUOTA / D-NOUPDATE — game-level mechanic floors (10 §5)
    if (mainLayers.length >= TH.mechQuotaMinMainLayers) {
        // A passive-prestige game is never asked for clickables/bars/grids — demanding
        // them here would just be the interaction types' rule wearing a different hat.
        // Challenges still apply: every type can have one.
        const quotaKeys = PROFILE_TYPE === "passive-prestige"
            ? ["challenges"]
            : ["challenges", "clickables", "bars", "grids"];
        let interactive = 0, updates = 0;
        for (const L of layers) {
            const info = contentByLayer.get(L.id);
            for (const k of quotaKeys) interactive += info.counts[k];
            if (info.hasUpdate) updates++;
        }
        if (interactive === 0)
            add(WARN, "D-MECHQUOTA", mainLayers[0].file, mainLayers[0].start, `game has ${mainLayers.length} main layers but zero ${quotaKeys.join("/")} anywhere — mechanic-variety floor (10 §5; seen in a real generated game: prestige was the only verb)`, "Add theme-fitting mechanics from handbook 10 §4 (M1/M2 challenges, M3/M4 clickable loops, M5 secondary currency).");
        if (updates === 0)
            add(WARN, "D-NOUPDATE", mainLayers[0].file, mainLayers[0].start, `game has ${mainLayers.length} main layers but no update() tick logic — nothing happens between prestiges (10 §5)`, "Add tick-driven behavior: secondary-currency production (M5), run/minigame resolution (M3), or bar charging (M4).");
    }
}

// ---------------------------------------------------------------------------
// N-COMPREACH — a component group defined on a layer that its custom layout never
// renders. A layer with tabFormat/microtabs REPLACES the engine's default layout
// (main-display / prestige-button / upgrades / milestones / buyables / clickables /
// challenges / bars), so any group the custom layout omits is silently unreachable:
// the player can see the unlock, buy nothing, and every gate stays green.
// The Ouroboros round (2026-11-15, ri-Pebbles): ri had microtabs with Upgrades and
// Milestones but no buyables tab — the Pebble buyable existed and its effect was wired
// into the root formula, yet there was no button anywhere to buy it. D-MICROTABS only
// asks "is there any layout?" and N-BUYABLEDEAD only asks "does anything consume it?".
// ---------------------------------------------------------------------------
{
    // group key in the layer → content-item names the engine renders it under.
    // Per-item components ("upgrade", "buyable", …) are valid too: a layer may render
    // its collection one card at a time instead of the whole group.
    const REACH_GROUPS = {
        upgrades: ["upgrades", "upgrade"],
        milestones: ["milestones", "milestone"],
        challenges: ["challenges", "challenge"],
        buyables: ["buyables", "buyable"],
        clickables: ["clickables", "clickable"],
        bars: ["bars", "bar"],
        grids: ["grid"],
    };
    // A game may ship its own Vue components ("ex-buyable" in Celestial Incremental).
    // The stock names are the only ones this checker can reason about: a layer that uses
    // ANY other component name gets silence, not a guess.
    const STOCK_ITEMS = new Set("main-display|prestige-button|resource-display|blank|raw-html|display-text|display-image|row|column|toggle|text-input|slider|drop-down|microtabs|bar|infobox|grid|tree|upgrades|milestones|challenges|achievements|buyables|clickables|upgrade-tree|buyable-tree|clickable-tree|layer-proxy|respec-button|master-button|sell-one|sell-all|upgrade|milestone|challenge|buyable|clickable|achievement|gridable|h-line|v-line".split("|"));
    const PURCHASE_HELPER = {
        upgrades: "buy(?:Max)?Upgrad(?:e|es)?",
        buyables: "buy(?:Max)?Buyable|respecBuyables",
        clickables: "clickClickable",
        challenges: "startChallenge|enterChallenge|exitChallenge|completeChallenge|joinChallenge",
    };
    const modText = allModderCandidates.map((f) => loadRec(f).clean).join("\n");
    let reachChecked = 0, reachHits = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        const info = contentByLayer.get(L.id);
        if (!info || !info.organized) continue; // default layout renders every group
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const body = L.code || "";
        const bodyMask = rec.mask.subarray(L.start, L.end);
        // Delegate rendering (embedLayer / layer-proxy) can legitimately move the group
        // into another layer's tab — stay quiet rather than guess.
        if (/\bembedLayer\s*:/.test(body) || /["'`]layer-proxy["'`]/.test(body)) continue;
        // Only kebab-case names count: a custom component is registered as a tag
        // ("ex-buyable", "style-row"), while a single word is a keep list such as
        // ["unlocked", "milestones"] and says nothing about the layout.
        const custom = codeMatches(body, bodyMask, /\[\s*(["'`])([a-z]+(?:-[a-z0-9]+)+)\1/g).some((m) => !STOCK_ITEMS.has(m[2]));
        if (custom) continue;
        for (const group of Object.keys(REACH_GROUPS)) {
            const count = info.counts[group] || 0;
            if (count <= 0) continue;
            reachChecked++;
            // A hand-written UI (raw-html buttons, a command box) buys through the same
            // engine helpers the stock components use. If mod code calls one for this
            // layer, the group has an entry point this checker cannot draw — stay quiet.
            const helper = PURCHASE_HELPER[group];
            if (helper && new RegExp("\\b" + helper + "\\s*\\(\\s*[\"']" + escapeRe(L.id) + "[\"']").test(modText)) continue;
            const ref = REACH_GROUPS[group].some((item) =>
                new RegExp("[\"'`]" + escapeRe(item) + "[\"'`]").test(body));
            if (ref) continue;
            reachHits++;
            add(WARN, "N-COMPREACH", L.file, L.start,
                `layer "${L.id}" defines ${count} ${group} but its custom tabFormat/microtabs never renders "${REACH_GROUPS[group][0]}" — the player can see them unlock and never use them`,
                `Add a "${REACH_GROUPS[group][0]}" content item (or per-item ["${REACH_GROUPS[group][1] || REACH_GROUPS[group][0]}", id] cards) to some tab/microtab content, or drop the group (Ouroboros ri-Pebbles 2026-11-15).`);
        }
    }
    if (!reachHits) pass("N-COMPREACH", "every defined component group is rendered by its layer's custom layout");
}

// ---------------------------------------------------------------------------
// N-LGARITY / N-LGDRIFT — the T2 bilingual helper lg(cn, en)
//
// Two defect classes live in how the helper is CALLED, and neither throws anywhere a
// gate can see it (display functions only run at render time):
//   · arity — lg() with fewer than two arguments returns undefined in BOTH languages.
//     The Ouroboros round (2026-11-15) shipped `lg("<br>根指数：^" + format(x) + lg(…))`
//     and the Formula tab rendered "undefinedundefined"; static/smoke/sim were all green.
//   · drift — the two branches state different numbers for the same mechanic. The same
//     build had zh "1e9" where en still said "2.5e9" after a retune (B3).
// Both rules run only when the game defines its own two-parameter lg() — a game using
// plain `cond ? "中文" : "English"` ternaries is untouched.
// ---------------------------------------------------------------------------
function lgCallsIn(rec) {
    const { clean, mask } = rec;
    const calls = [];
    const re = /\blg\s*\(/g;
    let m;
    while ((m = re.exec(clean))) {
        if (mask[m.index] !== 0) continue;
        const open = m.index + m[0].length - 1;
        const close = matchBracket(clean, mask, open);
        if (close < 0) continue;
        const spans = [];
        let depth = 0, start = open + 1;
        for (let i = open + 1; i < close; i++) {
            if (mask[i] !== 0) continue;
            const c = clean[i];
            if (c === "(" || c === "{" || c === "[") depth++;
            else if (c === ")" || c === "}" || c === "]") depth--;
            else if (c === "," && depth === 0) { spans.push([start, i]); start = i + 1; }
        }
        spans.push([start, close]);
        calls.push({ idx: m.index, open, close, spans });
    }
    return calls;
}

// One argument that is a single string literal, or null (dynamic / concatenated /
// template strings are skipped: their value is not knowable statically).
function pureStringArg(clean, mask, from, to) {
    let a = from, b = to;
    while (a < b && /\s/.test(clean[a])) a++;
    while (b > a && /\s/.test(clean[b - 1])) b--;
    if (b - a < 2) return null;
    const q = clean[a];
    if (q !== '"' && q !== "'") return null;
    if (clean[b - 1] !== q) return null;
    for (let i = a + 1; i < b - 1; i++) if (mask[i] !== 1) return null;
    return clean.slice(a + 1, b - 1);
}

// Mechanic-like numbers only: scientific notation and ×/÷/^ multipliers. Plain small
// integers are skipped on purpose — "第 2 层" vs "layer two" is not a defect.
// Both positions count: "÷1.4^级" (prefix) and "1.4^level" (base of a power), "2x" too.
function driftTokens(text) {
    const t = text
        .replace(/<[^>]*>/g, " ")
        .replace(/#[0-9a-fA-F]{3,8}\b/g, " ")
        .replace(/&[a-zA-Z]+;/g, " ");
    const out = new Set();
    for (const m of t.matchAll(/\d+(?:\.\d+)?e[+-]?\d+/gi)) out.add(m[0].toLowerCase());
    for (const m of t.matchAll(/[×x÷^]\s*(\d+(?:\.\d+)?)/g)) out.add(m[1]);
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*\^/g)) out.add(m[1]);
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*[x×](?![A-Za-z])/g)) out.add(m[1]);
    return [...out].sort();
}

{
    let lgDefined = false;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        for (const re of [/\bfunction\s+lg\s*\(([^)]*)\)/g, /\b(?:const|let|var)\s+lg\s*=\s*(?:function\s*)?\(([^)]*)\)/g]) {
            let m;
            while ((m = re.exec(rec.clean))) {
                if (rec.mask[m.index] !== 0) continue;
                if (m[1].split(",").filter((s) => s.trim()).length === 2) { lgDefined = true; break; }
            }
            if (lgDefined) break;
        }
        if (lgDefined) break;
    }
    if (lgDefined) {
        let arityHits = 0, driftHits = 0;
        for (const f of allModderCandidates) {
            const rec = loadRec(f);
            for (const call of lgCallsIn(rec)) {
                const n = call.spans.length;
                if (n !== 2) {
                    arityHits++;
                    add(n < 2 ? FAIL : WARN, "N-LGARITY", f, call.idx,
                        `lg() called with ${n} argument${n === 1 ? "" : "s"} — the helper is lg(cn, en); a missing branch returns undefined in EVERY language (this is how "undefinedundefined" reached a Formula tab)`,
                        'Pass both branches: lg("中文", "English"). When concatenating, build one sentence and call lg() once — never nest lg() inside another lg().');
                    continue;
                }
                const a = pureStringArg(rec.clean, rec.mask, call.spans[0][0], call.spans[0][1]);
                const b = pureStringArg(rec.clean, rec.mask, call.spans[1][0], call.spans[1][1]);
                if (a == null || b == null) continue;
                const ta = driftTokens(a), tb = driftTokens(b);
                const bothHave = ta.length > 0 && tb.length > 0;
                const onlyOneHas = (ta.length === 0) !== (tb.length === 0);
                const sci = (arr) => arr.some((x) => /e[+-]?\d+$/.test(x));
                const differs = bothHave && JSON.stringify(ta) !== JSON.stringify(tb);
                const missingSci = onlyOneHas && (sci(ta) || sci(tb));
                if (!differs && !missingSci) continue;
                driftHits++;
                add(WARN, "N-LGDRIFT", f, call.idx,
                    `lg() branches state different numbers — zh [${ta.join(", ") || "—"}] vs en [${tb.join(", ") || "—"}] (a retune updated one branch only)`,
                    "Update both branches to the same numbers; a number that only exists in one language is how 1e9 vs 2.5e9 shipped.");
            }
        }
        if (!arityHits) pass("N-LGARITY", "every lg() call passes both language branches");
        if (!driftHits) pass("N-LGDRIFT", "lg() branches state the same numbers");
    }
}

// ---------------------------------------------------------------------------
// T-* — type-profile rules
//
// The original rules COUNT interactive components but never check that they work:
// D-MECHQUOTA sums challenges/clickables/bars/grids without opening one, and M-DNC only
// checks that doNotCallTheseFunctionsEveryTick is declared — never that it lists the hooks
// the game actually defines. These close exactly those gaps.
//
// They run ONLY when a type profile is declared (.tmt-profile.json, or --profile). A game
// with no declared type emits no T-* output at all, so its report stays byte-identical to
// what it was before types existed.
// ---------------------------------------------------------------------------

const ENGINE_HOOK_NAMES = new Set([
    "gainMult", "gainExp", "softcap", "softcapPower", "passiveGeneration", "autoPrestige",
    "autoUpgrade", "resetsNothing", "automate", "update", "doReset", "startData", "canReset",
    "getResetGain", "getNextAt", "points", "getAmount", "affordProgress", "buyablesFill",
    "clickables", "barDefinitions", "beforeReset", "afterReset", "buyMax", "onPurchase",
    "style", "display", "layers", "branches", "addLayer", "addGrid", "addClickable", "addBar",
    "addBuyable", "addMilestone", "addAchievement", "addChallenge", "createModal",
]);

// layerHookBody() cannot be used here: it depends on `maskOf`, which is declared further
// down the file and would still be in its temporal dead zone at this point. This reads
// startData straight off the record the per-layer scan already built.
function startDataReturnsObjectLiteral(rec, L) {
    const span = rec.clean.slice(L.start, L.end);
    const re = /(?:^|[,{\n])\s*startData\s*\(/g;
    let mm;
    while ((mm = re.exec(span))) {
        const base = L.start + mm.index;
        if (rec.mask[base] !== 0) continue;
        const open = rec.clean.indexOf("(", base);
        if (open < 0) continue;
        const close = matchBracket(rec.clean, rec.mask, open);
        if (close < 0) continue;
        const body = rec.clean.slice(open, close + 1);
        if (/\breturn\s*\{/.test(body)) return true;
        if (/\breturn\b/.test(body)) return false; // returns a variable — cannot tell, stay quiet
    }
    return true; // no startData at all: D-STARTDATA owns that finding, so stay quiet here
}

function componentBlock(rec, L, key) {
    const objStart = rec.clean.indexOf("{", L.start);
    if (objStart < 0 || objStart >= L.end) return null;
    const k = topLevelKeys(rec.clean, rec.mask, objStart, L.end).find((x) => x.key === key);
    if (!k) return null;
    let i = k.idx + k.key.length;
    while (i < L.end && rec.mask[i] !== 0) i++;
    while (i < L.end && /\s/.test(rec.clean[i])) i++;
    if (rec.clean[i] !== ":") return null;
    i++;
    while (i < L.end && (rec.mask[i] !== 0 || /\s/.test(rec.clean[i]))) i++;
    if (rec.clean[i] !== "{" && rec.clean[i] !== "[") return null; // variable ref — skip (conservative)
    const closeIdx = matchBracket(rec.clean, rec.mask, i);
    if (closeIdx < 0 || closeIdx > L.end) return null;
    return { open: i, close: closeIdx };
}

// --- T-CLICKABLE: a button that cannot be clicked is dead content -----------
if (PROFILE_TYPE) {
    let clickLayers = 0, deadClickables = 0, uninitState = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        const info = contentByLayer.get(L.id);
        if (!rec || !info || info.counts.clickables === 0) continue;
        clickLayers++;
        const blk = componentBlock(rec, L, "clickables");
        if (!blk) continue;
        const spans = upgradeEntrySpans(rec.clean, rec.mask, blk.open, blk.close);
        for (const s of spans) {
            const text = rec.clean.slice(s.start, s.end + 1);
            const absent = [];
            if (!/(?:^|[,{\n])\s*onClick\s*\(/.test(text)) absent.push("onClick()");
            if (!/(?:^|[,{\n])\s*canClick\s*\(/.test(text)) absent.push("canClick()");
            if (absent.length) {
                deadClickables++;
                add(FAIL, "T-CLICKABLE", L.file, s.start,
                    `layer "${L.id}" clickable "${s.key}" declares no ${absent.join(" and no ")} — the button renders but can do nothing`,
                    "Every clickable needs canClick() to gate it and onClick() to perform it (references/core/04). onClick must be a method, not an arrow function using this (N-ARROWTHIS).");
            }
        }
        if (spans.length && !startDataReturnsObjectLiteral(rec, L)) {
            uninitState++;
            add(WARN, "T-CLICKABLE", L.file, L.start,
                `layer "${L.id}" declares ${spans.length} clickable(s) but startData() returns no object literal — clickable state has nowhere to be initialised and resets on every load`,
                "Initialise the clickable's state in startData() (handbook 10 §6). State must be a number or a string, never a Decimal (hard rule 11).");
        }
    }
    if (clickLayers === 0) pass("T-CLICKABLE", "no clickables in this game — rule not applicable");
    else if (!deadClickables && !uninitState) pass("T-CLICKABLE", `every clickable across ${clickLayers} layer(s) defines canClick/onClick and startData initialises its state`);
}

// --- T-GRID: the contract 22/22 corpus grids satisfy, and nothing ever checked -----
if (PROFILE_TYPE) {
    let gridLayers = 0, badGrids = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        const info = contentByLayer.get(L.id);
        if (!rec || !info || info.counts.grids === 0) continue;
        gridLayers++;
        const blk = componentBlock(rec, L, "grid");
        if (!blk) {
            badGrids++;
            add(WARN, "T-GRID", L.file, L.start,
                `layer "${L.id}" declares a grid that is not an inline object literal — the grid contract cannot be verified`,
                "Declare grid: { rows, cols, getStartData(id) } inline so it can be checked and so cell ids stay base-100 (hard rule 10).");
            continue;
        }
        const body = rec.clean.slice(blk.open, blk.close + 1);
        const absent = [];
        if (!/getStartData/.test(body)) absent.push("getStartData()");
        if (!/(^|[^\w])rows\s*[:(]/.test(body) && !/maxRows/.test(body)) absent.push("rows/maxRows");
        if (!/(^|[^\w])cols\s*[:(]/.test(body) && !/maxCols/.test(body)) absent.push("cols/maxCols");
        if (absent.length) {
            badGrids++;
            add(FAIL, "T-GRID", L.file, blk.open,
                `layer "${L.id}" grid is missing ${absent.join(" and ")} — every real grid in the corpus declares getStartData and a row/col spec (22/22)`,
                "grid: { rows, cols, getStartData(id) } — ids are row*100+col (hard rule 10). The plural key grids: is a ghost field (N-GHOSTFIELD).");
        }
    }
    if (gridLayers === 0) pass("T-GRID", "no grid component in this game — rule not applicable");
    else if (!badGrids) pass("T-GRID", `every grid across ${gridLayers} layer(s) declares getStartData and a row/col spec`);
}

// --- T-TICKREG: M-DNC checks the declaration exists, never what it must list -----
if (PROFILE_TYPE) {
    const declared = [];
    const dnc = modRec.clean.match(/doNotCallTheseFunctionsEveryTick\s*=\s*\[([^\]]*)\]/);
    if (dnc) for (const id of dnc[1].match(/[A-Za-z0-9_$]+/g) || []) declared.push(id);

    const defined = new Set();
    for (const rec of fileRecs.values())
        for (const mm of rec.clean.matchAll(/function\s+([A-Za-z0-9_$]+)\s*\(/g)) defined.add(mm[1]);

    const dangling = declared.filter((n) => !defined.has(n) && !ENGINE_HOOK_NAMES.has(n));
    if (dangling.length) {
        add(WARN, "T-TICKREG", modJsPath, null,
            `doNotCallTheseFunctionsEveryTick lists ${dangling.length} name(s) no mod file defines: ${dangling.slice(0, 5).join(", ")} — the engine will call something that does not exist`,
            "List only real layer action-functions (07 rule 4). Engine hook names do not belong in that array.");
    }

    // A hook slot pointing at a name that exists nowhere is a crash on the first tick.
    let ghostHooks = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const text = rec.clean.slice(L.start, L.end);
        for (const mm of text.matchAll(/(?:^|[,{\n])\s*([A-Za-z0-9_$]+)\s*:\s*([A-Za-z0-9_$]+)\s*[,}\n]/g)) {
            const [, key, val] = mm;
            if (!ENGINE_HOOK_NAMES.has(key)) continue;
            if (defined.has(val) || ENGINE_HOOK_NAMES.has(val)) continue;
            ghostHooks++;
            add(FAIL, "T-TICKREG", L.file, L.start + mm.index,
                `layer "${L.id}" hook "${key}" is set to "${val}", which no mod file defines and the engine does not provide`,
                `Define ${val} in a mod file and register it in doNotCallTheseFunctionsEveryTick (07 rule 4), or point the hook at the right function.`);
        }
    }
    if (!ghostHooks && !dangling.length) pass("T-TICKREG", "every custom tick hook is registered and defined");
}

// ---------------------------------------------------------------------------
// phase-⑦ negative-example rules (2026-10-02, The Yeast Tree as the bad specimen)
// ---------------------------------------------------------------------------

// Shared: spans of one layer's component entries ({key, start, end, text}), absolute indices.
// `field` defaults to "upgrades"; pass "challenges"/"milestones"/"achievements"/"buyables"/…
// to walk another collection on the same layer object.
function layerUpgradeSpans(rec, L, field) {
    const fieldName = field || "upgrades";
    const out = [];
    const objStart = rec.clean.indexOf("{", L.start);
    if (objStart < 0 || objStart >= L.end) return out;
    const keys = topLevelKeys(rec.clean, rec.mask, objStart, L.end);
    for (const k of keys) {
        if (k.key !== fieldName) continue;
        let i = k.idx + k.key.length;
        while (i < L.end && rec.mask[i] !== 0) i++;
        while (i < L.end && /\s/.test(rec.clean[i])) i++;
        if (rec.clean[i] !== ":") continue;
        i++;
        while (i < L.end && (rec.mask[i] !== 0 || /\s/.test(rec.clean[i]))) i++;
        if (rec.clean[i] !== "{") continue; // variable ref — conservative skip
        const closeIdx = matchBracket(rec.clean, rec.mask, i);
        if (closeIdx < 0 || closeIdx > L.end) continue;
        for (const s of upgradeEntrySpans(rec.clean, rec.mask, i, closeIdx))
            out.push({ key: s.key, start: s.start, end: s.end, text: rec.clean.slice(s.start, s.end) });
    }
    return out;
}

// N-ACHVIS — uncompleted achievements must stay visible (dimmed is fine, hidden is not).
// The STOCK engine pushes {'visibility': 'hidden'} for !hasAchievement in achievementStyle()
// (js/technical/displays.js) — every game shipped blind achievements until the template was
// patched 2026-10-02. Guard against templates/regressions reintroducing it.
{
    const dispPath = path.join(jsDir, "technical", "displays.js");
    if (fs.existsSync(dispPath)) {
        const dRec = loadRec(dispPath);
        const aM = dRec.clean.match(/function\s+achievementStyle\s*\(/);
        if (aM && /visibility\s*['"]?\s*:\s*['"]?hidden/.test(dRec.clean.slice(aM.index, aM.index + 600)))
            add(FAIL, "N-ACHVIS", dispPath, aM.index, "achievementStyle() hides uncompleted achievements with visibility:hidden — players cannot see what achievements exist (stock engine default; caught in a real generated game)", "Replace that push with a dim style: {'filter': 'grayscale(0.7)', 'opacity': '0.55'} — done/not-done color distinction comes from the .locked/.bought classes.");
        else pass("N-ACHVIS", "uncompleted achievements are visible (dimmed, not hidden)");
    }
}

// N-UNLOCKDEAD — layerShown() gating on player[X].unlocked with NO onPurchase writer anywhere
// dead-ends the tree after the first layer (The Yeast Tree: 9 "Unlock X" upgrades, 0 hooks).
{
    let onPurchaseCount = 0;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        onPurchaseCount += codeMatches(rec.clean, rec.mask, /\bonPurchase\s*\(/g).length;
    }
    const bareGated = layers.filter((L) => !L.isSide && !L.isUtility &&
        /layerShown\s*\(\s*\)\s*\{\s*return\s+player\s*\[\s*this\s*\.layer\s*\]\s*\.unlocked\s*;?\s*\}/.test(L.code));
    if (bareGated.length >= 2 && onPurchaseCount === 0)
        add(FAIL, "N-UNLOCKDEAD", bareGated[0].file, bareGated[0].start, `${bareGated.length} layers gate layerShown() on player[X].unlocked but no mod file defines onPurchase — nothing can ever set those flags, the tree dead-ends after layer 1 (caught in a real generated game)`, "Give every 'Unlock X' upgrade onPurchase() { player.X.unlocked = true }, and make layerShown() also accept || hasUpgrade(\"<parent>\", <id>) so already-broken saves heal on load.");
    else pass("N-UNLOCKDEAD", "unlocked-gated layers have onPurchase writers");
}

// N-UNLOCKTEXT — an upgrade promising "Unlock X" should carry onPurchase, or be referenced
// by some layerShown() hasUpgrade check (the Genome-layer pattern). Buyable/tab tickets exempt.
{
    const shownBodies = [];
    for (const L of layers) {
        const lm = L.code.match(/layerShown\s*\(/);
        if (lm) {
            const body = functionBody(L.code, lm.index);
            if (body) shownBodies.push(body);
        }
    }
    let unlockTickets = 0, wiredTickets = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        for (const s of layerUpgradeSpans(rec, L)) {
            if (!/\bunlock\b/i.test(s.text)) continue;
            if (/buyable|tab/i.test(s.text)) continue; // feature-unlock tickets (subtab/buyable), not layer unlocks
            if (/\bunlock\s+(a\s+)?new\b/i.test(s.text)) continue; // generic ticket phrasing ("Unlock a new layer.") names no target
            unlockTickets++;
            if (/\bonPurchase\s*\(/.test(s.text)) { wiredTickets++; continue; }
            const refRe = new RegExp("hasUpgrade\\s*\\(\\s*[\"']" + escapeRe(L.id) + "[\"']\\s*,\\s*[\"']?" + s.key + "[\"']?\\s*\\)");
            if (shownBodies.some((b) => refRe.test(b))) { wiredTickets++; continue; }
            add(WARN, "N-UNLOCKTEXT", L.file, s.start, `upgrade ${L.id}-${s.key} promises an unlock but has neither onPurchase nor a layerShown hasUpgrade reference — if it unlocks a LAYER the tree dead-ends, if it only unlocks a subtab/buyable note that in the brief`, 'Add onPurchase() { player.<target>.unlocked = true } (or extend a layerShown check).');
        }
    }
    if (unlockTickets > 0) pass("N-UNLOCKTEXT", `${wiredTickets}/${unlockTickets} unlock-promising upgrades wired`);
}

// N-CAPMULT — a cap-valued upgrade effect wired into getPointGen() multiplies the BASE
// currency by the cap itself (The Yeast Tree: y-22 "Selective Pressure" returned the new
// softcap 1e12–1e18 into pointGen → sugar ×1e12, game beatable in minutes).
// Signal: pointGen references upgradeEffect("L", N) whose entry mentions softcap/tolerance
// AND carries a big Decimal constant (≥1e6) or a "Softcap:/Tolerance:" effectDisplay.
{
    const pgM = modRec.clean.match(/function\s+getPointGen\s*\(/);
    if (pgM) {
        const pgBody = functionBody(modRec.clean, pgM.index);
        const refRe = /upgradeEffect\s*\(\s*["']([^"']+)["']\s*,\s*["']?(\w+)["']?\s*\)/g;
        let m;
        while ((m = refRe.exec(pgBody))) {
            const L = layers.find((x) => x.id === m[1]);
            if (!L) continue;
            const rec = fileRecs.get(L.file);
            const span = layerUpgradeSpans(rec, L).find((s) => s.key === m[2]);
            if (!span) continue;
            const capFlavored = /\b(softcap|tolerance)\b|starts\s+\d+\s*×\s*later/i.test(span.text);
            if (!capFlavored) continue;
            let bigConst = false;
            const cRe = /new\s+Decimal\s*\(\s*["']1e(\d+)["']/g;
            let cm;
            while ((cm = cRe.exec(span.text))) { if (parseInt(cm[1], 10) >= 6) { bigConst = true; break; } }
            if (bigConst || /Softcap\s*[×:×]|Tolerance\s*:/.test(span.text))
                add(FAIL, "N-CAPMULT", L.file, span.start, `getPointGen() multiplies by upgradeEffect("${m[1]}", ${m[2]}) but that upgrade's effect returns a CAP value (softcap/tolerance), not a gain multiplier — base currency explodes by its magnitude (caught in a real generated game)`, "Remove the pointGen line; cap-raising upgrades only shift softcap thresholds (read via hasUpgrade inside the cap function), they never multiply gains.");
        }
    }
}

// N-SELFTOTAL — Σ self-scaling exponents a layer wires into its OWN gainMult. Every upgrade
// effect reading player[this.layer].points and raising to power p is an independent
// self-loop multiplicative zone; the zones SUM, and Σp ≥ 1 makes prestige gains compound
// superlinearly per reset — numbers explode within the layer (The Yeast Tree y: 0.5+0.25+0.5).
//
// Two forms, one budget:
//   (a) Σp across the layer's own upgrade effects (original rule).
//   (b) The buyable form, which the original rule could not see because it only walked the
//       `upgrades` collection: a buyable whose effect multiplies by E per purchase while each
//       purchase costs C times more has feedback exponent ln(E)/ln(C). At ≥ 1 it funds its own
//       next purchase and income compounds as income^(ln E / ln C). The True Color Tree shipped
//       E = 1.4–2.0 against C = 2–3, reached income ∝ income^≈2 and 1e73, and was finished in
//       2.5 h (07 Part F13).
{
    const powBaseOf = (body, amt) => {
        let m = body.match(new RegExp("Decimal\\s*\\.\\s*pow\\s*\\(\\s*([0-9]+(?:\\.[0-9]+)?)\\s*,\\s*[^)]*" + amt));
        if (m) return parseFloat(m[1]);
        m = body.match(new RegExp("new\\s+Decimal\\s*\\(\\s*([0-9]+(?:\\.[0-9]+)?)\\s*\\)\\s*\\.\\s*pow\\s*\\(\\s*[^)]*" + amt));
        if (m) return parseFloat(m[1]);
        m = body.match(new RegExp("(?<![\\w.$)])([0-9]+(?:\\.[0-9]+)?)\\s*\\.\\s*pow\\s*\\(\\s*[^)]*" + amt));
        if (m) return parseFloat(m[1]);
        return null;
    };
    const AMT = "(?:amount|getBuyableAmount)";
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        const gmM = L.code.match(/\bgainMult\s*\(/);
        const gmBody = gmM ? functionBody(L.code, gmM.index) : "";
        if (!gmBody) continue;
        const idEsc = escapeRe(L.id);

        // (a) self-scaling upgrade effects wired into the layer's own gainMult
        let sum = 0;
        const parts = [];
        const selfRe = new RegExp("player\\s*\\[\\s*this\\s*\\.layer\\s*\\]\\s*\\.\\s*points|player\\s*\\.\\s*" + idEsc + "\\s*\\.\\s*points");
        for (const s of layerUpgradeSpans(rec, L)) {
            const selfIdx = s.text.search(selfRe);
            if (selfIdx < 0) continue;
            const wireRe = new RegExp("upgradeEffect\\s*\\(\\s*[\"']" + escapeRe(L.id) + "[\"']\\s*,\\s*['\"]?" + s.key + "[\"']?\\s*\\)");
            if (!wireRe.test(gmBody)) continue;
            const rest = s.text.slice(selfIdx);
            const pm = rest.match(/\.pow\s*\(\s*([\d.]+)\s*\)/);
            if (!pm) continue;
            if (/\.log\s*\(/.test(rest.slice(0, rest.indexOf(".pow(")))) continue; // log-shaped → sublinear, not a self-loop zone
            const p = parseFloat(pm[1]);
            if (p > 0) { sum += p; parts.push(s.key + ":^" + pm[1]); }
        }
        if (sum >= 1)
            add(FAIL, "N-SELFTOTAL", L.file, L.start, `layer "${L.id}" wires ${sum.toFixed(2)} total self-scaling exponent into its own gainMult (${parts.join(", ")}) — Σp ≥ 1 compounds superlinearly per prestige and explodes within the layer (caught in a real generated game)`, "Keep ONE self-scaling upgrade per layer at ≤^0.5 softcapped (Σ ≤ 0.6); convert the extra self-mults to cross-resource (K3) or capped shapes.");
        else if (sum >= 0.75)
            add(WARN, "N-SELFTOTAL", L.file, L.start, `layer "${L.id}" wires ${sum.toFixed(2)} total self-scaling exponent into its own gainMult (${parts.join(", ")}) — close to the compounding threshold`, "Prefer Σ ≤ 0.6: soften one zone (lower exponent, tighter softcap) or make it cross-resource.");
        else if (sum > 0)
            pass("N-SELFTOTAL", `layer "${L.id}" self-scaling upgrade Σ${sum.toFixed(2)} ok`);

        // (b) buyable feedback exponent ln(effect base) / ln(cost base)
        let buyablePolicy = 0;
        for (const b of layerUpgradeSpans(rec, L, "buyables")) {
            const costIdx = b.text.search(/(?<![A-Za-z0-9_$.])cost\s*\(/);
            const effIdx = b.text.search(/(?<![A-Za-z0-9_$.])effect\s*\(/);
            if (costIdx < 0 || effIdx < 0) continue;
            const costBody = functionBody(b.text, costIdx);
            const effBody = functionBody(b.text, effIdx);
            if (!costBody || !effBody) continue;
            const costBase = powBaseOf(costBody, AMT);
            const effBase = powBaseOf(effBody, AMT);
            if (costBase === null || effBase === null || costBase <= 1 || effBase <= 1) continue;
            const ratio = Math.log(effBase) / Math.log(costBase);
            if (ratio < 0.8) continue;
            buyablePolicy++;
            if (ratio >= 1)
                add(FAIL, "N-SELFTOTAL", L.file, b.start, `buyable ${b.key} of layer "${L.id}" multiplies its effect by ×${effBase} per purchase while each purchase costs ×${costBase} — the feedback exponent is ln(${effBase})/ln(${costBase}) = ${ratio.toFixed(2)} ≥ 1, so the buyable funds its own next purchase and income compounds as income^${ratio.toFixed(2)}. A real build reached 1e73 this way and was beaten in 2.5 h.`, `Keep ln(effect)/ln(cost) comfortably below 1 — flatten the per-purchase effect (the fixed build used ×1.15–1.30) or raise the cost ratio. This is the buyable form of the same self-scaling budget as the upgrade rule above (07 Part F13).`);
            else
                add(WARN, "N-SELFTOTAL", L.file, b.start, `buyable ${b.key} of layer "${L.id}" has feedback exponent ln(${effBase})/ln(${costBase}) = ${ratio.toFixed(2)} — under 1 but close enough to compound noticeably per purchase`, "Aim for ≤ 0.6 unless the buyable is deliberately the game's engine, and softcap it if it is.");
        }
        if (buyablePolicy === 0) pass("N-SELFTOTAL", `layer "${L.id}" buyable feedback exponents are sub-critical`);
    }
}

// N-PGBOOL — passiveGeneration() must return a plain NUMBER (1 / 0 / 0.5). Bare booleans only
// work because stock v2.7 normalizes true→1 in temp.js (new Decimal(true) is ZERO), and a
// Decimal return NaNs in game.js's `diff * passiveGeneration` multiply. Found via a player
// report on a generated game.
{
    let boolPg = 0;
    for (const L of layers) {
        const pgM = L.code.match(/passiveGeneration\s*\(/);
        if (!pgM) continue;
        const body = functionBody(L.code, pgM.index);
        const retM = body && body.match(/return\s+([^;}]+)/);
        if (!retM) continue;
        const ret = retM[1].trim();
        const booleanish = /\b(hasMilestone|hasAchievement|hasChallenge|hasUpgrade|true|false)\b/.test(ret);
        // strip the has*() calls (their milestone-index args contain digits!) and see if an
        // actual amount remains: "hasMilestone("c", 0) ? 1 : 0" -> " ? 1 : 0" (explicit),
        // "hasMilestone("c", 0)" -> "" (a bare boolean), "hasMilestone(...) || hasAchievement(...)" -> " || "
        const stripped = ret.replace(/has(?:Milestone|Achievement|Challenge|Upgrade)\s*\((?:[^()]|\([^()]*\))*\)/g, "");
        if (booleanish && !/\d/.test(stripped) && !/new\s+Decimal/.test(stripped)) {
            boolPg++;
            add(WARN, "N-PGBOOL", L.file, L.start, `layer "${L.id}" passiveGeneration() returns a bare boolean (${ret.slice(0, 70)}) — the docs promise a plain number; stock v2.7 coerces true to 1 only via a temp.js normalization line, new Decimal(true) is ZERO (any Decimal context silently disables it), and a Decimal return would NaN in the engine's diff multiply`, 'Return an amount: passiveGeneration() { if (hasMilestone("x", 0)) return 1 } — fractional rates like 0.5 are valid; return 0 or omit the function to disable.');
        }
    }
    if (boolPg === 0) pass("N-PGBOOL", "passiveGeneration returns plain numbers");
}

// ===========================================================================
// Phase-⑧ corpus rules (2026-10-03). Grounded in the full numeric archive of
// 329 real TMT games / 1,156 layers / 13,746 upgrades
// (the numeric archive's generative-AI numeric design guide, §1.2).
// ===========================================================================

// N-UNWIRED — the headline defect this whole corpus study surfaced.
//
// 7,472 of 13,746 real upgrades (54.4%) carry NO effect() of their own: their power
// lives in the layer's gainMult()/gainExp()/passiveGeneration(), which branch on the
// upgrade being present. An AI that writes 40 upgrades each with a self-contained
// effect() but never references one id from any formula produces a game that RUNS,
// BUYS, DISPLAYS — and changes nothing, with no error anywhere.
//
// Precision matters more than recall here: we only FAIL when the id is mentioned NOWHERE
// else in any modder-scope file, so a game using a custom helper (getUpgEff(11)) still
// passes. The softer "is this layer wired to itself" steer is D-LOCALWIRE (WARN).
{
    const modderRecs = allModderCandidates.map((f) => ({ f, rec: loadRec(f) }));
    const deadUpgrades = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const s of layerUpgradeSpans(rec, L, "upgrades")) {
            if (!/(^|[{,])\s*effect\s*\(/.test(s.text)) continue; // no effect of its own
            const id = String(s.key);
            const tok = isNaN(Number(id))
                ? "[\"']" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']"
                : "\\b" + id + "\\b";
            // (1) anywhere else INSIDE this layer's own code range — the classic wiring shape
            //     is gainMult(){ if (hasUpgrade("<this layer>", 31)) ... }; also covers a
            //     layer-local helper like getUpgEff(31). Scoped to the layer because numeric
            //     ids collide across layers (other layers also own an upgrade "31").
            const layerSeg = rec.clean.slice(L.start, L.end);
            // the span starts at the entry's `{`, so the `id:` key itself sits just before
            // it — strip that too or every upgrade "mentions" itself
            const relStart = s.start - L.start;
            const head = layerSeg.slice(0, relStart);
            const mKey = /(["']?[A-Za-z0-9_$-]+["']?)\s*:\s*$/.exec(head);
            const cutFrom = mKey ? head.length - mKey[0].length + mKey[0].indexOf(mKey[1]) : relStart;
            const layerHay = stripMethodBodies(layerSeg.slice(0, cutFrom) + layerSeg.slice(s.end - L.start), "unlocked");
            if (new RegExp("(?<![\\w$])" + tok + "(?![\\w$])").test(layerHay)) continue;
            // (2) anywhere else, but only in a recognised CONSUMPTION context.
            // unlocked() bodies are stripped first: an upgrade whose only mention is the
            // NEXT upgrade's unlock chain has no effect consumer at all (2026-11-22 audit:
            // th u23 was "wired" solely by u24's unlocked() and did nothing when bought).
            const consumer = new RegExp(
                "(?:hasUpgrade|upgradeEffect|hasSEendlessUpgrade|hasUpgradeEffect)\\s*\\([^)]*?" + tok +
                "|\\.upgrades\\s*\\.\\s*(?:includes|indexOf)\\s*\\(\\s*" + tok +
                "|\\.upgrades\\s*\\[\\s*" + tok);
            let mentioned = false;
            for (const { f, rec: r } of modderRecs) {
                const hay = f === L.file ? layerHay : unlockedFreeText(r);
                if (consumer.test(hay)) { mentioned = true; break; }
            }
            if (!mentioned) deadUpgrades.push({ L, id, idx: s.start });
        }
    }
    if (deadUpgrades.length) {
        const ids = deadUpgrades.slice(0, 12).map((d) => `"${d.id}"`).join(", ");
        add(FAIL, "N-UNWIRED", deadUpgrades[0].L.file, deadUpgrades[0].idx,
            `${deadUpgrades.length} upgrade(s) define effect() but their id is never referenced anywhere in the mod files (${ids}${deadUpgrades.length > 12 ? " …" : ""}) — the effect is never read, so buying them changes nothing. This is the single most common way a generated TMT game silently does nothing (54.4% of real upgrades have NO effect() precisely because their power is wired into gainMult/gainExp/passiveGeneration instead)`,
            "Either (a) wire the id into the consumer: `if (hasUpgrade(\"" + deadUpgrades[0].L.id + "\", " + deadUpgrades[0].id + ")) ret = ret.times(2)` inside the relevant gainMult()/gainExp()/passiveGeneration()/getPointGen(), or (b) if it is a flag ticket, drop the effect() and put the consequence in onPurchase(). An effect() that is only read by effectDisplay() is a lie: it shows a number that never applies.");
    } else {
        pass("N-UNWIRED", "every effect()-bearing upgrade is referenced somewhere in the mod files");
    }
}

// N-PROMISEDEAD (WARN) — a component whose TEXT promises a multiplier/rate change but whose
// id has no consumer. Covers the two shapes N-UNWIRED cannot see: (a) upgrades WITHOUT
// effect() whose power was supposed to live in gainMult/gainExp — 7 of the 9 dead upgrades in
// The-Softcap-Tree 2026-11-22 were this ("Force gain ×2", "Hardening rate ×2", "Valve gain ×2",
// no reader anywhere); (b) milestones whose effectDescription promises a multiplier while no
// hasMilestone() call consumes it (pl m1 "Force gain ×2" was dead for the whole build).
// Consumers are matched in recognised forms (hasUpgrade/upgradeEffect/hasMilestone/includes)
// with unlocked() bodies stripped — an unlock chain is not an effect consumer.
{
    const PROMISE_RE = /(?:[×xX*^]\s*\d)|(?:\b(?:double|triple|quadruple)\b)|(?:\bgain\s*[×x])|(?:\brate\s*[×x])/i;
    const modderRecs = allModderCandidates.map((f) => ({ f, rec: loadRec(f) }));
    const dead = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const layerSeg = rec.clean.slice(L.start, L.end);
        // (a) upgrades without effect() that still promise something
        for (const s of layerUpgradeSpans(rec, L, "upgrades")) {
            if (/(^|[{,])\s*effect\s*\(/.test(s.text)) continue; // N-UNWIRED owns effect()-bearing ones
            const shown = stringLiterals(rec, s.start, s.end).join(" ");
            if (!PROMISE_RE.test(shown)) continue;
            const id = String(s.key);
            const tok = isNaN(Number(id)) ? "[\"']" + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']" : "\\b" + id + "\\b";
            const relStart = s.start - L.start;
            const head = layerSeg.slice(0, relStart);
            const mKey = /(["']?[A-Za-z0-9_$-]+["']?)\s*:\s*$/.exec(head);
            const cutFrom = mKey ? head.length - mKey[0].length + mKey[0].indexOf(mKey[1]) : relStart;
            const layerHay = stripMethodBodies(layerSeg.slice(0, cutFrom) + layerSeg.slice(s.end - L.start), "unlocked");
            if (new RegExp("(?<![\\w$])" + tok + "(?![\\w$])").test(layerHay)) continue;
            const consumer = new RegExp(
                "(?:hasUpgrade|upgradeEffect|hasSEendlessUpgrade|hasUpgradeEffect)\\s*\\([^)]*?" + tok +
                "|\\b[A-Za-z_$][\\w$]*\\s*\\(\\s*[\"']" + L.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']\\s*,\\s*" + id + "\\s*\\)" +
                "|\\.upgrades\\s*\\.\\s*(?:includes|indexOf)\\s*\\(\\s*" + tok +
                "|\\.upgrades\\s*\\[\\s*" + tok);
            let mentioned = false;
            for (const { rec: r } of modderRecs) {
                if (consumer.test(unlockedFreeText(r))) { mentioned = true; break; }
            }
            if (!mentioned) dead.push({ L, id, idx: s.start, kind: "upgrade" });
        }
        // (b) milestones whose effectDescription promises something nothing reads.
        // Consumers may be hasMilestone(...) or a project helper of ANY name that takes
        // (layer, id) — The-Riemann-Theorems-Tree wires everything through `ms("ab", 1)`,
        // and a name whitelist produced 58 false positives there.
        for (const s of layerUpgradeSpans(rec, L, "milestones")) {
            const effM = /effectDescription[\s\S]{0,300}?["'`]([^"'`]*)["'`]/.exec(s.text);
            if (!effM || !PROMISE_RE.test(effM[1])) continue;
            const id = String(s.key);
            const consumer = new RegExp(
                "\\b[A-Za-z_$][\\w$]*\\s*\\(\\s*[\"']" + L.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']\\s*,\\s*" + id + "\\s*\\)" +
                "|player\\s*\\.\\s*" + L.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\.\\s*milestones\\s*\\.\\s*includes\\s*\\(\\s*" + id);
            let mentioned = false;
            for (const { rec: r } of modderRecs) {
                if (consumer.test(unlockedFreeText(r))) { mentioned = true; break; }
            }
            if (!mentioned) dead.push({ L, id, idx: s.start, kind: "milestone" });
        }
    }
    if (dead.length) {
        const ex = dead.slice(0, 6).map((d) => `${d.L.id} ${d.kind} ${d.id}`).join(", ");
        add(WARN, "N-PROMISEDEAD", dead[0].L.file, dead[0].idx,
            `${dead.length} component(s) promise a multiplier/rate in their text but no consumer ever reads them (${ex}${dead.length > 6 ? " …" : ""}) — the player pays for a number that never applies. This is the no-effect() half of the dead-wiring class (54.4% of real upgrades wire through gainMult/gainExp instead of effect()).`,
            "Either wire the id into the layer's gainMult()/gainExp()/passiveGeneration()/update() (`if (hasUpgrade(\"" + dead[0].L.id + "\", " + dead[0].id + ")) ret = ret.times(2)` / `if (hasMilestone(...)) ...`), or drop the promise from the text. unlock() chains do not count as consumers.");
    } else pass("N-PROMISEDEAD", "every promised multiplier/rate has a consumer");
}

// N-MSDONE (WARN) — a milestone's displayed requirement number and its done() threshold must
// be the same number. The-Softcap-Tree 2026-11-22: the ov valve chain shipped 11 of 12 rows
// with stale labels (display "4 Valves", actual 600; display "1 Valve", actual 5) because a
// rebalance moved done() and left the text — players wait for a milestone that never fires.
{
    const hits = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const s of layerUpgradeSpans(rec, L, "milestones")) {
            const reqM = /requirementDescription[\s\S]{0,240}?["'`]([^"'`]*)["'`]/.exec(s.text);
            if (!reqM) continue;
            // A translated requirement is `t("key", "fallback …")` or `t("key")`.
            // The first literal is the KEY (e.g. "chat.ms0.r" — the "0" in it is
            // not the displayed number), so never compare a dotted key against
            // done(). Use the fallback text when present; otherwise the number
            // lives in the language pack and is out of this checker's reach.
            let label = reqM[1];
            if (/^(?:[a-z][\w.-]*)$/i.test(label) && label.includes(".")) {
                const tCall = /\bt\s*\(\s*["'][^"']*["']\s*,\s*["'`]([^"'`]*)["'`]/.exec(s.text.slice(s.text.indexOf("requirementDescription")));
                if (!tCall) continue;                 // t("key") — text is in the language pack
                label = tCall[1];
            }
            const shownNum = label.match(/\d[\d,]*(?:\.\d+)?(?:[eE]\d+)?/);
            const doneM = /\b(?:gte|greaterThanOrEqualTo)\s*\(\s*([0-9][0-9.]*(?:[eE][0-9]+)?)\s*\)|>=\s*([0-9][0-9.]*(?:[eE][0-9]+)?)/.exec(s.text);
            if (!shownNum || !doneM) continue; // dynamic text / non-literal threshold — skip
            const shown = Number(shownNum[0].replace(/,/g, ""));
            const actual = Number(doneM[1] || doneM[2]);
            if (!isFinite(shown) || !isFinite(actual)) continue;
            if (Math.abs(shown - actual) > Math.max(1e-9, actual * 1e-6)) {
                hits.push({ L, id: s.key, idx: s.start, shown: shownNum[0], actual: doneM[1] || doneM[2] });
            }
        }
    }
    if (hits.length) {
        const ex = hits.slice(0, 5).map((h) => `${h.L.id} m${h.id}: shows "${h.shown}" but fires at ${h.actual}`).join("; ");
        add(WARN, "N-MSDONE", hits[0].L.file, hits[0].idx,
            `${hits.length} milestone(s) display a requirement number different from their done() threshold (${ex}${hits.length > 5 ? "; …" : ""}) — the label lies, so players grind toward a threshold that does not exist. This is what a rebalance that moves done() without the text looks like.`,
            "Make the threshold single-source: put the ladder in one array and read it from both requirementDescription and done(). At minimum update the text to the actual number.");
    } else pass("N-MSDONE", "every milestone label matches its done() threshold");
}

// N-GRIDIDDOMAIN (WARN) — ids that can never render in the row*10+col grid.
// The stock grid loops run row 1..rows and col 1..cols, so id 0 (row 0 / col 0) is
// unreachable; and setRowCol computes cols from `id % 10`, so an id ending in 0 lands at
// column 10 and stays invisible unless cols >= 10 is explicit. The-Softcap-Tree 2026-11-22:
// 50 achievements with ids 0-49 rendered as 45 cells (9x5) — 11 invisible. The template's
// setRowCol now lifts cols to 10 when a tail-zero id exists, so a patched engine copy only
// needs the id-0 warning; a stock copy needs both.
{
    const lsPath = path.join(jsDir, "technical", "layerSupport.js");
    let tailZeroSafe = false;
    if (fs.existsSync(lsPath)) {
        const lsRec = loadRec(lsPath);
        tailZeroSafe = /%\s*10\s*===\s*0|%10==0/.test(lsRec.clean);
    }
    const GRID_FIELDS = ["upgrades", "buyables", "clickables", "challenges", "achievements"];
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const field of GRID_FIELDS) {
            const spans = layerUpgradeSpans(rec, L, field);
            if (!spans.length) continue;
            let explicitCols = 0;
            const fm = new RegExp("\\b" + field + "\\s*:\\s*\\{").exec(L.code);
            if (fm) {
                const objStart = L.start + fm.index + fm[0].length - 1;
                const close = matchBracket(rec.clean, rec.mask, objStart);
                if (close > 0) {
                    const cm = rec.clean.slice(objStart, close).match(/\bcols\s*:\s*(\d+)/);
                    if (cm) explicitCols = parseInt(cm[1], 10);
                }
            }
            const ids = spans.map((s) => Number(s.key)).filter((n) => !isNaN(n));
            if (ids.includes(0)) {
                hits++;
                add(WARN, "N-GRIDIDDOMAIN", L.file, L.start,
                    `layer "${L.id}" ${field}: id 0 sits at row 0 / column 0, which the grid loops (starting at 1) can never reach — that entry is invisible for the whole game.`,
                    "Renumber it to 10 (row 1, col 10) or 20; keep ids >= 11 when possible (the template default).");
            }
            const tailZeros = ids.filter((n) => n > 0 && n % 10 === 0);
            if (tailZeros.length && !tailZeroSafe && explicitCols < 10) {
                hits++;
                add(WARN, "N-GRIDIDDOMAIN", L.file, L.start,
                    `layer "${L.id}" ${field}: id(s) ${tailZeros.join(", ")} end in 0 — setRowCol derives cols from id%10, so these land at column 10 and never render without an explicit cols >= 10 (this engine copy's setRowCol does not auto-lift cols).`,
                    "Either renumber them (10 -> 11, 20 -> 21 …), set cols: 10 on the collection object, or patch setRowCol to treat a tail-zero id as column 10 (the bundled template does).");
            }
        }
    }
    if (!hits) pass("N-GRIDIDDOMAIN", "every grid id is reachable");
}

// N-REGDEAD (WARN) — registry keys that a whitelist forgets (trap purchases).
// The pattern is a registry object of automated grants (`CAP_RAISES = { st13: { test, mult } … }`)
// plus explicit key arrays that apply it. A key present in the registry but absent from every
// array still counts in "how many raises do I own" loops while its effect never applies —
// The-Softcap-Tree 2026-11-22: ovU12/ovU25/ovM1 worsened meta-compression and gave nothing.
// Only fires when the registry clearly HAS a whitelist mechanism (most keys appear in arrays),
// so pure for-in registries (language packs) never trip it.
{
    const REG_TEST = /\btest\s*\(|\bmult\s*:/;
    const inArrays = new Set();
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        for (const m of rec.clean.matchAll(/\[[^\[\]]*\]/g)) {
            for (const s of m[0].matchAll(/["']([A-Za-z_$][\w$]*)["']/g)) inArrays.add(s[1]);
        }
    }
    let hits = 0;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const declRe = /(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*\{/g;
        let m;
        while ((m = declRe.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            const open = m.index + m[0].length - 1;
            const close = matchBracket(rec.clean, rec.mask, open);
            if (close < 0) continue;
            const body = rec.clean.slice(open, close + 1);
            if (!REG_TEST.test(body)) continue; // not a grant registry
            const keys = topLevelKeys(rec.clean, rec.mask, open, close + 1)
                .map((k) => k.key).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k));
            if (keys.length < 3) continue;
            const refd = keys.filter((k) => inArrays.has(k));
            if (refd.length < Math.max(2, Math.ceil(keys.length * 0.5))) continue; // no whitelist mechanism
            const missing = keys.filter((k) => !inArrays.has(k));
            if (!missing.length) continue;
            hits++;
            add(WARN, "N-REGDEAD", f, m.index,
                `registry "${m[1]}" declares ${keys.length} grant(s) but ${missing.length} never appear in any key array: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " …" : ""} — they are counted as owned (loops over the registry) while their effect is applied by nothing, i.e. trap purchases.`,
                "Add the missing keys to the whitelist array the consumers iterate, or remove the registry rows. A registry key that only exists inside its own test() is dead weight.");
        }
    }
    if (!hits) pass("N-REGDEAD", "every grant-registry key appears in a consumer key list");
}

// Method names defined at the TOP LEVEL of one addLayer object (depth 1 from the
// object's own opening brace). Method shorthand `gainMult() {}` and property forms
// `gainMult: function () {}` / `gainMult: () => …` both count.
// This is what keeps D-LOCALWIRE from going blind when a refactor moves wiring into a
// hook nobody hardcoded: the Ouroboros round (2026-11-15) moved every multiplier into
// zoneList() and the hardcoded hook list produced 6 false positives until "zoneList"
// was added by hand. Deriving the set from the source ends that maintenance loop.
function layerMethodNames(rec, L) {
    const names = new Set();
    const objStart = rec.clean.indexOf("{", L.start);
    if (objStart < 0 || objStart >= L.end) return names;
    const re = /^([A-Za-z_$][\w$]*)\s*(?:\([^)]*\)\s*\{|:\s*(?:function\b|\(|async\b|[A-Za-z_$][\w$]*\s*=>))/;
    let depth = 0;
    for (let i = objStart; i < L.end; i++) {
        if (rec.mask[i] !== 0) continue;
        const c = rec.clean[i];
        if (c === "{" || c === "[" || c === "(") { depth++; continue; }
        if (c === "}" || c === "]" || c === ")") { depth--; continue; }
        if (depth !== 1 || !/[A-Za-z_$]/.test(c)) continue;
        if (/[\w$]/.test(rec.clean[i - 1] || "")) continue;
        const m = re.exec(rec.clean.slice(i, i + 120));
        if (!m) continue;
        names.add(m[1]);
        i += m[1].length - 1;
    }
    return names;
}

// D-LOCALWIRE — a main layer whose own upgrades never touch its own production.
// Real games usually DO wire at least one (cost ≤0 guidance: the layer's upgrades are
// the player's main lever on that layer). WARN only — cross-layer-only boosts are a
// legitimate (if unusual) design.
{
    // Presentation/lifecycle methods are not production wiring: an upgrade id mentioned
    // only in a tooltip, a reset description or another upgrade's unlocked() gate does
    // not make the upgrade do anything.
    const NON_PRODUCTION = new Set([
        "display", "effectDescription", "description", "title", "tooltip",
        "requirementDescription", "rewardDescription", "resetDescription",
        "prestigeButtonText", "startData", "doReset", "onPrestige", "onExit",
        "onEnter", "style", "effect", "unlocked", "layerShown", "canReset",
    ]);
    let flagged = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const ups = layerUpgradeSpans(rec, L, "upgrades");
        const withEffect = ups.filter((s) => /(^|[{,])\s*effect\s*\(/.test(s.text));
        if (withEffect.length < TH.localWireMinEffects) continue;
        const derived = [...layerMethodNames(rec, L)].filter((kw) => !NON_PRODUCTION.has(kw));
        const hookSrc = [...new Set(["gainMult", "gainExp", "passiveGeneration", "update", "zoneList", ...derived])]
            .map((kw) => { const m = L.code.match(new RegExp("\\b" + kw + "\\s*\\(")); return m ? functionBody(L.code, m.index) || "" : ""; })
            .join("\n");
        const wired = withEffect.filter((s) => new RegExp("(?<![\\w$])" + String(s.key) + "(?![\\w$])").test(hookSrc));
        if (wired.length === 0) {
            flagged++;
            add(WARN, "D-LOCALWIRE", L.file, L.start,
                `layer "${L.id}" has ${withEffect.length} effect()-bearing upgrades but its production hooks (${[...new Set(["gainMult", "gainExp", "passiveGeneration", "update", "zoneList", ...derived])].join("/")}) reference NONE of them — the layer's upgrades do nothing for the layer they live in`,
                "Wire at least one: `if (hasUpgrade(\"" + L.id + "\", 11)) ret = ret.times(2)` in gainMult() (or in whatever method now owns the multipliers). If the boosts are deliberately all cross-layer, note that in the brief.");
        }
    }
    if (flagged === 0) pass("D-LOCALWIRE", "main layers wire at least one of their own upgrades into production");
}

// N-GHOSTFIELD — component keys the ENGINE DOES NOT READ. Every entry below was checked
// against references/core/04 field tables AND the bundled engine source, not inferred
// from corpus absence:
//   js/components.js:148 renders `challenges[data].rewardDescription` — NOT `reward`
//   js/technical/layerSupport.js:109-110 defaults `completionLimit` to 1 (so challenges
//     ARE repeatable; do not flag completionLimit)
// Corpus counts for orientation: reward 212 (all render a BLANK reward line),
// canBypass/repeatable/countTowardsCompletion 0, persistent 0, condition() 0, grids 0.
{
    const GHOSTS = {
        challenges: [["reward", "use rewardDescription (text) + rewardEffect() (value) — the engine renders rewardDescription (js/components.js:148), so `reward:` shows nothing"],
            ["repeatable", "not a TMT field — use completionLimit (a number; engine defaults it to 1, js/technical/layerSupport.js:109)"],
            ["canBypass", "not a TMT field — a bypassable challenge needs an onExit()-driven flag of your own"],
            ["countTowardsCompletion", "not a TMT field — use countsAs: [id, …] to have one challenge count for another"]],
        milestones: [["persistent", "milestones are always persistent in TMT v2.7 — delete the key"]],
        achievements: [["condition", "layer achievements use done(), not condition() (0 of 3,032 real achievements use condition(); global addAchievement is also 0)"],
            ["secret", "TMT achievements are always listed (uncompleted ones render dimmed) — hide nothing"]],
    };
    let ghostHits = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const coll of Object.keys(GHOSTS)) {
            for (const s of layerUpgradeSpans(rec, L, coll)) {
                for (const [k, why] of GHOSTS[coll]) {
                    const km = new RegExp("(^|[{,])\\s*" + k + "\\s*[:(]").exec(s.text);
                    if (!km) continue;
                    ghostHits++;
                    add(WARN, "N-GHOSTFIELD", L.file, s.start + km.index + km[1].length,
                        `layer "${L.id}" ${coll}."${s.key}" defines \`${k}\` — ${why}`,
                        "Rewrite it with the field the engine actually reads; a ghost key is silently dropped at runtime.");
                }
            }
        }
        // layer-level: `grids` is not a TMT collection (it is `grid`, singular), and corpus = 0
        if (/(^|[{,])\s*grids\s*:/.test(L.code))
            add(WARN, "N-GHOSTFIELD", L.file, L.start, `layer "${L.id}" defines \`grids:\` — the TMT grid component is \`grid\` (singular); \`grids\` is silently ignored (0 of 1,156 real layers use it)`, "Rename to grid: { … }.");
    }
    if (ghostHits === 0) pass("N-GHOSTFIELD", "no ghost component fields");
}

// D-EFFECTSHAPE — corpus effect-op frequencies across 6,274 effect-bearing upgrades:
//   .pow 4,830 · .add 3,364 · .log10 3,350 · .mul/.times 1,652 · .sqrt 61 · softcap 39
// i.e. power/log shapes outnumber plain multiplies ~3:1. A layer whose every effect is a
// flat ×2 has the shape of an unfinished draft. (D-EFFECTMONO measures the same axis from
// the share side; this one fires when the layer has NO non-linear effect at all.)
{
    let flagged = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const withEffect = layerUpgradeSpans(rec, L, "upgrades").filter((s) => /(^|[{,])\s*effect\s*\(/.test(s.text));
        if (withEffect.length < TH.effectShapeMinEffects) continue;
        const shaped = withEffect.filter((s) => /\.(pow|log10?|log)\s*\(|\bsqrt\s*\(|\bsoftcap\s*\(|\.sqrt\s*\(/.test(s.text));
        if (shaped.length === 0) {
            flagged++;
            add(WARN, "D-EFFECTSHAPE", L.file, L.start,
                `layer "${L.id}": all ${withEffect.length} effect()-bearing upgrades are flat multipliers — no .pow()/.log()/.sqrt()/softcap() anywhere. Real TMT layers use power/log shapes ~3:1 against plain .times() (corpus: pow 4,830 vs multiply 1,652)`,
                "Give at least one upgrade a shaped effect so the layer's growth is not purely linear: `return player.this.points.add(2).pow(0.5)` or `.log10().add(1).pow(0.2)`.");
        }
    }
    if (flagged === 0) pass("D-EFFECTSHAPE", "main layers include at least one power/log-shaped effect");
}

// D-COSTSPAN — corpus cost-ladder shape. Of 5,038 literal upgrade costs, 38.7% are ≥1e10
// and the ladder spans many orders; the worked example (c0v1d layer "s") runs 5e3 →
// Decimal.pow(10, 545766). A layer whose literal costs all sit within one order of
// magnitude has a flat ladder: no sense of escalating stakes, and no room for the
// exponential tail that late-game layers need. (D-REQRATIO covers the LAYER ladder;
// this covers the COST ladder INSIDE a layer.)
//
// The 3-order bar is only meaningful for NORMAL layers. A static layer's currency is a
// floor COUNT, and the count grows as log2(stardust) (getResetGain, game.js:22) — a real
// game tops out around 50-70 floors, so 6 orders would mean 2^1e6 stardust, unreachable at
// any stage. Measured on that game's 34 static layers: every cost ladder was 11 entries
// spanning 1 → 64, i.e. 1.80 orders — the deliberate shape 1,2,4,8,16,2,8,16,32,48,64,
// with a key upgrade dropping back to 2. The 3-order bar fired on all 34 and meant
// nothing. Static layers therefore get a 1-order bar, which still catches a truly flat
// ladder (every cost identical) without condemning the correct shape.
{
    const SPAN_BAR = TH.costSpanMinOrders;      // normal layers: corpus ladders span 6+ orders
    const SPAN_BAR_STATIC = TH.costSpanMinOrdersStatic; // static layers: floors grow as log2(stardust), ~50-70 real range
    let flagged = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const ups = layerUpgradeSpans(rec, L, "upgrades");
        if (ups.length < TH.costSpanMinUpgrades) continue;
        const logs = [];
        for (const s of ups) {
            const cm = s.text.match(/(^|[{,])\s*cost\s*:\s*new\s+Decimal\s*\(\s*("?[\d.]+(e[+-]?\d+)?)\s*\)/i);
            if (!cm) continue;
            const v = Number(cm[2].replace(/"/g, ""));
            if (isFinite(v) && v > 0) logs.push(Math.log10(v));
        }
        if (logs.length < TH.costSpanMinUpgrades) continue;
        const span = Math.max(...logs) - Math.min(...logs);
        const isStatic = L.type === "static";
        const bar = isStatic ? SPAN_BAR_STATIC : SPAN_BAR;
        if (span < bar) {
            flagged++;
            add(WARN, "D-COSTSPAN", L.file, L.start,
                `layer "${L.id}": ${logs.length} literal upgrade costs span only ${span.toFixed(1)} orders of magnitude (${Math.pow(10, Math.min(...logs)).toExponential(1)} → ${Math.pow(10, Math.max(...logs)).toExponential(1)}) — a flat ladder with no escalating stakes.${isStatic ? " This is a STATIC layer, so its currency is a floor COUNT growing as log2(stardust) and the bar is 1 order, not 3 — but a ladder that does not move at all still buys nothing with escalation" : " Real layers span 6+ orders (corpus: 38.7% of literal costs are ≥1e10)"}`,
                "Spread the ladder across orders — first upgrade ~1, last a hard ticket (`Decimal.pow(10, n)` with a hand-picked exponent). Non-monotonic drops are fine and are a real rhythm device (a cheap key upgrade amid an expensive chain). A static layer's reference ladder is 1,2,4,8,16,2,8,16,32,48,64 (1.8 orders).");
        }
    }
    if (flagged === 0) pass("D-COSTSPAN", "layer cost ladders span escalating orders of magnitude");
}

// ===========================================================================
// Handbook-12 rules (2026-10-03) — design notes by Acamaeda, the author of TMT.
// Source: references/design/12-Author-Design-Wisdom.md (dated 2020-10 .. 2023-04).
// ===========================================================================

// N-ARROWTHIS — "Don't use the () => notation because you can't use the 'this' keyword in
// them." (2020-10-07). The engine invokes layer/component hooks with the component as `this`,
// and nearly every useful one reads this.layer / this.id / this.points. An arrow function has
// no own `this`, so those resolve to undefined and the game misbehaves silently.
{
    const ARROW_FIELDS = ["gainMult", "gainExp", "passiveGeneration", "softcap", "canReset", "startData",
        "baseAmount", "layerShown", "update", "effect", "effectDisplay", "unlocked", "done", "unlock",
        "cost", "canComplete", "rewardEffect", "rewardDisplay", "onPurchase", "onComplete", "onEnter", "onExit",
        "getStyle", "getTitle", "getDisplay", "getCanClick", "onClick", "onHold", "buttonStyle"];
    let arrowHits = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const mask = rec.mask.slice(L.start, L.end + 1);
        const re = /(?:^|[{,;]\s*)([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?\([^)]*\)\s*=>/g;
        for (const m of codeMatches(L.code, mask, re)) {
            if (!ARROW_FIELDS.includes(m[1])) continue;
            arrowHits++;
            const arrowAt = m.index + m[0].length - 2;
            let end = arrowAt, depth = 0;
            for (let i = arrowAt; i < L.code.length; i++) {
                const ch = L.code[i];
                if (ch === "(" || ch === "[" || ch === "{") depth++;
                else if (ch === ")" || ch === "]" || ch === "}") { if (depth === 0) break; depth--; }
                else if (ch === "," && depth === 0) break;
                end = i;
            }
            if (!/\bthis\b/.test(L.code.slice(arrowAt, end))) continue; // harmless arrow, style only
            add(FAIL, "N-ARROWTHIS", L.file, L.start + m.index,
                `layer "${L.id}" defines \`${m[1]}\` as an arrow function but its body uses \`this\` — arrow functions have no own \`this\`, so this.layer / this.id / this.points are undefined and the engine's component context is lost (TMT author, 2020-10-07)`,
                `Write it as a normal function: ${m[1]}() { ... }. Every layer/component hook the engine calls takes its context from \`this\`.`);
        }
    }
    if (arrowHits === 0) pass("N-ARROWTHIS", "no layer/component hook uses an arrow function with `this`");
}

// N-CONTRAST — "Make sure that your layer colors don't make the text too hard to read. Don't
// choose a dark color unless you plan to change the background of the main display and the
// color of the text on upgrades, buyables, etc." (2023-04-17)
//
// Verified in the bundled engine, and the two uses pull AGAINST each other:
//   js/components.js:239  the layer's currency amount is rendered AS TEXT in this color
//                         (plus a glow of the same color) on the page background #0f0f0f
//   css/tree-node.css:7   the tree node paints the color as a background under DARK text
//                         (rgba(0,0,0,0.5)), so the node wants a LIGHT color
// No single value satisfies both with the stock theme — which is exactly what the author is
// warning about. So this rule checks only the direction with no counter-pressure: a color too
// dark to read as TEXT on the page background, which silently hides the player's own balance.
// The opposite tension is design guidance, not a defect (handbook 12 §6-34).
{
    const PAGE_BG = "#0f0f0f";
    const relLum = (r, g, b) => {
        const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const lumOf = (hex) => {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
        if (!m) return null;
        const n = parseInt(m[1], 16);
        return relLum((n >> 16) & 255, (n >> 8) & 255, n & 255);
    };
    const ratio = (a, b) => { const hi = Math.max(a, b), lo = Math.min(a, b); return (hi + 0.05) / (lo + 0.05); };
    const bgLum = lumOf(PAGE_BG);
    let contrastHits = [];
    for (const L of layers) {
        if (!L.color) continue;
        const lum = lumOf(L.color);
        if (lum === null) continue;
        const cr = ratio(lum, bgLum);
        if (cr < 4.5) contrastHits.push({ id: L.id, color: L.color, cr, file: L.file, at: L.start });
    }
    if (contrastHits.length === 0) pass("N-CONTRAST", "layer colors are readable as text on the page background");
    else {
        contrastHits.sort((a, b) => a.cr - b.cr);
        const ex = contrastHits.slice(0, 4).map((c) => `${c.id} ${c.color} (${c.cr.toFixed(1)}:1)`).join("; ");
        add(WARN, "N-CONTRAST", contrastHits[0].file, contrastHits[0].at,
            `${contrastHits.length}/${layers.length} layer color(s) too dark to read as text on the page background ${PAGE_BG} (worst: ${ex}${contrastHits.length > 4 ? "; …" : ""}). The engine renders the layer's currency amount in this color (js/components.js:239), so the player's own balance disappears (TMT author, 2023-04-17)`,
            "Brighten those colors, or override the amount's style yourself. Note the opposite tension: the tree node paints this color behind DARK text (css/tree-node.css:7), so erring bright is the safe side.");
    }
}

// N-UNLOCKPAYGATE — "It's usually not good to have to buy an upgrade to unlock something that
// you also have to pay to use after (like a buyable or prestige layer). You don't get a
// benefit from buying the upgrade, it just takes your currency. And you don't know how much
// the thing it unlocks will cost, so you can't plan ahead for it either. Usually you should
// use a threshold of some kind." (2022-06-26)
//
// Complements N-UNLOCKDEAD (FAIL — nothing can ever set the flag) by catching the design smell:
// an upgrade whose only job is to admit the player to a layer that still charges a toll.
{
    const layerById = new Map(layers.map((L) => [L.id, L]));
    const hasRequires = (L) => {
        const rec = fileRecs.get(L.file);
        if (!rec) return false;
        return /\brequires\s*:/.test(L.code);
    };
    const titleOf = (txt) => {
        const m = /(?:title|description)\s*:\s*(["'])([^"']*)\1/.exec(txt);
        return m ? m[2] : "";
    };
    // Only the PLAYER-FACING text can promise an unlock. Every component carries an
    // `unlocked()` gate field, and /unlock/i matches "unlocked" — so testing the whole
    // entry flagged `unlocked() { return hasUpgrade("ps", 12) }` as an unlock promise and
    // then read the entry's `player.fu.points` as "unlocking fu". On a real generated game
    // that produced 97 phantom pairs (0 genuine: the flagged upgrade's own title and
    // description never mentioned unlocking anything). Restrict to title/description/name
    // literals — the same trap classifyUpgrade() already sidesteps for D-EFFECTMONO.
    const promoText = (entryText) => {
        const out = [];
        const re = /(?:^|[,{]\s*|\n\s*)(?:title|description|name)\s*:\s*(["'`])([\s\S]*?)\1/g;
        let m;
        while ((m = re.exec(entryText))) out.push(m[2]);
        return out.join(" \n ");
    };
    // A layer id like "wall", "n" or "gh" also occurs as an ordinary English word, so a bare
    // \bid\b test produces garbage. Require an actual REFERENCE: quoted, dotted (player.x),
    // parenthesised in the description, or written next to the noun that names it — in
    // either order, because upgrade text says both "the n wing" and "unlocks layer n".
    const referencesLayer = (txt, id) => {
        const e = escapeRe(id);
        return new RegExp(
            "[\"'`]" + e + "[\"'`]" +              // "x" / 'x' / `x`
            "|\\bplayer\\." + e + "\\b" +           // player.x
            "|\\blayers\\." + e + "\\b" +           // layers.x
            "|\\(\\s*" + e + "\\s*\\)" +            // "... wing (x)"
            "|\\b" + e + "\\s+(?:wing|layer|tree|tab)\\b" +   // "the n wing"
            "|\\b(?:wing|layer|tree|tab)\\s+" + e + "\\b",     // "unlocks layer n"
            "i").test(txt);
    };
    let gateHits = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const s of layerUpgradeSpans(rec, L, "upgrades")) {
            const promo = promoText(s.text);
            if (!promo || !/\bunlock/i.test(promo)) continue;
            for (const t of layers) {
                if (t.id === L.id) continue;
                if (!referencesLayer(promo, t.id)) continue;
                if (!hasRequires(t)) continue;   // free to enter -> onPurchase is fine
                gateHits.push({ file: L.file, at: s.start, from: L.id, key: s.key, to: t.id, title: titleOf(s.text) });
            }
        }
    }
    if (gateHits.length === 0) pass("N-UNLOCKPAYGATE", "no upgrade gates a layer the player must also pay to enter");
    else {
        // Reported once per game: this is a systemic design pattern, and one WARN per
        // occurrence buries the signal. Count + examples is what a reviewer can act on.
        const ex = gateHits.slice(0, 4).map((g) => `${g.from}-${g.key}${g.title ? ` (“${g.title}”)` : ""} → "${g.to}"`).join("; ");
        add(WARN, "N-UNLOCKPAYGATE", gateHits[0].file, gateHits[0].at,
            `${gateHits.length} upgrade/layer pair(s) gate a paid layer behind a purchase — the player pays once for the upgrade and again for the layer's \`requires\`, with no warning of the second price (e.g. ${ex}${gateHits.length > 4 ? "; …" : ""}). TMT author, 2022-06-26`,
            "Unlock those layers by threshold instead: a milestone, the previous layer's `requires`, or a [\"display-text\", …] line announcing when it unlocks. Keep `onPurchase()` for things that are free to use afterwards (subtabs, shops, mechanics). Note this WARN is systemic by design — either fix the pattern or record why this game wants pay-to-enter (it is a legitimate choice, it just needs to be a deliberate one).");
    }
}

// N-HOTKEYDESC — "Don't forget to add hotkeys! You need to have the key in the description,
// like 'p: reset for prestige points'" (2020-10-07). The key is what TMT renders on the
// button; without it in the text the player never learns the binding.
// The info tab prints hotkeys[key].description straight off the RAW definition object, so this
// reads both spellings the engine accepts — `hotkeys: [ … ]` and `hotkeys: { 1: { … } }` — with
// the description as a literal, a method or a getter. An entry with NO description renders as a
// blank line, which is a finding too (The Riemann Theorems Tree shipped twelve such entries and
// the old array-only regex reported "no hotkeys declared").
{
    let hotkeys = 0, labelled = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const hm = L.code.match(/\bhotkeys\s*:\s*[\[\{]/);
        if (!hm) continue;
        const open = hm.index + hm[0].length - 1;
        // stay inside L.code: its indices are layer-relative, not file-relative
        const layerMask = rec.mask.slice(L.start, L.end + 1);
        const close = matchBracket(L.code, layerMask, open);
        if (close < 0) continue;
        const seg = L.code.slice(open, close + 1);
        const segMask = layerMask.slice(open, close + 1);
        const keyRe = /\bkey\s*:\s*(["'])([^"']+)\1/g;
        const entries = [];
        let km;
        while ((km = keyRe.exec(seg))) {
            if (segMask[km.index] !== 0) continue;
            entries.push({ key: km[2], idx: km.index });
        }
        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            const end = i + 1 < entries.length ? entries[i + 1].idx : seg.length;
            const body = seg.slice(e.idx, end);
            const bodyMask = segMask.slice(e.idx, end);
            hotkeys++;
            // description may be a literal, a method or a getter — collect its literals
            let descText = null;
            let translatedKey = false;
            const dm = body.match(/\b(?:get\s+)?(?:desc|description)\b/);
            if (dm) {
                const after = body.slice(dm.index);
                const afterMask = bodyMask.slice(dm.index);
                // A bilingual description is `t("ui.hotkey", "X: do it")`. The first
                // literal is the translation KEY, not player-facing text; comparing
                // the hotkey letter against it warns on every translated game.
                // Use the fallback literal, or skip when there is none (text lives
                // in the language pack and cannot be checked here).
                const tc = /\bt\s*\(\s*["']([^"']*)["']\s*(?:,\s*["'`]([^"'`]*)["'`])?/.exec(after);
                if (tc && tc.index < 60) {
                    translatedKey = true;
                    descText = tc[2] || null;
                } else {
                    descText = stringLiterals({ src: after, mask: afterMask }, 0, after.length).join(" ");
                }
            }
            if (translatedKey && descText === null) continue; // t("key") — text is in the language pack
            if (descText === null) {
                add(WARN, "N-HOTKEYDESC", L.file, L.start + open + e.idx,
                    `layer "${L.id}" hotkey "${e.key}" has no description/desc — the info tab prints hotkeys[key].description from the raw definition object, so the player sees a blank line and never learns the binding`,
                    `Add description: "${e.key}: …" (a literal string), or a \`get description()\` getter when the text is bilingual.`);
                continue;
            }
            if (new RegExp("(?:^|[^\\w])" + escapeRe(e.key) + "(?:$|[^\\w])", "i").test(descText)) { labelled++; continue; }
            add(WARN, "N-HOTKEYDESC", L.file, L.start + open + e.idx,
                `layer "${L.id}" hotkey "${e.key}" has description "${descText.slice(0, 60)}" without the key in it — the player never sees which key to press (TMT author, 2020-10-07)`,
                `Put the key in the text, e.g. "${e.key}: reset for ${(L.config && L.config.resource) || "prestige points"}".`);
        }
    }
    if (hotkeys === 0) pass("N-HOTKEYDESC", "no hotkeys declared");
    else pass("N-HOTKEYDESC", `${labelled}/${hotkeys} hotkeys name their key in the description`);
}

// ===========================================================================
// Lifecycle rules (2026-10-04) — from the The Galaxy Nebula postmortem
// (the Galaxy Nebula generated game's FINDINGS.md).
//
// Every defect below passed the ENTIRE existing rule set with 0 FAIL. They share one
// shape: each part is individually reasonable, and the COMBINATION produces an
// unrecoverable save. The older rules check wiring and magnitude; these check what
// SURVIVES a reset. All three player reports in that postmortem were of this shape,
// and all three predated any automated check.
// ===========================================================================

const maskOf = (L) => {
    const rec = fileRecs.get(L.file);
    return rec ? rec.mask.slice(L.start, L.end + 1) : null;
};

// Body of a layer-level hook in any of the spellings the engine accepts:
// `foo() {}`, `foo: function() {}`, `foo: () => {}`. "" when the hook is absent.
// (A bare `doReset(this.layer)` call inside a hotkey is not a definition: it is not
// preceded by a key position, so the defRe below does not match it.)
function layerHookBody(L, name) {
    const mask = maskOf(L);
    if (!mask) return "";
    // the `g` flag is REQUIRED: codeMatches() drives lastIndex itself, and a non-global
    // exec() restarts at 0 forever.
    const defs = codeMatches(L.code, mask, new RegExp("(?:^|[,{\\n])\\s*" + name + "\\s*[(:]", "g"));
    if (!defs.length) return "";
    const open = L.code.indexOf("(", defs[0].index);
    if (open < 0) return "";
    let i = open, d = 0;
    for (; i < L.code.length; i++) {
        const c = L.code[i];
        if (c === "(") d++;
        else if (c === ")") { d--; if (d === 0) { i++; break; } }
    }
    while (i < L.code.length && /\s/.test(L.code[i])) i++;
    if (L.code[i] !== "{") return ""; // expression-bodied arrow or a variable ref
    const end = matchBracketFrom(L.code, i);
    return end < 0 ? L.code.slice(i) : L.code.slice(i, end + 1);
}

// The set of milestones a hook demands, as "layerId:n". `hasMilestone(this.layer, n)`
// resolves to the layer that owns the hook — which is how most layers gate their own
// automation. Compare these as SETS: milestone NUMBERS only approximate an ordering,
// so "autoPrestige needs a higher number" is not the same claim as "autoPrestige
// implies resetsNothing".
function milestoneSetFrom(body, selfId) {
    const s = new Set();
    const re = /hasMilestone\s*\(\s*(?:"([^"]+)"|'([^']+)'|this\s*\.\s*layer)\s*,\s*(\d+)\s*\)/g;
    let m;
    while ((m = re.exec(body))) s.add((m[1] || m[2] || selfId) + ":" + m[3]);
    return s;
}

// Fields layerDataReset() preserves with no argument (game.js:141).
const ALWAYS_KEPT = new Set(["unlocked", "forceTooltip", "noRespecConfirm", "prevTab"]);

// Resolve the keep list a doReset() hands to layerDataReset(). Handles the two shapes
// real code uses: an inline array, and `let kept = [...]` plus later `kept.push(...)`.
function resolveKeepList(doResetBody) {
    const call = /layerDataReset\s*\(/.exec(doResetBody);
    if (!call) return { calls: false, known: true, names: new Set() };
    const open = doResetBody.indexOf("(", call.index);
    const close = matchBracketFrom(doResetBody, open);
    if (close < 0) return { calls: true, known: false, names: new Set() };
    const args = doResetBody.slice(open + 1, close);
    const parts = [];
    let d = 0, cur = "";
    for (const ch of args) {
        if (ch === "(" || ch === "[" || ch === "{") d++;
        else if (ch === ")" || ch === "]" || ch === "}") d--;
        if (ch === "," && d === 0) { parts.push(cur); cur = ""; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    const keepArg = (parts[1] || "").trim();
    const names = new Set();
    const quoted = (txt) => { for (const mm of txt.matchAll(/["']([^"']+)["']/g)) names.add(mm[1]); };
    if (!keepArg) return { calls: true, known: true, names };
    if (keepArg.startsWith("[")) { quoted(keepArg); return { calls: true, known: true, names }; }
    if (/^[A-Za-z_$][\w$]*$/.test(keepArg)) {
        const init = new RegExp("\\b" + keepArg + "\\s*=\\s*\\[([\\s\\S]*?)\\]").exec(doResetBody);
        if (!init) return { calls: true, known: false, names };
        quoted(init[1]);
        const pushRe = new RegExp("\\b" + keepArg + "\\s*\\.\\s*push\\s*\\(([^)]*)\\)", "g");
        let pm;
        while ((pm = pushRe.exec(doResetBody))) quoted(pm[1]);
        return { calls: true, known: true, names };
    }
    return { calls: true, known: false, names };
}

// N-MSDESTROY — a milestone whose condition reads a field that an upper-row reset erases.
// layerDataReset() (game.js:140-161) rebuilds the layer from startData() and keeps ONLY
// {unlocked, forceTooltip, noRespecConfirm, prevTab} plus whatever keep list it is given.
// rowReset() (game.js:129-138) fires it for every lower-row layer that has NO doReset hook
// of its own, and for those that do, the hook decides. So the lifetime record a late
// milestone is supposed to read back is destroyed by the very act of progressing — the
// milestone demands 1e8 layers, and the resets it needs to reach there are what erase it.
// The only way to find this by hand is to play far enough to hit it.
{
    const rowNums = mainLayers.filter((L) => L.row != null).map((L) => L.row);
    let hits = 0, unknownKeep = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility || L.row == null) continue;
        if (!rowNums.some((r) => r > L.row)) continue; // nothing above it: safe by position
        const mask = maskOf(L);
        if (!mask) continue;
        let kept;
        const definesDoReset = codeMatches(L.code, mask, /(?:^|[,{\n])\s*doReset\s*[(:]/g).length > 0;
        if (!definesDoReset) {
            // rowReset() takes the else-branch: the engine wipes this layer itself, and it
            // passes no keep list at all.
            kept = new Set();
        } else {
            const r = resolveKeepList(layerHookBody(L, "doReset"));
            if (!r.calls) continue; // its own doReset wipes nothing of itself
            kept = r.names;
            if (!r.known) unknownKeep++;
        }
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const fieldRe = new RegExp(
            "player\\s*(?:\\[\\s*this\\s*\\.\\s*layer\\s*\\]|\\.\\s*" + escapeRe(L.id) + ")\\s*\\.\\s*(points|best|total)\\b", "g");
        const liveHits = [], recordHits = [];
        for (const ms of layerUpgradeSpans(rec, L, "milestones")) {
            const dm = /(?:^|[,{]\s*|\n\s*)done\s*\(/.exec(ms.text);
            if (!dm) continue;
            const body = functionBody(ms.text, dm.index);
            if (!body) continue;
            for (const fm of body.matchAll(fieldRe)) {
                const field = fm[1];
                const survives = ALWAYS_KEPT.has(field) || kept.has(field);
                if (survives) continue;
                (field === "points" ? liveHits : recordHits).push(`M${ms.key} reads .${field}`);
            }
        }
        if (!liveHits.length && !recordHits.length) continue;
        hits++;
        const keptDesc = definesDoReset
            ? `its doReset() keeps [${[...kept].join(", ") || "nothing"}]`
            : "it defines no doReset(), so rowReset() calls layerDataReset() with the default keep list";
        const detail = [...liveHits, ...recordHits].slice(0, 5).join("; ");
        const why = liveHits.length
            ? `A milestone reading the LIVE counter is checked against a number an upper reset zeroes — in a real game a milestone demanding 1e8 floors could never fire, because the resets needed to reach it wiped the counter every time.`
            : `The lifetime record is exactly what the reset destroys: layerDataReset() rebuilds the layer from startData(), so the threshold the milestone is scored against is erased by the progression that is supposed to earn it.`;
        add(FAIL, "N-MSDESTROY", L.file, L.start,
            `layer "${L.id}" (row ${L.row}) has ${liveHits.length + recordHits.length} milestone condition(s) reading a field that a higher-row reset erases — ${keptDesc} (${detail}). ${why}`,
            `Keep the lifetime fields: give the layer \`doReset() { layerDataReset(this.layer, ["unlocked", "best", "total"]) }\`, and score milestones on \`.best\` / \`.total\`, never the live \`.points\`. (TMT author wisdom: milestones are persistent — engine/game.js:140. Found via player reports on a generated game, invisible to every wiring/magnitude rule.)`);
    }
    if (hits === 0) pass("N-MSDESTROY", "no milestone reads a field that an upper-row reset erases");
    else if (unknownKeep) add(WARN, "N-MSDESTROY", modJsPath, null, `${unknownKeep} layer(s) pass a keep list this scanner could not resolve statically — their milestone/reset interaction is unverified`, "Build the keep list from a literal array, or `const kept = [...]` plus `kept.push(...)`, so the preserved set is readable.");
}

// N-AUTOWIPE — an automation hook that can fire while the reset is still destructive.
// The engine calls doReset() straight from the game loop with NO player toggle in the
// path: `if (tmp[layer].autoPrestige && tmp[layer].canReset) doReset(layer)` (game.js:369
// and :378). Inside, `if (run(layers[layer].resetsNothing, layers[layer])) return`
// (game.js:211) is the only thing standing between the player and a wipe. So the invariant
// is a set relation: autoPrestige's condition must IMPLY resetsNothing's. Compare the
// milestone sets, not the numbers — a layer that automatises before its own safety
// milestone is a currency wipe the player can neither stop nor outrun. In a real game 52
// of 98 automated layers were in this state, wiping their own food supply every frame.
{
    let violations = 0, okAuto = 0;
    const falseToggleLayers = [];
    const anyAutoRead = allModderCandidates.some((f) => {
        const rec = loadRec(f);
        return codeMatches(rec.clean, rec.mask,
            /player\s*(?:\[\s*this\s*\.\s*layer\s*\]|\.\s*[A-Za-z_$][\w$]*)\s*\.\s*auto\b/g).length > 0;
    });
    for (const L of layers) {
        if (L.isUtility) continue;
        const autoBody = layerHookBody(L, "autoPrestige");
        if (!autoBody) continue;
        const auto = milestoneSetFrom(autoBody, L.id);
        const fmt = (s) => [...s].map((k) => { const [id, n] = k.split(":"); return `${id} M${n}`; }).join(" + ") || "(no milestone gate)";
        if (auto.size === 0) {
            violations++;
            add(FAIL, "N-AUTOWIPE", L.file, L.start,
                `layer "${L.id}" autoPrestige() is not gated by any milestone — as soon as canReset() is true the engine calls doReset() every frame (game.js:369), and nothing in that path consults the player`,
                "Gate it: `autoPrestige() { if (hasMilestone(this.layer, 2)) return true }` — and read N-AUTOWIPE's other half below: the gate must also imply resetsNothing().");
            continue;
        }
        const rnBody = layerHookBody(L, "resetsNothing");
        if (!rnBody) {
            violations++;
            add(FAIL, "N-AUTOWIPE", L.file, L.start,
                `layer "${L.id}" auto-prestiges at ${fmt(auto)} but defines NO resetsNothing() — doReset() therefore zeroes its own baseAmount and sweeps every lower row (game.js:211-224), automatically and irreversibly`,
                "Add `resetsNothing() { if (<the milestone that makes this reset safe>) return true }`, and make autoPrestige() require that same milestone (see the invariant below).");
            continue;
        }
        const safe = milestoneSetFrom(rnBody, L.id);
        if (safe.size === 0) {
            add(WARN, "N-AUTOWIPE", L.file, L.start,
                `layer "${L.id}" resetsNothing() has no hasMilestone() gate, so its condition cannot be compared against autoPrestige()'s (${fmt(auto)})`,
                "Express resetsNothing() as milestone checks so the two can be compared as sets — an automation you cannot prove safe is an automation you cannot ship.");
            continue;
        }
        const missing = [...safe].filter((k) => !auto.has(k));
        const fmtMissing = missing.map((k) => { const [id, n] = k.split(":"); return `${id} M${n}`; }).join(", ");
        if (missing.length) {
            violations++;
            add(FAIL, "N-AUTOWIPE", L.file, L.start,
                `layer "${L.id}" auto-prestiges at ${fmt(auto)} but the reset only becomes non-destructive at ${fmt(safe)} — so the automation runs ${missing.length} milestone(s) early (${fmtMissing}). Every one of those frames wipes what the safety milestone is priced in, so the milestone can never be bought and the wipe never stops. THE INVARIANT: autoPrestige's condition must be at least as strict as resetsNothing's.`,
                `Widen the auto gate: \`autoPrestige() { if (${[...auto, ...missing].map((k) => { const [id, n] = k.split(":"); return `hasMilestone(${JSON.stringify(id)}, ${n})`; }).join(" && ")}) return true }\`. Automation that eats its own supply is not automation — accept that it arrives later.`);
        } else okAuto++;
        // the empty promise: a keep list that preserves "auto" which nothing ever reads
        const kr = resolveKeepList(layerHookBody(L, "doReset"));
        if (kr.calls && kr.names.has("auto") && !anyAutoRead) falseToggleLayers.push(L);
    }
    if (violations === 0) pass("N-AUTOWIPE", `autoPrestige implies resetsNothing on every automated layer (${okAuto} checked)`);
    // Reported once for the whole game: this is a systemic wording/state problem, and one
    // WARN per layer buries the FAILs above. (A real game preserved "auto" on all 98 layers.)
    if (falseToggleLayers.length && !anyAutoRead) {
        const ex = falseToggleLayers.slice(0, 4).map((L) => `"${L.id}"`).join(", ");
        add(WARN, "N-AUTOWIPE", falseToggleLayers[0].file, falseToggleLayers[0].start,
            `${falseToggleLayers.length} layer(s) preserve an "auto" flag across resets (${ex}${falseToggleLayers.length > 4 ? "; …" : ""}), but NO code anywhere in the mod files ever reads player[layer].auto — the engine calls doReset() from the game loop with no toggle in the path (game.js:369). The flag is dead state, and any milestone text calling this automation "toggleable" promises a switch the player does not have.`,
            "Either implement the toggle (a hasMilestone/achievement gate the player controls, checked in autoPrestige()) or stop describing it as toggleable and tell the player plainly that it is always on. Note this WARN is systemic by design — record the decision in the brief if the game means it to be always-on.");
    }
}

// N-POINTSWRITE — update() writing a layer's own points directly instead of through
// addPoints(). addPoints() (game.js:165-169) is the only thing that maintains `best` and
// `total`, so a direct assignment leaves every milestone scored on those two reading a
// stale number. On a STATIC layer it is far worse: the reset gain is
// `…floor().sub(player[layer].points).add(1)` (game.js:24) — every floor trickled in is a
// floor the next prestige cannot bank. A real game trickled 0.02 floors/sec into a static
// layer, and one hour of idling silently ate ~72 floors of income, decaying to the engine's
// floor of 1. (Only ASSIGNMENT is a defect: TMT's Decimal is immutable, so
// `player.x.points.add(1).pow(0.5)` is a read, and is the single most common gain shape.)
{
    const PTS_ASSIGN = (id) => new RegExp(
        "player\\s*(?:\\[\\s*this\\s*\\.\\s*layer\\s*\\]|\\.\\s*" + escapeRe(id) + ")\\s*\\.\\s*points\\s*(?:[-+*/%]?=)(?!=)");
    let staticHits = [], normalHits = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const um = /(?:^|[,{\n])\s*update\s*\(/.exec(L.code);
        const body = um ? functionBody(L.code, um.index) : "";
        if (!body) continue;
        const re = PTS_ASSIGN(L.id);
        if (!re.exec(body)) continue;
        (L.type === "static" ? staticHits : normalHits).push(L);
    }
    // Aggregated: a game that trickles everywhere would otherwise bury the static
    // (fatal) half under dozens of normal-layer WARNs.
    if (staticHits.length) {
        const ex = staticHits.slice(0, 4).map((L) => `"${L.id}"`).join(", ");
        add(FAIL, "N-POINTSWRITE", staticHits[0].file, staticHits[0].start,
            `${staticHits.length} STATIC layer(s) assign player[layer].points inside update() (${ex}${staticHits.length > 4 ? "; …" : ""}) — the static reset gain is \`gain.floor().sub(player[layer].points).add(1)\` (game.js:24), so every floor added by hand is a floor the next prestige cannot bank. The layer fills itself while producing less and less, decaying to the engine's floor of 1. In a real game this idled away ~72 floors of income per hour with no error anywhere.`,
            "Do not trickle a static layer's counter — for a static layer the counter IS the banked total. Move the reward to the production side: a `directMult` upgrade (the engine divides it back out in getNextAt, so the displayed next-floor price stays honest) or a multiplier on the dig itself.");
    }
    if (normalHits.length) {
        const ex = normalHits.slice(0, 4).map((L) => `"${L.id}"`).join(", ");
        add(WARN, "N-POINTSWRITE", normalHits[0].file, normalHits[0].start,
            `${normalHits.length} layer(s) assign player[layer].points inside update() (${ex}${normalHits.length > 4 ? "; …" : ""}), bypassing addPoints() (game.js:165) — the only writer of \`best\` and \`total\`. Milestones and achievements scored on those two read a stale number, so unspent trickle income never counts toward a lifetime threshold.`,
            "Award through the engine: `addPoints(this.layer, amount)` inside update(), or express the trickle as a gain multiplier. Keep direct assignment for genuine state changes (resets, refunds, unlocking) only.");
    }
    if (!staticHits.length && !normalHits.length) pass("N-POINTSWRITE", "no update() writes a layer's points directly");
}

// N-STATICMAX — a static layer with no canBuyMax(). getResetGain() short-circuits to
// `decimalOne` when `!tmp[layer].canBuyMax` (game.js:21) and doReset() clamps the payout
// the same way (game.js:186), so such a layer banks EXACTLY ONE floor per prestige, no
// matter how much is banked — and getNextAt() disables its max-buy too (game.js:54), so
// the prestige button's "Next:" hint quietly reverts to "Req:". Every upgrade priced in
// those floors becomes unreachable. 34 layers / 340 upgrades were dead this way in a real
// generated game.
{
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility || L.type !== "static") continue;
        const mask = maskOf(L);
        if (!mask) continue;
        if (codeMatches(L.code, mask, /(?:^|[,{\n])\s*canBuyMax\s*[(:]/g).length) continue;
        hits++;
        add(FAIL, "N-STATICMAX", L.file, L.start,
            `STATIC layer "${L.id}" has no canBuyMax() — getResetGain() returns 1 whenever tmp[layer].canBuyMax is falsy (game.js:21) and doReset() clamps the payout to 1 (game.js:186), so every prestige banks exactly ONE floor no matter how deep the player goes. getNextAt() drops max-buy too (game.js:54), so the button stops even hinting "Next:".`,
            "Add `canBuyMax() { return player[this.layer].unlocked }` (or any condition you like). Until it exists the layer's whole upgrade ladder is unreachable, because the floors it prices them in never accumulate.");
    }
    if (hits === 0) pass("N-STATICMAX", "every static layer can bank more than one floor per prestige");
}

// ===========================================================================
// phase-⑨ structural rules (2026-10-17) — from three generated games
// (The-True-Color-Tree, The-Truth-Tower, The-Ties-Tree) read against their own
// design briefs. Every defect below shipped with 0 FAIL from all 68 rules above,
// because none of them is visible in the source of a single component: they are
// properties of a whole layer, of a whole file set, or of the economy's
// trajectory over time. The last class is out of a text checker's reach by
// construction — that is what references/design/14 and the bundled harness are for.
//
//   N-FACTORY     (FAIL) addLayer()'s second argument is not an object literal
//                 (The True Color Tree: 8 unrelated FAILs from one factory call)
//   N-COMPID      (FAIL) two components of one layer share an id. Ids are object
//                 keys, so a duplicate is silently last-wins — the earlier
//                 definition is unreachable and the engine reports nothing
//                 (The Truth Tower: a 15-column id scheme collided at col ≥ 10)
//   N-ALLOWSMALL  (WARN) a value below 1e-4 exists but modInfo.allowSmall is unset,
//                 so format() prints "0.00" for the game's opening currency
//                 (The Truth Tower starts at 1e-64)
//   N-AUTOFLAG    (FAIL) a layer's text promises an automation flag that no code
//                 ever grants to that layer — the milestone sells a chore that is
//                 never removed (True Color Tree: the whole game was played by
//                 hand; Truth Tower: the ladder was dead code)
//   N-COMPSTYLETHIS (FAIL) componentStyles reads this.id/this.layer. It is
//                 evaluated once per LAYER, so `this` carries no component id and
//                 the call throws on the first tick (The Ties-Tree)
//   N-EFFECTHONEST (WARN, per layer) a displayed multiplier literal appears
//                 nowhere in the layer's code — the readout and the applied value
//                 come from different expressions (The Truth Tower: ×1.5 shown,
//                 ×2.5 applied; a buyable showed x^1.5 against an applied x^1.6)
//   N-MAINSTR     (WARN, per layer) a non-English language mode is declared but
//                 the layer still renders the stock "main-display", which
//                 hard-codes the English words You have / (x/sec)
//                 (The Ties-Tree: untranslatable engine chrome)
//   N-SELFTOTAL   (extended) the buyable form of the same budget: a buyable whose
//                 effect and cost both grow multiplicatively per purchase has a
//                 feedback exponent ln(effect)/ln(cost); at ≥1 it funds its own
//                 next purchase (The True Color Tree: income ∝ income^2, 1e73)
// ===========================================================================

// Code-only slice of a record: `clean` with every string/comment char blanked.
// `clean` keeps string bodies (only comments are overwritten), so a rule that
// wants "identifiers and operators only" must go through this.
function codeOnly(rec, from, to) {
    let out = "";
    const stop = Math.min(to, rec.clean.length);
    for (let i = from; i < stop; i++) out += rec.mask[i] === 0 ? rec.clean[i] : " ";
    return out;
}

const ID_COLLECTIONS = ["upgrades", "buyables", "milestones", "challenges", "achievements", "clickables"];

// --- N-FACTORY: the layer body must be an inline object literal ---------------
// Everything this file does — row, startData, components, wiring — starts from
// "find the `{` after L.start". A layer built as addLayer("x", factory(...)) or
// addLayer("x", SOME_SHARED_OBJECT) has no object literal in the call, so the
// layer silently becomes an empty shell for every rule below and above.
{
    let hits = 0;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        for (const c of extractCalls(rec, "addLayer")) {
            const argM = c.code.match(/^\s*addLayer\s*\(\s*["'`][^"'`]*["'`]\s*,\s*([\s\S]*)$/);
            if (!argM) continue;
            const rest = argM[1].replace(/^\s+/, "");
            if (rest.startsWith("{")) continue;
            hits++;
            const callee = (rest.match(/^([A-Za-z_$][\w$.]*)\s*\(/) || [null, "…"])[1];
            add(FAIL, "N-FACTORY", f, c.start,
                `addLayer("${c.id}") receives its definition as "${rest.slice(0, 24).replace(/\s+/g, " ")}…" instead of an inline object literal${callee !== "…" ? ` (\`${callee}()\`)` : ""} — every structural rule resolves a layer by locating the \`{\` after the call, so this layer's row, startData, components and wiring are all invisible, and the checker silently approves an empty game.`,
                "Inline the layer: addLayer(\"x\", { … }). If you want to share a shape, run the factory at BUILD time and emit inlined source — a runtime factory is opaque to every tool, including the load-time harness (07 Part F11).");
        }
    }
    if (hits === 0) pass("N-FACTORY", "every addLayer() is defined with an inline object literal");
}

// --- N-COMPID: component ids are object keys and must be unique per layer -----
{
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const field of ID_COLLECTIONS) {
            const spans = layerUpgradeSpans(rec, L, field);
            if (spans.length < 2) continue;
            const first = new Map();
            for (const s of spans) {
                if (first.has(s.key)) {
                    hits++;
                    add(FAIL, "N-COMPID", L.file, s.start,
                        `layer "${L.id}" declares ${field} id "${s.key}" twice — component ids are object keys, so the second definition silently wins and the first is unreachable. The engine reports nothing: the layer just has one fewer component than you wrote.`,
                        `Give every component in one layer a unique id. Note that \`row * 10 + col\` collides as soon as a row has 10 or more columns (row 0 col 10 == row 1 col 0) — keep columns single-digit, or move to a wider base such as \`row * 100 + col\` (07 Part F5).`);
                } else first.set(s.key, s.start);
            }
        }
    }
    if (hits === 0) pass("N-COMPID", "no component id is declared twice inside one layer");
}

// --- N-ALLOWSMALL: sub-1e-4 values need modInfo.allowSmall --------------------
{
    const TINY_RE = /new\s+Decimal\s*\(\s*["'`]?\s*(?:1e-(?:[5-9]|\d{2,})|0\.0{4,}[0-9]*)/;
    const TINY_POW_RE = /Decimal\s*\.\s*pow\s*\(\s*10\s*,\s*-\s*(?:[5-9]|\d{2,})/;
    const allowed = !!(modInfo && /\ballowSmall\s*:/.test(modInfo.code));
    if (allowed) pass("N-ALLOWSMALL", "modInfo.allowSmall is set — small values render as themselves");
    else {
        let hit = null;
        for (const f of allModderCandidates) {
            const rec = loadRec(f);
            for (const [re, kind] of [[TINY_RE, "literal"], [TINY_POW_RE, "computed"]]) {
                const m = rec.clean.match(re);
                if (m) { hit = { file: f, idx: m.index, lit: m[0].replace(/\s+/g, " ").trim(), kind }; break; }
            }
            if (hit) break;
        }
        if (hit)
            add(WARN, "N-ALLOWSMALL", hit.file, hit.idx,
                `the economy can hold values below 1e-4 (${hit.kind}: \`${hit.lit}\`) but modInfo.allowSmall is not set — format() renders anything under 1e-4 as "0.00", so the player watches a zero for the opening of the game.`,
                "Set `allowSmall: true` in modInfo (07 Part F1). A game that starts at 1e-64 or lets a currency decay toward zero needs it; nothing else does.");
        else pass("N-ALLOWSMALL", "no sub-1e-4 value — format() will not print 0.00");
    }
}

// --- N-AUTOFLAG: an automation promise must be granted by code -----------------
// The text is the contract ("this milestone automates the layer") and the flag is
// the implementation. A layer that names a flag in its own strings must define it
// on itself or have it granted from anywhere — otherwise the milestone sells a
// chore that is never removed, and no engine error tells you.
{
    const AUTO_FLAGS = ["autoPrestige", "autoUpgrade", "passiveGeneration", "resetsNothing"];
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const text = stringLiterals(rec, L.start, L.end).join(" ¦ ");
        if (!text) continue;
        const ownCode = codeOnly(rec, L.start, L.end);
        const idEsc = escapeRe(L.id);
        for (const flag of AUTO_FLAGS) {
            if (!new RegExp("\\b" + flag + "\\b").test(text)) continue;      // the layer never promises it
            const definedHere = new RegExp("(?:^|[,{\\n])\\s*" + flag + "\\s*[(:]").test(ownCode);
            if (definedHere) continue;
            // granted from anywhere: tmp.<id>.flag / player.<id>.flag / tmp[<id>].flag / …
            const grantRe = new RegExp(
                "(?:tmp|player)\\s*(?:\\.\\s*" + idEsc + "|\\[\\s*[\"'`]" + idEsc + "[\"'`]\\s*\\])\\s*\\.\\s*" + flag + "\\b");
            let granted = false;
            for (const f of allModderCandidates) { if (grantRe.test(loadRec(f).clean)) { granted = true; break; } }
            if (granted) continue;
            hits++;
            add(FAIL, "N-AUTOFLAG", L.file, L.start,
                `layer "${L.id}" promises "${flag}" in its text, but no mod file grants it to this layer — it is neither defined as a layer property nor assigned anywhere as tmp/player["${L.id}"].${flag}. The milestone advertises automation that does not exist, and the player keeps doing the chore by hand.`,
                `Either set the flag where the milestone completes (\`onComplete() { tmp["${L.id}"].${flag} = true }\`) or define it on the layer and read the milestone (\`${flag}() { return hasMilestone("${L.id}", n) }\`). If the text is not a promise, reword it — a flag name in the description is a contract with the player.`);
        }
    }
    if (hits === 0) pass("N-AUTOFLAG", "every automation promise in the text is backed by code that grants it");
}

// --- N-COMPSTYLETHIS: componentStyles runs once per layer, not per component ---
{
    let hits = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const mask = rec.mask.slice(L.start, L.end);
        for (const m of codeMatches(L.code, mask, /componentStyles\s*[:(]/g)) {
            const abs = L.start + m.index;
            let brace = L.code.indexOf("{", m.index);
            if (brace < 0) continue;
            const open = L.start + brace;
            const close = matchBracket(rec.clean, rec.mask, open);
            if (close < 0) continue;
            if (!/this\s*\.\s*(?:id|layer)\b/.test(codeOnly(rec, open, close))) continue;
            hits++;
            add(FAIL, "N-COMPSTYLETHIS", L.file, abs,
                `layer "${L.id}" reads this.id / this.layer inside componentStyles — componentStyles is evaluated ONCE PER LAYER, never per component, so \`this\` is not a component and the call throws on the first tick (a real generated game died here).`,
                "Delete it. Uncompleted achievements are already greyed and desaturated by the engine's own achievementStyle() (technical/displays.js:39), which is the intended presentation — a per-component style object belongs on the component, not in componentStyles (07 Part F8).");
        }
    }
    if (hits === 0) pass("N-COMPSTYLETHIS", "no componentStyles hook depends on a per-component `this`");
}

// --- N-EFFECTHONEST: the displayed multiplier must be the applied one ----------
// Restricted on purpose to a multiplier SHAPE in effectDisplay — ×1.5 / 1.5x / ^1.5.
// A bare number in a description is usually prose ("unlocks at 10"), and flagging
// those produced false positives; a displayed multiplier is always a claim.
{
    const MULT_RE = /[×xX^*]\s*([0-9]+(?:\.[0-9]+)?)|([0-9]+(?:\.[0-9]+)?)\s*[×xX](?![0-9A-Za-z_])/g;
    let layersHit = 0;
    for (const L of layers) {
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const layerCode = codeOnly(rec, L.start, L.end);
        const offenders = [];
        for (const field of ["upgrades", "buyables", "achievements", "challenges"]) {
            for (const s of layerUpgradeSpans(rec, L, field)) {
                const dispRel = s.text.search(/\beffectDisplay\s*[:(]/);
                if (dispRel < 0) continue;
                const dispAbs = s.start + dispRel;
                const shown = stringLiterals(rec, dispAbs, s.end).join(" ");
                if (!shown) continue;
                const nums = [...shown.matchAll(MULT_RE)].map((m) => m[1] || m[2]).filter(Boolean);
                if (!nums.length) continue;
                const code = codeOnly(rec, s.start, s.end);
                for (const n of new Set(nums)) {
                    const numRe = new RegExp("(?:^|[^0-9.])" + escapeRe(n) + "(?![0-9])");
                    if (numRe.test(code) || numRe.test(layerCode)) continue;
                    offenders.push(`${field} ${s.key} shows ×${n}`);
                }
            }
        }
        if (!offenders.length) continue;
        layersHit++;
        const ex = offenders.slice(0, 3).join("; ");
        add(WARN, "N-EFFECTHONEST", L.file, L.start,
            `layer "${L.id}": ${offenders.length} displayed multiplier(s) appear nowhere in the layer's code (${ex}${offenders.length > 3 ? "; …" : ""}) — the readout and the applied value come from different expressions, so the player is told a number the game does not use.`,
            "Return the value you actually apply: `effectDisplay() { return format(this.effect()) + \"x\" }`. A real build displayed ×1.5 while the consumer applied ×2.5, and a buyable showed x^1.5 against an applied x^1.6 — the author rule is report the value before purchase (handbook 12 §3).");
    }
    if (layersHit === 0) pass("N-EFFECTHONEST", "every displayed multiplier is backed by the layer's own code");
}

// --- N-MAINSTR: a translated game must not render the engine's English chrome ---
{
    const declared = allModderCandidates.some((f) => /window\s*\.\s*chinesemode|LANG_PACKS|window\s*\.\s*LANG_/.test(loadRec(f).clean));
    if (!declared) pass("N-MAINSTR", "no non-English language mode — the engine's own chrome is fine");
    else {
        const hits = [];
        for (const L of layers) {
            if (L.isUtility) continue;
            if (/"main-display"|'main-display'/.test(L.code)) hits.push(L.id);
        }
        if (!hits.length) pass("N-MAINSTR", "no layer renders the stock main-display");
        else add(WARN, "N-MAINSTR", layers[0].file, null,
            `${hits.length} layer(s) still render the stock "main-display" (${hits.slice(0, 5).join(", ")}${hits.length > 5 ? ", …" : ""}) in a game that declares a non-English language mode — that component hard-codes the English words "You have" and "(x/sec)", so the layer tab mixes languages no matter how completely you translated your own strings.`,
            "Override mainDisplay (or supply mainAmount()) with the localized sentence — the stock component cannot be translated without editing engine files (07 Part F7, handbook 15 §2).");
    }
}

// --- N-LANGTOGGLE: a translated game's language switch must live in the Settings panel ---
// T2/T3/T4 trees keep shipping a standalone/floating toggle button, which is not aesthetic and
// is poor UX. The control belongs in the engine options-tab (the Settings screen), next to
// Save/Theme/Offline-Prod — the reference shape is documented self-contained in handbook 15
// ("the language control lives in the Settings panel"); a translated build ships that button.
// systemComponents.js lives in technical/, which the checker EXCLUDES from allModderCandidates
// (the engine dir is not linted), so this rule reads that one file directly.
{
    const declared = allModderCandidates.some((f) =>
        /chinesemode|chineseMode|LANG_PACKS|LANG_MODES|LANG_CODE|window\s*\.\s*LANG_|toggleChinese|switchLang|setLang|toggleLang/.test(loadRec(f).clean));
    if (!declared) pass("N-LANGTOGGLE", "no non-English language mode — nothing to put in the settings panel");
    else {
        const scPath = path.join(jsDir, "technical", "systemComponents.js");
        const hasControl = fs.existsSync(scPath) &&
            /chinesemode|chineseMode|toggleChinese|switchLang|setLang|toggleLang|LANG_MODE|语言|<select/i.test(loadRec(scPath).clean);
        if (hasControl) pass("N-LANGTOGGLE", "the language switch lives in the Settings panel (options-tab)");
        else add(WARN, "N-LANGTOGGLE", scPath, null,
            `a language mode is declared but no language control was found in the Settings panel (js/technical/systemComponents.js options-tab). A standalone/floating toggle button is the anti-pattern.`,
            "Render the switch INSIDE the options-tab by overriding js/technical/systemComponents.js — reference shape: a `<button class=\"opt\" onclick=\"toggleChinese()\">Language / 语言: {{ player.chinesemode?\"中文\":\"English\" }}</button>` cell next to Save/Theme (T3/T4: the mode `<select>` goes there instead). See handbook 15, \"the language control lives in the Settings panel\".");
    }
}

// ---------------------------------------------------------------------------
// Phase-⑪ browser-verified rules — see the header comment for the incidents behind them.
// ---------------------------------------------------------------------------

// D-UPDATELOCK — production inside update() with no unlocked guard
{
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const um = L.code.match(/\bupdate\s*\(/);
        if (!um) continue;
        const body = functionBody(L.code, um.index);
        if (!body || !/\baddPoints\s*\(/.test(body) || /\.unlocked\b/.test(body)) continue;
        hits++;
        add(WARN, "D-UPDATELOCK", L.file, L.start, `layer "${L.id}" produces inside update() but never checks unlocked — the engine runs update() for LOCKED layers too, so the layer generates currency before the player can open it (layerShown() is a teaser flag, not a production gate; caught in a real generated game where three layers produced from boot until their first reset)`, "First line of update(): if (!player[this.layer].unlocked) return — then produce.");
    }
    if (!hits) pass("D-UPDATELOCK", "every producing update() is unlocked-guarded");
}

// D-CANRESETDEAD — a custom layer that can never be opened the first time
{
    const unlockedWriters = new Set();
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        for (const m of codeMatches(rec.clean, rec.mask, /player\s*(?:\[\s*["']([A-Za-z_]\w*)["']\s*\]|\.\s*([A-Za-z_]\w*))\s*\.\s*unlocked\s*=[^=]/g))
            unlockedWriters.add(m[1] || m[2]);
    }
    // Producers of player[X].points from OUTSIDE the layer's own object literal: another
    // layer's update() or a file-scope helper feeding the layer is a legitimate way in.
    const externalProducers = new Set();
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const producerRe = /(?:\baddPoints\s*\(\s*["']([A-Za-z_]\w*)["']|player\s*(?:\[\s*["']([A-Za-z_]\w*)["']\s*\]|\.\s*([A-Za-z_]\w*))\s*\.\s*points\s*=[^=])/g;
        let m;
        while ((m = producerRe.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            const id = m[1] || m[2] || m[3];
            if (!id) continue;
            const owner = layers.find((L) => L.file === f && m.index >= L.start && m.index < L.end);
            if (owner && owner.id === id) continue; // the layer produces itself (its own getResetGain etc.)
            externalProducers.add(id);
        }
    }
    let dead = 0;
    for (const L of layers) {
        if (L.isSide || L.isUtility) continue;
        if (L.type !== "custom" && L.type !== "none") continue;
        const cm = L.code.match(/\bcanReset\s*\(/);
        if (!cm) continue;
        const body = functionBody(L.code, cm.index);
        if (!body) continue;
        const refs = new Set();
        let m; const refRe = /player\s*(?:\[\s*["']([A-Za-z_]\w*)["']\s*\]|\.\s*([A-Za-z_]\w*))/g;
        while ((m = refRe.exec(body))) refs.add(m[1] || m[2]);
        if (refs.size === 0 || ![...refs].every((r) => r === L.id)) continue; // reads an upstream currency → fine
        if (unlockedWriters.has(L.id)) continue;
        if (/startUnlocked\s*:\s*true/.test(L.code)) continue;
        if (externalProducers.has(L.id)) continue;
        dead++;
        add(FAIL, "D-CANRESETDEAD", L.file, L.start, `layer "${L.id}" (type ${L.type}) defines canReset() whose only state references are the layer's own, no mod code writes player["${L.id}"].unlocked, and no code outside the layer produces its points — the engine opens a custom layer only when canReset() is true, so this layer can never be opened and everything behind it is unreachable (caught in a real generated game: two board layers deadlocked exactly this way)`, `Feed the layer from outside (another layer's update() producing its points) or unlock it at a threshold elsewhere: update() { if (player.<upstream>.points.gte(REQ)) player["${L.id}"].unlocked = true }.`);
    }
    if (!dead) pass("D-CANRESETDEAD", "every self-gated custom layer has a way to be opened");
}

// D-GRIDZERO — a board whose target list starts at the blank mask (free first match)
{
    const hasBoard = layers.some((L) => /\bgrid\b|getStartData/.test(L.code));
    if (!hasBoard) pass("D-GRIDZERO", "no board layer — n/a");
    else {
        let hits = 0;
        for (const f of allModderCandidates) {
            const rec = loadRec(f);
            const loopRe = /for\s*\(\s*(?:var|let|const)\s+(\w+)\s*=\s*0\s*;/g;
            let m;
            while ((m = loopRe.exec(rec.clean))) {
                if (rec.mask[m.index] !== 0) continue;
                const v = m[1];
                const parenEnd = rec.clean.indexOf(")", m.index);
                if (parenEnd < 0) continue;
                const open = rec.clean.indexOf("{", parenEnd);
                if (open < 0 || open - parenEnd > 4) continue; // single-statement loop body
                const close = matchBracketFrom(rec.clean, open);
                if (close < 0) continue;
                const body = rec.clean.slice(open, close + 1);
                const pushedInto = body.match(/(\w+)\s*\.\s*push\s*\(/);
                if (!pushedInto || !/target|pattern|mask/i.test(pushedInto[1])) continue;
                if (!new RegExp("[\\{,]\\s*(?:mask|pattern|target)\\s*:\\s*" + v + "\\b").test(body)) continue;
                // only fire when this loop is the FIRST fill of the array — an array already
                // seeded with named/non-blank targets before the loop is the fixed shape
                if (new RegExp(pushedInto[1] + "\\s*\\.\\s*push\\s*\\(").test(rec.clean.slice(0, m.index))) continue;
                hits++;
                add(WARN, "D-GRIDZERO", f, m.index, `target list "${pushedInto[1]}" is first filled by a loop starting at 0 with the counter as a mask — a fresh save's board IS the empty mask, so it matches the FIRST target immediately and the first board reset is free (caught in a real generated game: the untouched grid counted as "matched")`, "Start the mask loop at 1 and push the blank cell LAST (mask 0 goes at the end of the target list).");
            }
        }
        if (!hits) pass("D-GRIDZERO", "no target loop starts at the blank mask");
    }
}

// C-CONTENTSTR — a tab's content: property given a bare component-name string
{
    let hits = 0;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const re = /\bcontent\s*:\s*(["'])([A-Za-z][\w-]*)\1/g;
        let m;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue; // keyword itself inside a string/template — data, not code
            if (!CONTENT_COMPONENTS.has(m[2])) continue;
            hits++;
            add(FAIL, "C-CONTENTSTR", f, m.index, `content: "${m[2]}" — a bare string naming a component. The engine treats a tab's content as a LIST and iterates a string per character, so the tab renders one character of the component's name and no component at all (caught in a real generated game: every microtab rendered "u", "p", "g"…)`, `Use the list form: content: ["${m[2]}"]. A 1-element array is the CORRECT form for a content: property — C-CONTENT1ELEM only bans it as an ITEM inside another list.`);
        }
    }
    if (!hits) pass("C-CONTENTSTR", "no bare-string content: property");
}

// ---------------------------------------------------------------------------
// pattern-library guardrails (09 §2 P18–P63; 2026-10-24)
// ---------------------------------------------------------------------------

// D-SOFTCAPSEG — same-line softcap segment where the .gte threshold and the .div divisor are
// different Decimal.pow(10, n) constants. Real incident: c0v1d u-12 gated at 1e15000 but
// divided by 1e1500 (copy-paste lost a zero) — the effect jumps erratically past the stage.
{
    let hits = 0;
    const re = /\.gte\(\s*Decimal\.pow\(\s*10\s*,\s*([\d.eE+]+)\s*\)\s*\)[^;\n]{0,220}?\.div\(\s*Decimal\.pow\(\s*10\s*,\s*([\d.eE+]+)\s*\)/g;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        let m;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            const a = parseFloat(m[1]), b = parseFloat(m[2]);
            if (!isFinite(a) || !isFinite(b) || a === b) continue;
            hits++;
            add(WARN, "D-SOFTCAPSEG", f, m.index, `softcap stage gated at Decimal.pow(10, ${m[1]}) but divides by Decimal.pow(10, ${m[2]}) — threshold and divisor disagree on one line`, "Keep every stage's threshold/divisor/recoat constants identical (they are one scale point, 09 P44/P45). If the offset is deliberate, rewrite so the intent is visible.");
        }
    }
    if (!hits) pass("D-SOFTCAPSEG", "no threshold/divisor mismatch on a softcap line");
}

// D-IMPLICITGLOBAL — assignment to an undeclared 3+ char identifier (`mult = decimalOne` with
// no let/var/const anywhere in the file). Implicit globals leak to window and collide across
// layers; c0v1d's v.gainMult/i.gainMult both leak `mult`/`imult`.
{
    let hits = 0;
    const KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "return", "typeof", "void", "delete", "throw", "new", "case", "else", "do", "in", "of", "await", "yield"]);
    // engine-scope globals a mod file may legitimately reassign (save import: player = tempPlr)
    const ENGINE_GLOBALS = new Set(["player", "tempPlr", "tmp", "options", "modInfo", "layers", "Decimal", "Vue", "break_eternity"]);
    // ...plus every name the ENGINE FILES declare themselves: game.js owns `needCanvasUpdate`
    // (var, line 2), `interval` and `ticking`; utils.js owns `shiftDown`/`ctrlDown`. A mod file
    // reassigning one of those is using the engine's own global, not leaking a new one — the
    // old fixed list flagged the stock toggleChinese() idiom.
    for (const dir of [jsDir, path.join(jsDir, "technical"), path.join(jsDir, "utils")]) {
        let names = [];
        try { names = fs.readdirSync(dir).filter((n) => n.endsWith(".js")); } catch (_) { continue; }
        for (const n of names) {
            const engineRec = loadRec(path.join(dir, n));
            let dm;
            const declRe = /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g;
            while ((dm = declRe.exec(engineRec.clean))) ENGINE_GLOBALS.add(dm[1]);
        }
    }
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const re = /^[ \t]+([A-Za-z_$][\w$]{2,})[ \t]*=(?![=>])/gm;
        const byName = new Map(); // name -> {idx, count}
        let m;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            const name = m[1];
            if (KEYWORDS.has(name) || ENGINE_GLOBALS.has(name)) continue;
            // line-wrapped declaration (`let a = b,` then `c = 1`) — previous line ends with a comma
            const lineStart = rec.clean.lastIndexOf("\n", m.index) + 1;
            if (lineStart > 0) {
                const prev = rec.clean.slice(rec.clean.lastIndexOf("\n", lineStart - 2) + 1, lineStart - 1);
                if (/,[ \t]*$/.test(prev)) continue;
            }
            if (new RegExp("\\b(?:var|let|const)\\s+" + name + "\\b").test(rec.clean)) continue;
            // a function/arrow parameter of the file — assignment to a param is local, not a leak
            const paramRe = new RegExp("(?:function[\\s\\w$]*\\([^)]*\\b" + name + "\\b|\\(\\s*[^()]*\\b" + name + "\\b[^()]*\\)\\s*=>)");
            if (paramRe.test(rec.clean)) continue;
            if (!byName.has(name)) byName.set(name, { idx: m.index, count: 0 });
            byName.get(name).count++;
        }
        for (const [name, info] of byName) {
            hits++;
            add(WARN, "D-IMPLICITGLOBAL", f, info.idx, `assignment to "${name}" without let/var/const (${info.count} site(s)) — implicit global, leaks to window and can collide across layers`, "Declare it (let " + name + " = ...) or attach it to a layer/local scope.");
        }
    }
    if (!hits) pass("D-IMPLICITGLOBAL", "no undeclared identifier assignments");
}

// D-GOALEXHAUST — goal()/done() whose every `return` sits inside an `if`: past the last branch
// the function returns undefined, and undefined goals compare as NaN (c0v1d u-11: three ifs,
// three returns, no default — harmless only because completionLimit happens to equal the arm count).
{
    let hits = 0;
    for (const L of layers) {
        const re = /\b(goal|done)\s*\(\s*\)\s*\{/g;
        let m;
        while ((m = re.exec(L.code))) {
            const body = functionBody(L.code, m.index);
            if (!body || !/\breturn\b/.test(body)) continue;
            const nIf = (body.match(/\bif\s*\(/g) || []).length;
            const nRet = (body.match(/\breturn\b/g) || []).length;
            if (nIf > 0 && nRet <= nIf) {
                hits++;
                add(WARN, "D-GOALEXHAUST", L.file, L.start + m.index, `layer "${L.id}" ${m[1]}(): ${nRet} return(s) across ${nIf} if-arm(s) — no default return, so the value is undefined past the last arm`, "Add a trailing `return <fallback>;` (for goal(): the fully-completed value; for done(): false).");
            }
        }
    }
    if (!hits) pass("D-GOALEXHAUST", "every goal()/done() if-chain has a default return");
}

// D-LAYERSHOWNBOOL — layerShown(){ return "ghost" } truthy-string trick (The Prestige Chain's
// ghost nodes). TMT coerces to true, but every visibility audit downstream now reads a string.
{
    let hits = 0;
    const re = /\blayerShown\s*\(\s*\)\s*\{\s*return\s*(["'])[^"']*\1\s*\}/g;
    for (const L of layers) {
        let m;
        while ((m = re.exec(L.code))) {
            hits++;
            add(WARN, "D-LAYERSHOWNBOOL", L.file, L.start + m.index, `layer "${L.id}" layerShown() returns a string literal — truthy for every value, so the layer is effectively always-visible and visibility tooling sees garbage`, "Return an explicit boolean (true/false or a real condition). For decorative ghost nodes use `return true` plus a nodeStyle that greys them out.");
        }
    }
    if (!hits) pass("D-LAYERSHOWNBOOL", "no string-returning layerShown()");
}

// D-KNOCKOUT — a layer-knockout state (P23, One Dev One Layer `chal7doomed`) exists but some
// main layer never references it: that layer stays visible and ticking while "disabled".
{
    const knockNames = new Set();
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const re = /\b(\w*(?:[Dd]oomed|knockout|Knockout)\w*)\b/g;
        let m;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            knockNames.add(m[1]);
        }
    }
    if (knockNames.size === 0) {
        pass("D-KNOCKOUT", "no layer-knockout state (P23 not in use)");
    } else {
        const missing = [];
        for (const L of layers) {
            if (L.isUtility || L.isSide) continue;
            let guarded = false;
            for (const name of knockNames) if (L.code.includes(name)) { guarded = true; break; }
            if (!guarded) missing.push(L.id);
        }
        if (missing.length) {
            const firstName = [...knockNames][0];
            for (const id of missing) {
                const L = layers.find((x) => x.id === id);
                add(WARN, "D-KNOCKOUT", L.file, L.start, `layer "${id}" never references knockout state "${[...knockNames].join("/")}" in unlocked()/update() — it stays visible and productive while "disabled" (09 P23)`, `Add the two guard lines: unlocked() { return !(player.<x>.${firstName}[n] > 0) } and the same early-return at the top of update(). P23 is only legal when a single generator emits ALL layers.`);
            }
        } else pass("D-KNOCKOUT", "knockout state referenced by every main layer");
    }
}

// D-GACHADATA — the P21 buff-bus contract: arrays read as player.<id>.<neff|ncalc|...>[…] must be
// declared in that layer's startData(), or a fresh save / an old save throws on the first read.
{
    const usage = new Map(); // layerId -> Set(array names)
    const reUse = /player\s*\.\s*(\w+)\s*\.\s*((?:neff|ncalc|gacha|pool|roll|draw)\w*)\s*\[/gi;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        let m;
        while ((m = reUse.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            if (!usage.has(m[1])) usage.set(m[1], new Set());
            usage.get(m[1]).add(m[2]);
        }
    }
    if (usage.size === 0) {
        pass("D-GACHADATA", "no gacha buff-bus arrays in use (P21 not in use)");
    } else {
        let hits = 0;
        for (const L of layers) {
            const names = usage.get(L.id);
            if (!names) continue;
            const sdM = L.code.match(/\bstartData\s*\(/);
            if (!sdM) continue; // D-STARTDATA already fails this layer
            const body = functionBody(L.code, sdM.index);
            const missing = [...names].filter((n) => !new RegExp("\\b" + n + "\\b").test(body));
            if (missing.length) {
                hits++;
                add(FAIL, "D-GACHADATA", L.file, L.start, `layer "${L.id}" reads ${[...names].join(", ")} as player.${L.id}.*[…] but startData() never declares ${missing.join(", ")} — first draw on a fresh/old save throws`, "Declare every bus array (sized pool-cap + 1) in startData() (09 P21).");
            }
        }
        if (!hits) pass("D-GACHADATA", "gacha bus arrays all declared in startData()");
    }
}

// D-FARMCHAL — P18 pairing law: a farm challenge (canComplete:false) needs countcalc(), and its
// onExit must bank with .max() so a worse run can never regress the completion count.
{
    let hits = 0;
    for (const L of layers) {
        if (!/canComplete\s*\(\s*\)\s*\{\s*return\s+false/.test(L.code)) continue;
        const missing = [];
        if (!/\bcountcalc\b/.test(L.code)) missing.push("countcalc()");
        const re = /\bonExit\s*\(\s*\)\s*\{/g;
        let m;
        while ((m = re.exec(L.code))) {
            const body = functionBody(L.code, m.index);
            if (body && !/\.max\(/.test(body)) { missing.push("onExit() must .max() the banked count"); break; }
        }
        if (missing.length) {
            hits++;
            add(WARN, "D-FARMCHAL", L.file, L.start, `layer "${L.id}" has a farm challenge (canComplete:false) but is missing: ${missing.join("; ")}`, "Generate countcalc() and goal() as an inverse pair, and bank onExit as `player.x.comp[i] = tmp.x.challenges[id].countcalc.floor().max(player.x.comp[i])` (09 P18).");
        }
    }
    if (!hits) pass("D-FARMCHAL", "farm challenges (if any) carry countcalc + .max() onExit");
}

// D-AUTOINVERT — the P27/P54 law: per-tick `+1` auto-buys never catch up after offline time and
// paper over non-invertible cost curves. Closed-form inversion (or buyMax) is the fix.
{
    let hits = 0;
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        // buy() handlers legitimately do amount+1 — that IS the manual purchase. Only
        // per-tick auto-buy code (update/automate) is the debt this rule flags.
        const buySpans = [];
        const bre = /\bbuy\s*\(\s*\)\s*\{/g;
        let bm;
        while ((bm = bre.exec(rec.clean))) {
            if (rec.mask[bm.index] !== 0) continue;
            const brace = rec.clean.indexOf("{", bm.index);
            const bEnd = matchBracketFrom(rec.clean, brace);
            if (bEnd > 0) buySpans.push([bm.index, bEnd]);
        }
        const re = /setBuyableAmount\s*\(/g;
        let m, count = 0, firstIdx = null;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            if (buySpans.some(([s, e]) => m.index > s && m.index < e)) continue;
            const open = rec.clean.indexOf("(", m.index);
            const close = matchBracketFrom(rec.clean, open);
            if (close < 0) continue;
            const args = rec.clean.slice(open, close + 1);
            if (!/getBuyableAmount\s*\(/.test(args) || !/\.add\(\s*1\s*\)/.test(args)) continue;
            count++;
            if (firstIdx === null) firstIdx = m.index;
        }
        if (count > 0) {
            hits++;
            add(WARN, "D-AUTOINVERT", f, firstIdx, `${count} auto-buy(s) increment by 1 per tick (setBuyableAmount(..., getBuyableAmount(...).add(1))) — they never catch up after offline time and hide whether the cost curve is invertible at all`, "Inverse-solve the cost curve to a target level and set the amount directly (09 P27/P54), or route through buyMax().");
        }
    }
    if (!hits) pass("D-AUTOINVERT", "no per-tick +1 auto-buys");
}

// D-BATTLELOCK — P49: a layer that owns battle state must lock location-switch clickables while
// a fight is in progress, or the player teleports out of the encounter for free.
{
    let hits = 0;
    for (const L of layers) {
        const hasBattle = /\b(battle|enemy)\b/i.test(L.code);
        const writesLoc = /\.location\s*=\s*[^=]/.test(L.code);
        if (!hasBattle || !writesLoc) continue;
        const guarded = /canClick\s*\(\s*\)\s*\{[^}]*\b(enemy|battle|inBattle|destroying|busy|fighting|combat|curHP)\b/i.test(L.code);
        if (!guarded) {
            hits++;
            add(WARN, "D-BATTLELOCK", L.file, L.start, `layer "${L.id}" writes a .location state and owns battle state, but no canClick() guards the switch on an in-progress fight — the player can teleport away mid-battle (09 P49)`, "Gate every location-switch clickable: canClick() { return !player.<x>.battle.enemy && ... }.");
        }
    }
    if (!hits) pass("D-BATTLELOCK", "location switches (if any) are guarded against in-progress fights");
}

// D-QLEDGER — the "AI decided by itself" tripwire. SKILL.md Stage 1 requires every question
// (S0, Q1-Q8, Q4b type + modifier multi-select) to have a ledger row in design-brief.md §2
// holding the user's answer or a user-confirmed delegation; Stage 2 check 22 gates on it.
// The checker audits the copy inside the game folder.
{
    const REQUIRED_Q = ["S0", "Q1", "Q2", "Q3", "Q4", "Q4B", "Q5", "Q6", "Q7", "Q8"];
    const briefPath = path.join(gameDir, "design-brief.md");
    if (!fs.existsSync(briefPath)) {
        add(WARN, "D-QLEDGER", briefPath, null, "no design-brief.md in the game folder — the question ledger cannot be audited (games generated before this rule may keep their brief elsewhere; new games must write it into the game folder per SKILL.md Stage 2)", "Copy assets/design-brief-template.md into the game folder as design-brief.md and fill the §2 ledger for every question ID — every answer comes from the user, never from inference.");
    } else {
        const src = fs.readFileSync(briefPath, "utf8");
        // Q4B is written with an uppercase B in the brief template. Match both
        // cases and canonicalise below so a correctly filled ledger is not
        // reported as "Q4B: no ledger row" forever (D-QLEDGER false positive).
        const rowRe = /^\|\s*(S0|Q[1-8]B?)\s*\|([^|]*)\|([^|]*)\|/gmi;
        const ledger = new Map();
        let m;
        while ((m = rowRe.exec(src))) ledger.set(m[1].toUpperCase(), m[3].trim());
        const problems = [];
        for (const q of REQUIRED_Q) {
            const ans = ledger.get(q);
            if (ans === undefined) problems.push(`${q}: no ledger row`);
            else if (!ans) problems.push(`${q}: blank answer — the question was not asked`);
            else if (/user-delegated/i.test(ans) && !/confirmed\s*:\s*yes/i.test(ans)) problems.push(`${q}: delegation without a recorded user confirmation`);
        }
        if (problems.length) {
            add(WARN, "D-QLEDGER", briefPath, null, `question ledger incomplete (§2): ${problems.join("; ")}`, "Ask the missing questions (or get the delegation confirmed) and fill the §2 rows — SKILL.md Stage 1: there is no auto-answer mode.");
        } else pass("D-QLEDGER", "question ledger complete (all 10 IDs answered or user-confirmed)");
    }
}

// N-BUYABLEDEAD — a buyable whose effect/amount NOTHING outside its own layer consumes goes
// stale the moment a later row arrives: automating it (P4 step 5) would automate a dead effect.
// Root cause found in the generated games: upgrades always got autobuyers (P4 step 4) but
// buyables never did, because buyables were never wired into later progression
// (user report 2026-10-24; every real top game keeps buyables load-bearing all game —
// Incrementreeverse's three buyables ARE the layer's gain formula, celestial's feed the
// global point exponent).
{
    let hits = 0;
    const hasConsumer = (rec, re, from, to) => {
        re.lastIndex = 0;
        const base = from || 0;
        const hay = to === undefined ? rec.clean : rec.clean.slice(from, to);
        let m;
        while ((m = re.exec(hay))) {
            if (rec.mask[base + m.index] === 0) return true;
        }
        return false;
    };
    for (const L of layers) {
        if (L.isUtility) continue;
        if (!/\bbuyables\s*:\s*\{/.test(L.code)) continue;
        const idEsc = L.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const consumers = new RegExp("(?:\\b(?:get)?[Bb]uyableEffect\\s*\\(\\s*['\"]" + idEsc + "['\"]|\\bgetBuyableAmount\\s*\\(\\s*['\"]" + idEsc + "['\"]|\\btmp\\." + idEsc + "\\.buyables\\b|\\blayers\\." + idEsc + "\\.buyables\\b)", "g");
        let consumed = false;
        for (const f of allModderCandidates) {
            const rec = loadRec(f);
            if (f === L.file) {
                // same file: search OUTSIDE this layer's own span (self-references don't count)
                if (hasConsumer(rec, consumers, 0, L.start) ||
                    (L.end != null && hasConsumer(rec, consumers, L.end, rec.clean.length))) { consumed = true; break; }
            } else if (hasConsumer(rec, consumers)) { consumed = true; break; }
        }
        if (!consumed) {
            hits++;
            add(WARN, "N-BUYABLEDEAD", L.file, L.start, `layer "${L.id}" has buyables that nothing outside this layer consumes (no buyableEffect/getBuyableEffect/getBuyableAmount on "${L.id}" anywhere else) — they go stale once later rows arrive, so an autobuyer for them would automate a dead effect`, "Wire each buyable's effect into a later layer's formula (buyableEffect('this', id) in its gainMult/getResetGain) or gate later content on getBuyableAmount — or mark the buyable as capped phase content in brief §4.1 (09 P4 step 5 / P27 / P54).");
        }
    }
    if (!hits) pass("N-BUYABLEDEAD", "every buyable is consumed outside its own layer");
}

// D-TMPPOINTS — `tmp.<id>.<prop>` where the layer never defines <prop>: engine's updateTempData
// caches ONLY layer-defined functions/values plus a fixed engine set; anything else is
// permanently undefined, and a chained `.times`/`.gte` on it throws EVERY tick. The engine loop
// guards re-entry with a bare `ticking` boolean, so one throw leaves it stuck true = the whole
// game silently freezes (live case, The Smallpox Tree 2026-10-25: tmp.cc.points; 09 P64).
{
    let hits = 0;
    const ENGINE_TMP_PROPS = new Set(["resetGain", "nextAt", "nextAtDisp", "canReset", "notify", "prestigeNotify", "trueGlowColor", "computedNodeStyle"]);
    const TMP_TOPLEVEL = new Set(["pointGen", "other", "backgroundStyle", "displayThings", "scrolled", "gameEnded"]); // tmp.<these> are engine-owned, not layers
    // names defined at the TOP LEVEL of the addLayer(...) object, by brace depth (indentation-style
    // independent: monolith files use spaces, per-layer files use tabs — both yield depth 1)
    const layerTopProps = new Map();
    for (const L of layers) {
        const props = new Set();
        const start = L.code.indexOf("{");
        if (start >= 0) {
            const depthAt = new Array(L.code.length).fill(0);
            let depth = 0;
            for (let j = start; j < L.code.length; j++) {
                const c = L.code[j];
                if (c === "{") depth++;
                else if (c === "}") depth--;
                depthAt[j] = depth;
            }
            const identRe = /([A-Za-z_$][\w$]*)\s*:[^=]/g; // `prop:` object keys (not `==`)
            const fnRe = /([A-Za-z_$][\w$]*)\s*\(/g;        // `prop(` method shorthand (also matches calls — filtered by depth)
            let m;
            while ((m = fnRe.exec(L.code))) {
                if (m.index > start && depthAt[m.index] === 1) props.add(m[1]);
            }
            while ((m = identRe.exec(L.code))) {
                if (m.index > start && depthAt[m.index] === 1) props.add(m[1]);
            }
        }
        layerTopProps.set(L.id, props);
    }
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        const re = /\btmp\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g;
        let m;
        while ((m = re.exec(rec.clean))) {
            if (rec.mask[m.index] !== 0) continue;
            const id = m[1], prop = m[2];
            if (TMP_TOPLEVEL.has(id)) continue;
            if (!layerIds.has(id)) {
                hits++;
                add(FAIL, "D-TMPPOINTS", f, m.index, `tmp.${id}.${prop}: "${id}" is not a layer id (typo? engine never populates it)`, "Read player state or a real layer id; tmp.<id>.<prop> exists only for layers the engine knows.");
                continue;
            }
            if (ENGINE_TMP_PROPS.has(prop)) continue;
            // layer-defined = top level of the addLayer object; deeper hits (e.g. `points:` inside
            // startData's return) are player state, which the engine never caches into tmp
            if (layerTopProps.get(id).has(prop)) continue;
            hits++;
            add(FAIL, "D-TMPPOINTS", f, m.index, `tmp.${id}.${prop}: layer "${id}" never defines "${prop}", so the engine never caches it — it is permanently undefined and any chained Decimal call throws every tick (one throw leaves the engine's ticking flag stuck = silent whole-game freeze)`, "Read player.<id>.<prop> (player state) instead, or define the value as a layer function so updateTemp caches it (09 P64).");
        }
    }
    if (!hits) pass("D-TMPPOINTS", "every tmp.<layer>.<prop> read targets a layer-defined or engine-populated field");
}

// D-CHALOWNRES — a challenge whose canComplete goal is the challenge layer's OWN prestige
// resource AND whose onEnter zeroes that resource AND whose layer has no in-challenge passive
// generation. The engine exits a challenge the moment its own layer prestiges, using the stale
// pre-press cached verdict (game.js doReset -> completeChallenge), and the wiped resource has no
// other in-challenge source — so this exact triple is mathematically unwinnable (live case,
// The Smallpox Tree 2026-10-25: vac 11/12, sur 12, int 11; 09 P65). A goal on a banked resource
// that SURVIVES entry (kept via the layer's doReset guard, no onEnter wipe — Solar Terms' sui
// trials) is the legal variant and is not flagged.
{
    let hits = 0;
    // helper function bodies from mod.js (own-resource reads can hide behind them, e.g. covPct())
    const helperBodies = new Map();
    {
        const re = /function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/g;
        let m;
        while ((m = re.exec(modRec.clean))) {
            let depth = 0, i = m.index + m[0].length - 1;
            for (; i < modRec.clean.length; i++) {
                if (modRec.clean[i] === "{") depth++;
                else if (modRec.clean[i] === "}") { depth--; if (depth === 0) break; }
            }
            helperBodies.set(m[1], modRec.clean.slice(m.index, i + 1));
        }
    }
    for (const L of layers) {
        // per-challenge scan: { id, start } chunks inside the challenges block
        const chalRe = /(\d+)\s*:\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
        let cm;
        while ((cm = chalRe.exec(L.code))) {
            const chalBody = cm[2];
            const cc = chalBody.match(/canComplete\s*\(\s*\)\s*\{([^}]*)\}/);
            if (!cc) continue;
            const body = cc[1];
            const ownRe = new RegExp("\\bplayer\\." + L.id + "\\.points\\b");
            let via = "";
            let hit = ownRe.test(body);
            if (!hit) {
                for (const [name, hb] of helperBodies) {
                    if (new RegExp("\\b" + name + "\\s*\\(").test(body) && ownRe.test(hb)) { hit = true; via = ` (indirectly via ${name}())`; break; }
                }
            }
            if (!hit) continue;
            // legal variant: resource survives entry (no onEnter zeroing) -> satisfiable at entry
            const oe = chalBody.match(/onEnter\s*\(\s*\)\s*\{([^}]*)\}/);
            const wipesOnEnter = oe && new RegExp("player\\." + L.id + "\\.points\\s*=").test(oe[1]);
            if (!wipesOnEnter) continue;
            const pg = L.code.match(/passiveGeneration\s*\(\s*\)\s*\{([^}]*)\}/);
            if (pg && new RegExp('inChallenge\\(\\s*["\']' + L.id + '["\']').test(pg[1])) continue; // in-challenge passive gen: goal can climb on its own
            hits++;
            add(FAIL, "D-CHALOWNRES", L.file, L.start + cm.index, `layer "${L.id}" challenge ${cm[1]}: canComplete goal${via} is the layer's own prestige resource (player.${L.id}.points), onEnter zeroes it, and the layer has no inChallenge passive generation — prestiging this layer immediately exits the challenge on a stale cached verdict, so the challenge is unwinnable`, "Add an inChallenge(\"" + L.id + "\") branch to the layer's passiveGeneration() (goal climbs on its own; claim by clicking the challenge), or stop wiping the resource in onEnter so a pre-banked amount satisfies the goal at entry (09 P65).");
        }
    }
    if (!hits) pass("D-CHALOWNRES", "no challenge wipes its own prestige-resource goal on entry without in-challenge passive generation");
}

// D-CUSTOMNEXTAT — a custom layer must define getNextAt() AND getResetGain(): the engine's
// getNextAt() custom branch calls `layers[layer].getNextAt(canMax)` with NO guard
// (game.js:67), and getResetGain() likewise (game.js:32) — both run every frame from temp
// recompute, so an undefined hook is "layers[layer].getNextAt is not a function" at boot
// with Vue stuck on Loading. Static checks and the Node smoke harness never call these
// paths — ONLY a real browser does, which is exactly the class this checker exists to
// pre-empt (live case, The Smallpox Tree 2026-10-25 §12 #1: cmp/cert booted into a white
// screen until getNextAt was added; 09 P8).
{
    let hits = 0;
    for (const L of layers) {
        if (L.isUtility || L.type !== "custom") continue;
        const mask = maskOf(L);
        if (!mask) continue;
        const has = (name) => codeMatches(L.code, mask, new RegExp("(?:^|[,{\\n])\\s*" + name + "\\s*[(:]", "g")).length > 0;
        if (!has("getNextAt")) {
            hits++;
            add(FAIL, "D-CUSTOMNEXTAT", L.file, L.start,
                `CUSTOM layer "${L.id}" defines no getNextAt() — the engine's getNextAt() custom branch calls layers.${L.id}.getNextAt(canMax) unguarded (game.js:67) every frame from temp recompute, so a real browser throws "layers[layer].getNextAt is not a function" at boot and Vue stays on Loading. Static checks and the Node harness never call it, which is why this must be caught in source.`,
                "Define `getNextAt(canMax) { ... }` returning a Decimal (the cost of the next unit), per 09 P8.");
        }
        if (!has("getResetGain")) {
            hits++;
            add(FAIL, "D-CUSTOMNEXTAT", L.file, L.start,
                `CUSTOM layer "${L.id}" defines no getResetGain() — the engine's getResetGain() custom branch calls layers.${L.id}.getResetGain() unguarded (game.js:32) every frame, so tmp.${L.id}.resetGain is a thrown error / undefined in a real browser while the Node harness never calls it (09 P8).`,
                "Define `getResetGain() { ... }` returning a Decimal gain for one press (0 when none), per 09 P8.");
        }
    }
    if (!hits) pass("D-CUSTOMNEXTAT", "every custom layer defines getNextAt() and getResetGain()");
}

// D-DIFFNUM — the engine hands layer update() a NUMERIC diff (game.js:353
// `layers[layer].update(diff)`; the same loop does `diff > limit` and
// `tmp.pointGen.times(diff)` on it as a number). Any METHOD call on the raw parameter
// (`diff.times(...)`, `diff.add(...)`) throws TypeError EVERY tick in a real browser.
// A test harness that passes a Decimal masks exactly this crash — the bundled simulator
// now passes the numeric diff and reports the throw, and this rule catches it in source
// (live case, The Smallpox Tree 2026-10-25 §12 #2: `diff.times is not a function` every
// frame after sur unlocked; the sim had run clean for hours).
{
    let hits = 0;
    const METHODS = "(?:times|add|sub|mul|div|pow|sqrt|cbrt|log|exp|max|min|gte|gt|lte|lt|eq|floor|ceil|round|neg|abs|recip|toNumber|toFixed|toString)";
    for (const L of layers) {
        if (L.isUtility) continue;
        const mask = maskOf(L);
        if (!mask) continue;
        for (const dm of codeMatches(L.code, mask, /(?:^|[,{\n])\s*update\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{/g)) {
            const param = dm[1];
            const brace = L.code.indexOf("{", dm.index);
            const end = matchBracketFrom(L.code, brace);
            if (end < 0) continue;
            const body = L.code.slice(brace, end + 1);
            const bodyMask = mask.slice(brace, end + 1);
            // normalized anywhere in the body (`diff = new Decimal(diff)`) -> every later read is Decimal-safe
            if (codeMatches(body, bodyMask, new RegExp("\\b" + param + "\\s*=\\s*new\\s+Decimal\\s*\\(\\s*" + param, "g")).length) continue;
            const callRe = new RegExp("\\b(" + param + ")\\.(" + METHODS + ")\\s*\\(", "g");
            const seen = new Set();
            for (const mm of codeMatches(body, bodyMask, callRe)) {
                const key = mm[1] + "." + mm[2];
                if (seen.has(key)) continue; // one finding per param.method, not per call site
                seen.add(key);
                hits++;
                add(FAIL, "D-DIFFNUM", L.file, L.start + dm.index,
                    `layer "${L.id}" update() calls a Decimal method on its raw diff parameter (\`${key}(...)\`) — the engine passes update() a NUMERIC diff (game.js:353), so every method call on it throws TypeError every tick in a real browser, while a harness passing a Decimal runs clean and hides it.`,
                    "Normalize at the top of the hook: `update(diff) { diff = new Decimal(diff); ... }` — plain arithmetic like `diff * 2` is fine on the number; only method calls need the Decimal.");
            }
        }
    }
    if (!hits) pass("D-DIFFNUM", "no update() calls Decimal methods on the raw numeric diff");
}

// ===========================================================================
// Phase-⑫ late-game display & engine-API rules (2026-12-12, The Riemann Theorems Tree
// whole-game bug hunt). Every rule below encodes a defect that shipped past ALL of the rules
// above with 0 FAIL, because each one lives in the gap between "the code runs" and "the
// player can read or reach it":
//   D-TEXTCODE    (FAIL) a prose string literal contains raw JS (player./new Decimal()/tmp[)
//   N-TEXTSTYLE   (WARN) method-call notation in prose (".log10", ".pow(") — reads as code
//   N-TEXTSCI     (WARN) scientific notation in prose ("1e4"); amounts print in full digits
//   N-AUTOBUYGUARD (FAIL) autoUpgrade present and no ownership guard, so the string/number id
//                 mismatch re-buys (and re-charges) every click-bought upgrade
//   N-BUYMAXDEAD  (FAIL) a buyable defines buyMax() but nothing can reach it
//   N-MULTROUND   (WARN) effectDisplay formats a fractional multiplier with formatWhole
//   N-SINGLETAB   (WARN) object-form tabFormat with one key renders a lone subtab button
//   N-LANGCHROME  (WARN) a language mode exists but engine chrome is hard-coded English
// ===========================================================================

// Text literals for the display rules: plain quotes as-is, template literals with their
// ${…} interpolation code removed (that code is legitimate JS, not prose).
function textLiterals(rec) {
    const { src, mask } = rec;
    const out = [];
    let i = 0;
    while (i < src.length) {
        const st = mask[i];
        if (st === 1) {
            const q = src[i];
            let j = i + 1, buf = "";
            while (j < src.length && src[j] !== q && src[j] !== "\n") {
                if (src[j] === "\\") { buf += src[j + 1] || ""; j += 2; continue; }
                buf += src[j]; j++;
            }
            if (buf) out.push({ text: buf, start: i });
            i = j + 1;
            continue;
        }
        if (st === 2) {
            const start = i;
            let j = i + 1, buf = "";
            while (j < src.length && mask[j] === 2) {
                if (src[j] === "\\") { buf += src[j + 1] || ""; j += 2; continue; }
                if (src[j] === "$" && src[j + 1] === "{") {
                    let d = 1; j += 2;
                    while (j < src.length && d > 0) {
                        if (src[j] === "{") d++;
                        else if (src[j] === "}") d--;
                        j++;
                    }
                    continue;
                }
                if (src[j] === "`") { j++; break; }
                buf += src[j]; j++;
            }
            if (buf) out.push({ text: buf, start });
            i = j;
            continue;
        }
        i++;
    }
    return out;
}

// D-TEXTCODE / N-TEXTSTYLE / N-TEXTSCI — prose must read as prose.
{
    const looksLikeText = (s) => /[\s\u3000-\u9fff\uff00-\uffef]/.test(s) || s.length > 40;
    let codeHits = 0, styleHits = 0, sciHits = 0;
    const seenLines = new Set(); // one finding per rule per line (zh/en args share a line)
    for (const f of allModderCandidates) {
        const rec = loadRec(f);
        for (const lit of textLiterals(rec)) {
            if (!looksLikeText(lit.text)) continue;
            const line = lineOf(rec.lines, lit.start);
            const once = (rule) => {
                const k = rule + "|" + f + "|" + line;
                if (seenLines.has(k)) return false;
                seenLines.add(k);
                return true;
            };
            const codeM = lit.text.match(/\bplayer\.[\w.]+|\bnew\s+Decimal\s*\(|\btmp\[[^\]]*\]/);
            if (codeM) {
                codeHits++;
                if (once("D-TEXTCODE")) add(FAIL, "D-TEXTCODE", f, lit.start,
                    `a user-facing string contains raw JavaScript (\`${codeM[0]}\`) — a code expression was baked into text the player reads`,
                    "Build display text from resource names and pre-formatted numbers (L(\"资源源：\" + name, \"source: \" + name)); never concatenate an expression source string into a description.");
                continue;
            }
            const styleM = lit.text.match(/\.log10\b|\.pow\s*\(/);
            if (styleM) {
                styleHits++;
                if (once("N-TEXTSTYLE")) add(WARN, "N-TEXTSTYLE", f, lit.start,
                    `a user-facing string uses method-call notation (\`${styleM[0]}\`) — it reads as code`,
                    "Write formulas in function notation: \"×(log10(source + 1) + 1)\" rather than \"×(source+1).log10+1\".");
            }
            const sciM = lit.text.match(/\b\d+(?:\.\d+)?e\d+\b/);
            if (sciM) {
                sciHits++;
                if (once("N-TEXTSCI")) add(WARN, "N-TEXTSCI", f, lit.start,
                    `a user-facing string shows "${sciM[0]}" — scientific notation; the standing display rule is full digits with thousands separators`,
                    "Print amounts through formatWhole/formatMult (the template's full-digit formatter) and write thresholds like 10,000 instead of 1e4.");
            }
        }
    }
    if (!codeHits) pass("D-TEXTCODE", "no raw JavaScript inside display text");
    if (!styleHits) pass("N-TEXTSTYLE", "no method-call notation inside display text");
    if (!sciHits) pass("N-TEXTSCI", "no scientific notation inside display text");
}

// N-AUTOBUYGUARD — the engine's autobuyer iterates ids with for-in (STRINGS) while a click
// passes numbers; stock buyUpg() compares with includes(id), so every click-bought upgrade is
// bought — and charged — a second time once autoUpgrade turns on. Guard either in the engine
// (hasUpgrade in buyUpg) or in every upgrade's canAfford().
{
    const autoLayers = [];
    for (const L of layers) {
        if (L.isUtility) continue;
        const mask = maskOf(L);
        if (!mask) continue;
        if (codeMatches(L.code, mask, /\bautoUpgrade\s*[:(]/g).length) autoLayers.push(L);
    }
    if (!autoLayers.length) {
        pass("N-AUTOBUYGUARD", "no autoUpgrade hook — n/a");
    } else {
        let engineGuarded = false;
        const utilsPath = path.join(jsDir, "utils.js");
        if (fs.existsSync(utilsPath)) {
            const uRec = loadRec(utilsPath);
            const fn = uRec.clean.match(/function\s+buyUpg\s*\(/);
            if (fn) engineGuarded = /hasUpgrade\s*\(\s*layer\s*,\s*id\s*\)/.test(functionBody(uRec.clean, fn.index));
        }
        if (engineGuarded) {
            pass("N-AUTOBUYGUARD", "buyUpg() refuses owned ids (engine patched)");
        } else {
            let hits = 0, checked = 0;
            for (const L of layers) {
                if (L.isUtility) continue;
                const rec = fileRecs.get(L.file);
                if (!rec) continue;
                const bad = [];
                for (const s of layerUpgradeSpans(rec, L, "upgrades")) {
                    checked++;
                    const guarded = /\bcanAfford\s*[:(]/.test(s.text) && /hasUpgrade\s*\(/.test(s.text);
                    if (!guarded) bad.push({ key: s.key, start: s.start });
                }
                if (!bad.length) continue;
                hits += bad.length;
                add(FAIL, "N-AUTOBUYGUARD", L.file, L.start + bad[0].start,
                    `layer "${L.id}" has ${bad.length} upgrade(s) with no ownership guard (${bad.slice(0, 6).map((b) => b.key).join(", ")}${bad.length > 6 ? ", …" : ""}), and the engine's buyUpg() matches ids with includes(): the autobuyer (autoUpgrade in "${autoLayers[0].id}") passes STRING ids while a click passes numbers, so each click-bought upgrade is bought and charged twice`,
                    "Return false once owned: `canAfford() { return !hasUpgrade(this.layer, this.id) && player[...].points.gte(this.cost) }` — or patch the engine's buyUpg() to use hasUpgrade(layer, id) (the bundled template does).");
            }
            if (!hits) pass("N-AUTOBUYGUARD", `autoUpgrade present but every upgrade guards ownership (${checked} checked)`);
        }
    }
}

// N-BUYMAXDEAD — stock v2.7 has buyMaxBuyable() but NOTHING calls it: the buyable button's
// click handler only runs buy(). A buyable that defines buyMax() and nothing else is a dead
// promise (the Formula panel even advertises "Buy Max spends the geometric sum").
{
    let engineRoutes = false;
    const utilsPath = path.join(jsDir, "utils.js");
    if (fs.existsSync(utilsPath)) {
        const uRec = loadRec(utilsPath);
        const fn = uRec.clean.match(/function\s+buyBuyable\s*\(/);
        if (fn) {
            const body = functionBody(uRec.clean, fn.index);
            engineRoutes = /buyMaxPressed\s*\(\s*\)/.test(body) && /buyMaxBuyable\s*\(/.test(body);
        }
    }
    let hits = 0, defined = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        for (const s of layerUpgradeSpans(rec, L, "buyables")) {
            if (!/\bbuyMax\s*[:(]/.test(s.text)) continue;
            defined++;
            if (engineRoutes) continue;
            const buyM = s.text.match(/\bbuy\s*\(\s*\)\s*\{/);
            if (buyM) {
                const body = functionBody(s.text, s.text.indexOf("buy", buyM.index));
                if (/buyMax|geometricBuyMax|buyMaxBuyable/.test(body)) continue;
            }
            hits++;
            add(FAIL, "N-BUYMAXDEAD", L.file, L.start + s.start,
                `layer "${L.id}" buyable ${s.key} defines buyMax() but nothing can reach it — stock buyBuyable() only ever calls buy(), and buyMaxBuyable() has no caller in v2.7`,
                "Route a modifier click from buy(): `if (buyMaxPressed()) { buyMaxBuyable(this.layer, this.id); return }` — or patch the engine's buyBuyable() (the bundled template does). Say so in the tooltip.");
        }
    }
    if (!defined) pass("N-BUYMAXDEAD", "no buyable defines buyMax — n/a");
    else if (!hits) pass("N-BUYMAXDEAD", `every buyMax() is reachable (${defined} checked)`);
}

// N-MULTROUND — effectDisplay() of a fractional multiplier through formatWhole(): ×1.1 prints
// as "×1" and ×2.35 as "×2", so the upgrade reads as doing nothing.
{
    let hits = 0, checked = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const mask = maskOf(L);
        if (!mask) continue;
        const re = /\beffectDisplay\s*(?:\(\s*\)\s*\{|:\s*function\s*\()/g;
        let m;
        while ((m = re.exec(L.code))) {
            if (mask[m.index] !== 0) continue;
            const brace = L.code.indexOf("{", m.index);
            if (brace < 0) continue;
            const end = matchBracketFrom(L.code, brace);
            if (end < 0) continue;
            const body = L.code.slice(brace, end + 1);
            checked++;
            if (/\bformatWhole\s*\(/.test(body) && /\.pow\s*\(|\.log\s*\(|\.log10\s*\(/.test(body)) {
                hits++;
                add(WARN, "N-MULTROUND", L.file, L.start + m.index,
                    `layer "${L.id}" effectDisplay() formats a fractional multiplier with formatWhole() — values like ×1.1 and ×2.35 print as "×1" and "×2", so the upgrade looks like it does nothing`,
                    "Use a two-decimal formatter below 100 (the template's formatMult: `d.toFixed(2)` with trailing zeros trimmed) and formatWhole only above 100.");
            }
        }
    }
    if (!hits) pass("N-MULTROUND", "multiplier readouts keep their decimals");
}

// N-SINGLETAB — object-form tabFormat with exactly one key makes the engine render a lone
// subtab button labelled with that key ("main") above the content. Array-form has no bar.
{
    let hits = 0, checked = 0;
    for (const L of layers) {
        if (L.isUtility) continue;
        const rec = fileRecs.get(L.file);
        if (!rec) continue;
        const objStart = rec.clean.indexOf("{", L.start);
        if (objStart < 0 || objStart >= L.end) continue;
        const k = topLevelKeys(rec.clean, rec.mask, objStart, L.end).find((x) => x.key === "tabFormat");
        if (!k) continue;
        let i = k.idx + "tabFormat".length;
        while (i < L.end && (rec.mask[i] !== 0 || /\s/.test(rec.clean[i]))) i++;
        if (rec.clean[i] !== ":") continue;
        i++;
        while (i < L.end && (rec.mask[i] !== 0 || /\s/.test(rec.clean[i]))) i++;
        if (rec.clean[i] !== "{") continue;
        const close = matchBracket(rec.clean, rec.mask, i);
        if (close < 0) continue;
        const keys = topLevelKeys(rec.clean, rec.mask, i, close).filter((x) => !/^(rows|cols)$/i.test(x.key));
        checked++;
        if (keys.length === 1) {
            hits++;
            add(WARN, "N-SINGLETAB", L.file, L.start + k.idx,
                `layer "${L.id}" uses object-form tabFormat with a single key ("${keys[0].key}") — the engine renders a lone subtab button labelled with that key above the content`,
                "Use array-form tabFormat for a single-panel page: tabFormat: [ …content items… ] — no subtab bar is rendered.");
        }
    }
    if (!hits) pass("N-SINGLETAB", checked ? "no single-key tabFormat (a lone subtab button)" : "no object-form tabFormat — n/a");
}

// N-LANGCHROME — a language mode exists but the engine chrome is hard-coded English, so half
// the UI stays English after the toggle. The bundled template calls L() in its chrome.
{
    let lang = false;
    for (const f of allModderCandidates) {
        if (/chinesemode|toggleChinese/.test(loadRec(f).src)) { lang = true; break; }
    }
    if (!lang) {
        pass("N-LANGCHROME", "no language mode declared — n/a");
    } else {
        const checks = [
            { rel: "js/components.js", needles: ["Currently:", "Cost:"], label: "upgrade cards" },
            { rel: "js/technical/systemComponents.js", needles: ["Autosave:", "Time Played:"], label: "overlay / options / info" },
            { rel: "index.html", needles: ["Play Again"], label: "end screen" },
        ];
        let hits = 0, checkedFiles = 0;
        for (const c of checks) {
            const p = path.join(gameDir, c.rel);
            if (!fs.existsSync(p)) continue;
            checkedFiles++;
            const src = fs.readFileSync(p, "utf8");
            const raw = c.needles.filter((n) => src.includes(n));
            if (raw.length && !/L\s*\(\s*["']/.test(src)) {
                hits++;
                add(WARN, "N-LANGCHROME", p, null,
                    `the game declares a language mode but ${c.label} still hard-codes English chrome (${raw.map((n) => `"${n.trim()}"`).join(", ")}) — switching to the other language leaves these labels in English`,
                    "Call L(\"中文\", \"English\") in the engine templates (the bundled template does), or record in the brief that the chrome stays English by design.");
            }
        }
        if (!hits) pass("N-LANGCHROME", checkedFiles ? "engine chrome follows the language toggle" : "no engine files to check — n/a");
    }
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
const counts = { PASS: 0, WARN: 0, FAIL: 0 };
for (const f of findings) counts[f.level]++;

if (asJson) {
    console.log(JSON.stringify({ game: path.resolve(gameDir), findings, counts, exitCode: counts.FAIL > 0 ? 1 : 0 }, null, 2));
} else {
    console.log(`== static_checks: ${path.resolve(gameDir)} ==`);
    for (const f of findings) {
        const loc = f.file ? ` ${f.file}${f.line ? ":" + f.line : ""}` : "";
        console.log(`[${f.level}] ${f.rule}${loc} — ${f.msg}`);
        if (f.fix) console.log(`         fix: ${f.fix}`);
    }
    console.log(`--`);
    console.log(`Summary: ${counts.PASS} PASS, ${counts.WARN} WARN, ${counts.FAIL} FAIL`);
    if (counts.WARN > 0) console.log("Every WARN needs a written acceptance reason in the design brief (SKILL.md Stage 5).");
    if (counts.FAIL > 0) console.log("FAILs block manual testing — fix all of them first (SKILL.md Stage 5).");
}

process.exit(counts.FAIL > 0 ? 1 : 0);
