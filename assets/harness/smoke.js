/* =============================================================================
 * smoke.js — TMT load-time harness (bundled with the tmt-game-generator skill, stage 5.5).
 *
 * WHY THIS EXISTS
 *   static_checks.js reads the source as TEXT. It cannot tell you that a file
 *   throws while loading, that two layers share an id, that a startData() breaks
 *   the contract, or that a formula returns NaN. All four were real defects in
 *   generated games, and all four are invisible until the page is opened.
 *   This harness loads the REAL mod files in Node with engine stubs and asserts
 *   them, so no defect class waits for the full browser pass (Stage 6.5) — the
 *   per-layer micro-gates (Stage 4.2) boot partial games even earlier.
 *
 * USAGE
 *   node assets/harness/smoke.js <game-folder> [--json]
 *   Copy it into <game>/tools/smoke.js and run `node tools/smoke.js` from there.
 *
 * SCOPE (deliberate)
 *   It does NOT port the engine's economy — use simulate.js for pacing.
 *   It checks: load order, load-time throws, duplicate ids, startData contract,
 *   modFiles completeness, component shape, and NaN/undefined in the hooks it can
 *   call safely with a zeroed player. A second pass (S-MAXTHROW/S-MAXNAN) repeats the
 *   probes against a MAXIMAL save — every gate true, every upgrade/milestone owned,
 *   every buyable/clickable owned, real effect() bodies executed — because a crash
 *   hidden behind `if (hasUpgrade(…))` is invisible to a fresh save.
 *
 * NOTE: deliberately NOT strict mode — function declarations must leak between
 * evals exactly like <script> globals in the browser.
 * ========================================================================== */
"use strict";

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const explicitGame = args.filter((a) => !a.startsWith("--"))[0];
// Works both from <skill>/assets/harness/smoke.js and copied to <game>/tools/smoke.js:
const defaultGame = fs.existsSync(path.join(__dirname, "..", "js", "mod.js"))
    ? path.join(__dirname, "..")
    : path.join(__dirname, "..", "..");
const game = path.resolve(explicitGame || defaultGame);
if (!fs.existsSync(path.join(game, "js", "mod.js"))) {
    console.error("no js/mod.js under " + game + " — pass the game folder as the first argument");
    process.exit(2);
}

const findings = [];
const fail = (rule, msg) => findings.push({ level: "FAIL", rule, msg });
const warn = (rule, msg) => findings.push({ level: "WARN", rule, msg });
const info = (msg) => { if (!asJson) console.log(msg); };

// --- Decimal ---------------------------------------------------------------
// Normally the game's own vendored copy. A bare fixture (or a game whose engine files
// were pruned) falls back to the copy bundled with the skill's template, so the harness
// never reports an infrastructure error where it should report a game error.
const decimalCandidates = [
    path.join(game, "js", "technical", "break_eternity.js"),
    path.join(__dirname, "..", "..", "template", "js", "technical", "break_eternity.js"),
];
const decimalPath = decimalCandidates.find((p) => fs.existsSync(p));
if (!decimalPath) {
    console.error("no break_eternity.js found in the game or in the bundled template");
    process.exit(2);
}
const Decimal = require(decimalPath);
if (typeof Decimal !== "function") {
    console.error("break_eternity.js did not export a Decimal constructor");
    process.exit(2);
}

// --- engine stubs ----------------------------------------------------------
global.window = global;
global.Decimal = Decimal;
global.format = (x) => (x && x.toString ? x.toString() : String(x));
global.formatWhole = (x) => (x && x.floor ? x.floor().toString() : String(x));
global.formatTime = (s) => String(s);
global.formatSmall = global.format;
const FALSE = () => false;
["hasUpgrade", "hasMilestone", "hasAchievement", "hasChallenge", "inChallenge",
 "maxedChallenge", "canReset", "hasTree", "isBuyableAffordable"].forEach((fn) => { global[fn] = FALSE; });
global.challengeEffect = () => new Decimal(1);
global.TREE_LAYERS = [];
global.UP = 0; global.DOWN = 1; global.LEFT = 2; global.RIGHT = 3;
global.softcap = (v, cap, p) => (v.gt(cap) ? v.pow(p).times(cap.pow(1 - p)) : v);
global.doReset = () => {};
global.layerDataReset = () => {};
global.addNode = () => {};
global.getBuyableAmount = (l, id) => (player[l].buyables[id] || new Decimal(0));
// engine write-helpers that live layer update()/action code calls. Stubbed, not
// simulated: this harness answers "does it throw?", simulate.js answers "does it pace?".
global.addPoints = () => new Decimal(0);
global.addPointsNoReturn = () => {};
global.addResource = () => {};
global.setBuyableAmount = (l, id, v) => { player[l].buyables[id] = v; };
global.buyUpgrade = () => {};
global.buyBuyable = () => {};
global.upgradeEffect = (l, id) => new Decimal(1);
global.buyableEffect = (l, id) => new Decimal(1);
// The rest of the engine's effect accessors (js/utils/easyAccess.js) and UI helpers.
// Pass B executes code paths a fresh save never opens, so every one of these that was
// missing showed up as a phantom "X is not defined" against real games.
global.achievementEffect = (l, id) => new Decimal(1);
global.clickableEffect = (l, id) => new Decimal(1);
global.gridEffect = (l, id) => new Decimal(1);
global.getClickableState = () => new Decimal(0);
global.setClickableState = () => {};
global.getGridData = () => new Decimal(0);
global.setGridData = () => {};
global.addBuyables = () => {};
global.canEnterChallenge = () => false;
global.canExitChallenge = () => false;
global.startChallenge = () => {};
global.exitChallenge = () => {};
global.doPopup = () => {};
global.showTab = () => {};
global.showNavTab = () => {};
global.options = {};          // js/utils/options.js: `let options = {}`
global.buyMaxPressed = false;
global.challengeCompletions = () => new Decimal(0);
global.completeChallenge = () => {};
global.getPointGen = () => new Decimal(1);
global.run = (fn) => (typeof fn === "function" ? fn() : undefined);
global.canBuy = () => false;
global.canAfford = () => false;
global.formatGain = global.format;
global.formatWholeGain = global.formatWhole;
global.softcapHTML = (x) => x;
// `new someAccessor(…)` is legal in the browser — the engine's accessors are function
// declarations — and evaluates to the accessor's return value. An arrow stub is not
// constructible, so `new getBuyableAmount(…)` reported 97 phantom throws against
// Celestial Incremental. Keep every accessor constructible.
for (const name of ["getBuyableAmount", "setBuyableAmount", "upgradeEffect", "buyableEffect", "achievementEffect",
                    "clickableEffect", "gridEffect", "challengeEffect", "getClickableState", "getGridData",
                    "challengeCompletions", "getPointGen"])
    if (typeof global[name] === "function")
        global[name] = new Proxy(global[name], { construct: (t, args) => Reflect.apply(t, undefined, args) });

const LAYERS = {};
const order = [];
global.addLayer = function (id, def) {
    if (typeof id !== "string" || !id) { fail("S-ID", "addLayer with a non-literal id — the layer is invisible to every tool"); return; }
    if (LAYERS[id]) fail("S-DUPID", 'duplicate layer id "' + id + '" — the later definition is dropped by the engine');
    if (!def || typeof def !== "object") { fail("S-NODEF", 'addLayer("' + id + '", …) second argument is not an object at runtime'); return; }
    if (typeof def.startData === "function") {
        let sd;
        try { sd = def.startData(); } catch (e) { fail("S-STARTDATA", id + ": startData() threw — " + e.message); }
        if (sd) {
            if (!("unlocked" in sd)) fail("S-STARTDATA", id + ": startData() has no `unlocked`");
            if (!sd.points || typeof sd.points.add !== "function") fail("S-STARTDATA", id + ": startData().points is not a Decimal");
            for (const k of Object.keys(sd)) {
                if (k === "unlocked") continue;
                if (sd[k] === undefined) warn("S-STARTDATA", id + ": startData()." + k + " is undefined");
            }
        }
    } else if (id !== "tree-tab" && !def.leftTab) {
        fail("S-NOSTARTDATA", id + ": no startData() — NaN cascades on first load");
    }
    LAYERS[id] = def;
    // Stub fidelity (14 §2): the engine's setupLayer tags the definition with its own id
    // (03 §2 "layer is assigned automagically"); layer-level hooks read this.layer.
    if (!("layer" in def)) def.layer = id;
    order.push(id);
};
const compStub = () => ({ cost: new Decimal(1), effect: new Decimal(1), amount: new Decimal(0), unlocked: true, canComplete: () => false });
const layerStub = () => new Proxy({}, { get(t, k) {
    if (k === "buyables" || k === "upgrades" || k === "challenges" || k === "milestones" || k === "clickables") return new Proxy({}, { get: () => compStub() });
    return new Decimal(1);
}});
global.tmp = new Proxy({}, { get: () => layerStub() });

// --- which files, in which order -------------------------------------------
// index.html's local <script src> order is the truth: a lang/text layer must load
// before mod.js, and the technical/ + utils/ + game.js + components.js files are
// the engine (already stubbed above, and never re-executed here).
const ENGINE = /^js\/(technical|utils)\/|^js\/(game|components|utils)\.js$|^js\/Demo\//;
const indexHtml = path.join(game, "index.html");
if (!fs.existsSync(indexHtml)) fail("S-MISSING", "index.html does not exist in " + game + " — cannot read <script src> load order");
const html = fs.existsSync(indexHtml) ? fs.readFileSync(indexHtml, "utf8") : "";
const htmlScripts = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)]
    .map((m) => m[1])
    .filter((s) => !/^https?:|^\/\//.test(s))
    .map((s) => s.replace(/^\.?\//, ""))
    .filter((s) => s.startsWith("js/") && !ENGINE.test(s));

const modSrc = fs.readFileSync(path.join(game, "js", "mod.js"), "utf8");
const mf = modSrc.match(/modFiles\s*:\s*\[([\s\S]*?)\]/);
const modFiles = mf ? [...mf[1].matchAll(/["']([^"']+)["']/g)].map((m) => "js/" + m[1]) : [];
if (!mf) fail("S-MODFILES", "modInfo.modFiles not found (or not a literal array) in js/mod.js");

const files = [];
const push = (f) => { if (f && !files.includes(f) && !ENGINE.test(f)) files.push(f); };
htmlScripts.filter((f) => /\/lang\//.test(f)).forEach(push);   // text layer first
push("js/mod.js");
modFiles.forEach(push);
htmlScripts.forEach(push);
files.forEach((f) => { if (!fs.existsSync(path.join(game, f))) fail("S-MISSING", f + " does not exist (listed in modFiles / index.html)"); });

const loadable = files.filter((f) => fs.existsSync(path.join(game, f)) && !/tree\.js$/.test(f));
/* const/let -> var so the mod code can be eval'd, but never inside a string or a
 * comment. Mask those spans with a tiny state machine, then rewrite unmasked matches
 * only; "var " has no newline, so sourceURL line numbers stay 1:1. */
function constToVar(src) {
    const mask = new Uint8Array(src.length);
    let i = 0, inS = null, inL = false, inB = false;
    while (i < src.length) {
        const c = src[i], n = src[i + 1];
        if (inL) { if (c === "\n") inL = false; mask[i] = 1; i++; continue; }
        if (inB) { mask[i] = 1; if (c === "*" && n === "/") { mask[i + 1] = 1; inB = false; i += 2; continue; } i++; continue; }
        if (inS) {
            mask[i] = 1;
            if (c === "\\") { mask[i + 1] = 1; i += 2; continue; }
            if (c === inS) inS = null;
            i++; continue;
        }
        if (c === "/" && n === "/") { inL = true; mask[i] = 1; i++; continue; }
        if (c === "/" && n === "*") { inB = true; mask[i] = 1; i++; continue; }
        if (c === '"' || c === "'" || c === "`") { inS = c; mask[i] = 1; i++; continue; }
        i++;
    }
    return src.replace(/\b(?:const|let)\s+(?=[A-Za-z_$])/g, (m, off) => mask[off] ? m : "var ");
}
for (const f of loadable) {
    const code = constToVar(fs.readFileSync(path.join(game, f), "utf8"));
    try { (0, eval)(code); }
    catch (e) { fail("S-LOAD", f + " threw at load: " + e.message); }
}

// --- modInfo / wiring sanity ----------------------------------------------
if (order.length === 0) fail("S-NOLAYER", "no addLayer() call executed — every file failed to load or modFiles is empty");

// --- build a mock player from the real startData() ------------------------
// Every layer starts UNLOCKED so that its hooks actually execute: a hook that
// throws only when the layer is reachable is exactly the defect we are hunting.
const mockPlayer = {};
for (const id of order) {
    let sd = {};
    try { sd = LAYERS[id].startData ? LAYERS[id].startData() : {}; } catch (_) { sd = {}; }
    mockPlayer[id] = Object.assign({}, sd, {
        unlocked: true,
        upgrades: [],
        milestones: [],
        challenges: [],
        buyables: sd.buyables || {},
        clickables: sd.clickables || {},
    });
    if (!mockPlayer[id].points || typeof mockPlayer[id].points.add !== "function") mockPlayer[id].points = new Decimal(0);
}
global.player = mockPlayer;
// the engine merges mod.js's addedPlayerData() into the save root; do the same,
// or every hook that reads a global counter (player.truthBest, player.erasSeen…)
// throws against the mock and reports a phantom defect.
if (typeof global.addedPlayerData === "function") {
    try { Object.assign(global.player, global.addedPlayerData()); }
    catch (e) { fail("S-ADDEDDATA", "addedPlayerData() threw at load: " + e.message); }
}
global.player.points = global.player.points || new Decimal(10);
for (const k of order) if (!global.player[k]) global.player[k] = mockPlayer[k];
// the engine exposes the layer registry as `layers`; doReset hooks and update() read it
global.layers = LAYERS;

// --- exercise the hooks ---------------------------------------------------
for (const id of order) {
    const L = LAYERS[id];
    const probe = (name) => {
        if (typeof L[name] !== "function") return;
        try {
            // Stub fidelity (14 §2): the engine invokes layer-level hooks as method calls on the
            // layer definition (game.js getResetGain/getNextAt: layers[layer].getResetGain();
            // temp.js updateTempData: layerData[item]()), so this === the definition. A bare
            // {layer,id} stub here made custom layers' this.gainMult() a phantom throw.
            const v = L[name].call(L);
            if (v === undefined) fail("S-UNDEF", id + "." + name + "() returned undefined");
            else if (v !== null && typeof v.toString === "function" && /NaN/.test(v.toString())) fail("S-NAN", id + "." + name + "() returned NaN");
        } catch (e) { fail("S-HOOKTHROW", id + "." + name + "() threw with a fresh save: " + e.message); }
    };
    probe("gainMult"); probe("gainExp"); probe("passiveGeneration"); probe("resetsNothing");
    probe("autoPrestige"); probe("autoUpgrade"); probe("layerShown"); probe("baseAmount");
    probe("getResetGain"); probe("getNextAt"); probe("canReset");
    if (typeof L.update === "function") {
        try { L.update(new Decimal(0.05)); }
        catch (e) { fail("S-UPDATETHROW", id + ".update(diff) threw with a fresh save: " + e.message); }
    }
    if (["normal", "static", "custom"].includes(L.type)) {
        if (typeof L.baseAmount !== "function") fail("S-PRESTIGE", id + " (type " + L.type + ") has no baseAmount()");
        if (L.requires === undefined) fail("S-PRESTIGE", id + " (type " + L.type + ") has no requires");
    }
    if (L.type === "static" && typeof L.canBuyMax !== "function")
        warn("S-STATICMAX", id + ": static layer with no canBuyMax() — banks exactly one floor per prestige");
    const n = (o) => Object.keys(o || {}).length;
    const comps = n(L.upgrades) + n(L.buyables) + n(L.milestones) + n(L.challenges) +
                  n(L.clickables) + n(L.achievements) + n(L.bars) + (L.grid ? 1 : 0);
    const isSide = L.leftTab || L.isSide === true || String(L.row) === "side";
    if (comps === 0 && !isSide) warn("S-EMPTY", id + ": layer defines no content components at all");
}

// --- pass B: maximal fixture ------------------------------------------------
// Pass A probed every hook against a FRESH save — which means the stubs above leave
// every gate FALSE and every effect body replaced by a constant. That is exactly why
// `new new Decimal(1).div(1.5)` hid behind `if (hasUpgrade("sw", 12))` on the Ouroboros
// round (2026-11-15, B4): the branch was dead at probe time, so only a simulator that
// actually BUYS the upgrade ever executed it. Pass B re-stubs the gates to TRUE, grants
// every upgrade / milestone / buyable / clickable, raises currencies, and calls the real
// effect() bodies, so gated crash-branches and effect bugs fail at load time instead of
// at simulation time.
{
    ["hasUpgrade", "hasMilestone", "hasAchievement"].forEach((fn) => { global[fn] = () => true; });
    global.hasChallenge = () => false;
    global.inChallenge = () => false;
    global.maxedChallenge = () => true;
    global.challengeEffect = () => new Decimal(1);
    global.challengeCompletions = () => new Decimal(0);
    const keyIds = (o) => (o && typeof o === "object" ? Object.keys(o) : []);
    for (const id of order) {
        const L = LAYERS[id];
        const p = global.player[id];
        if (!p) continue;
        p.upgrades = keyIds(L.upgrades);
        p.milestones = keyIds(L.milestones);
        p.achievements = keyIds(L.achievements);
        p.challenges = [];
        p.buyables = {};
        for (const bid of keyIds(L.buyables)) p.buyables[bid] = new Decimal(1);
        p.clickables = {};
        for (const cid of keyIds(L.clickables)) p.clickables[cid] = new Decimal(1);
        for (const f of ["points", "best", "total"]) if (p[f] && typeof p[f].eq === "function") p[f] = new Decimal(1e6);
    }
    global.player.points = new Decimal(1e6);

    // Stub fidelity (14 §2), component edition: the engine's setupLayer tags every
    // component with .id / .layer and defaults .unlocked (js/technical/layerSupport.js),
    // which is why effect bodies can read tmp[this.layer].buyables[this.id]. Without the
    // tags every one of those reads `tmp[undefined]` and reports a phantom throw.
    for (const id of order) {
        const L = LAYERS[id];
        for (const coll of ["upgrades", "milestones", "buyables", "clickables", "achievements", "challenges"]) {
            const C = L[coll];
            if (!C || typeof C !== "object") continue;
            for (const cid of Object.keys(C)) {
                const comp = C[cid];
                if (!comp || typeof comp !== "object") continue;
                if (comp.id === undefined) comp.id = cid;
                if (comp.layer === undefined) comp.layer = id;
                if (comp.unlocked === undefined) comp.unlocked = true;
            }
        }
    }

    // A ReferenceError / "X is not a function" names an identifier. If the game's own
    // ENGINE files declare it (the files this harness deliberately does not execute —
    // forked engines add accessors of their own: Celestial Incremental's
    // levelableEffect, getLevelableTier, …), the browser defines it and the throw is a
    // stub gap: report it, do not block on it. Declared only in a mod file — or nowhere
    // at all — it is a real defect and stays a FAIL.
    const ENGINE_DECL = /^js\/(technical|utils|Demo)\/|^js\/(game|components|utils)\.js$/;
    const declaredEngine = new Set();
    const collect = (dir) => {
        let ents = [];
        try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
        for (const ent of ents) {
            const p = path.join(dir, ent.name);
            if (ent.isDirectory()) { collect(p); continue; }
            if (!ent.name.endsWith(".js")) continue;
            const rel = path.relative(game, p).replace(/\\/g, "/");
            if (!ENGINE_DECL.test(rel)) continue;
            let src = "";
            try { src = fs.readFileSync(p, "utf8"); } catch (_) { continue; }
            for (const m of src.matchAll(/\b(?:function|class|var|let|const)\s+([A-Za-z_$][\w$]*)/g)) declaredEngine.add(m[1]);
            for (const m of src.matchAll(/\b(?:window|globalThis)\.([A-Za-z_$][\w$]*)\s*=/g)) declaredEngine.add(m[1]);
        }
    };
    collect(path.join(game, "js"));

    const report = (where, e) => {
        const msg = (e && e.message) || "";
        const named = /^([A-Za-z_$][\w$]*) is not (?:defined|a function|a constructor)$/.exec(msg);
        if (named && declaredEngine.has(named[1]))
            warn("S-MAXSTUB", where + "() needs " + named[1] + " from the game's own engine files, which this harness does not execute — verify that branch in Stage 6.5");
        else fail("S-MAXTHROW", where + "() threw with a maximal save: " + msg);
    };
    const check = (where, v) => {
        if (v === undefined) fail("S-MAXTHROW", where + "() returned undefined with a maximal save — a display/hook must return a value");
        else if (v !== null && typeof v.toString === "function" && /NaN/.test(v.toString())) fail("S-MAXNAN", where + "() returned NaN with a maximal save");
    };
    for (const id of order) {
        const L = LAYERS[id];
        for (const name of ["gainMult", "gainExp", "passiveGeneration", "getResetGain", "getNextAt", "canReset", "layerShown", "baseAmount"]) {
            if (typeof L[name] !== "function") continue;
            try { check(id + "." + name, L[name].call(L)); }
            catch (e) { report(id + "." + name, e); }
        }
        if (typeof L.update === "function") {
            try { L.update(new Decimal(0.05)); }
            catch (e) { report(id + ".update", e); }
        }
        // the real effect bodies — pass A's stubs never executed them
        for (const coll of ["upgrades", "milestones", "buyables", "clickables"]) {
            const C = L[coll];
            if (!C || typeof C !== "object") continue;
            for (const cid of Object.keys(C)) {
                const comp = C[cid];
                if (!comp || typeof comp !== "object") continue;
                if (typeof comp.effect === "function") {
                    const arg = coll === "buyables" || coll === "clickables" ? new Decimal(1) : undefined;
                    try {
                        check(id + "." + coll + "[" + cid + "].effect", comp.effect.call(comp, arg));
                    } catch (e) { report(id + "." + coll + "[" + cid + "].effect", e); }
                }
                if (typeof comp.effectDescription === "function") {
                    try { comp.effectDescription.call(comp); }
                    catch (e) { report(id + "." + coll + "[" + cid + "].effectDescription", e); }
                }
            }
        }
    }
}

// --- report ---------------------------------------------------------------
const fails = findings.filter((f) => f.level === "FAIL");
const warns = findings.filter((f) => f.level === "WARN");
if (asJson) {
    console.log(JSON.stringify({ game, layers: order, findings }, null, 2));
} else {
    console.log("smoke: " + loadable.length + " mod file(s), " + order.length + " layer(s) loaded");
    for (const f of findings) console.log("  [" + f.level + "] " + f.rule + " — " + f.msg);
    console.log("summary: " + fails.length + " FAIL, " + warns.length + " WARN");
    if (!fails.length) console.log("load-time smoke test clean.");
}
process.exit(fails.length ? 1 : 0);
