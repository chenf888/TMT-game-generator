// fixture-bad defects — phase-⑨ structural rules (2026-10-17).
//
// These defects live in their own file because each one needs a whole layer (or a
// whole file set) to exist, and because injecting them into layers.js would move the
// component counts that fixture-bad's D-MICROTABS / D-EFFECTMONO / D-COSTSPAN
// regressions are calibrated against.
//
// Injected defects:
//   [N-FACTORY]       addLayer("q", shimLayerDef()) — the body is passed by reference,
//                     so row/startData/components are invisible to every structural rule
//   [N-COMPID]        layer "k" declares upgrades id 12 twice (object keys are
//                     last-wins, so the first definition is unreachable)
//   [N-SELFTOTAL]     layer "k" buyable 11: effect ×2 per purchase against cost ×2 per
//                     purchase — feedback exponent ln(2)/ln(2) = 1, it funds itself
//   [N-COMPSTYLETHIS] layer "k" reads this.id inside componentStyles, which is
//                     evaluated once per LAYER, not per component
//   [N-EFFECTHONEST]  layer "k" upgrade 13 displays ×1.5 while its effect() applies ×2
//   [N-ALLOWSMALL]    layer "k" upgrade 11 costs 1e-30 with modInfo.allowSmall unset,
//                     so format() would print that price as "0.00"
//   [N-AUTOFLAG]      layer "k" milestone 0 promises autoPrestige that no code grants
//                     (layers.js layer "c" carries the autoUpgrade form of the same defect)
//   [N-MAINSTR]       a non-English language mode is declared, but five layers still
//                     render the stock "main-display", whose chrome is hard-coded English

window.chinesemode = true;               // [N-MAINSTR]

// [N-FACTORY] — a runtime factory blinds every rule: the checker resolves a layer by
// locating the `{` after the call, and there is none in this call.
function shimLayerDef() {
    return {
        name: "shim",
        symbol: "Q",
        position: 0,
        row: 4,
        startData() { return { unlocked: true, points: new Decimal(0) } },
        color: "#4BDCFF",
        resource: "shim",
        baseResource: "wisdom shards",
        baseAmount() { return player.w.points },
        requires: new Decimal(1e7),
        type: "normal",
        exponent: 0.5,
        gainMult() { return new Decimal(1) },
        gainExp() { return new Decimal(1) },
        layerShown() { return true },
    }
}
addLayer("q", shimLayerDef())

// [D-CUSTOMNEXTAT] custom layer defining NEITHER getNextAt nor getResetGain — the engine's
// custom branches call both unguarded every frame (game.js:32 and game.js:67), so a real
// browser throws "layers[layer].getNextAt is not a function" at boot, while static checks
// and the Node smoke harness never call either path.
addLayer("cu", {
    name: "bespoke",
    symbol: "U",
    position: 2,
    startData() { return { unlocked: false, points: new Decimal(0) } },
    color: "#B341E0",
    resource: "bespoke marks",
    row: 4,
    type: "custom",
    layerShown() { return true },
})

addLayer("k", {
    name: "contract",
    symbol: "K",
    position: 1,
    startData() { return { unlocked: true, points: new Decimal(0), best: new Decimal(0) } },
    color: "#4BFFDC",
    resource: "contract points",
    row: 4,
    baseResource: "wisdom shards",
    baseAmount() { return player.w.points },
    requires: new Decimal(4e6),
    type: "normal",
    exponent: 0.5,
    gainMult() {
        let ret = new Decimal(1)
        if (hasUpgrade("k", 11)) ret = ret.times(upgradeEffect("k", 11))
        if (hasUpgrade("k", 12)) ret = ret.times(upgradeEffect("k", 12))
        if (hasUpgrade("k", 13)) ret = ret.times(upgradeEffect("k", 13))
        if (hasUpgrade("k", 14)) ret = ret.times(upgradeEffect("k", 14))
        if (getBuyableAmount("k", 11).gt(0)) ret = ret.times(buyableEffect("k", 11))
        return ret
    },
    gainExp() { return new Decimal(1) },
    layerShown() { return true },
    componentStyles: {                   // [N-COMPSTYLETHIS] `this` is a LAYER here, not a component
        upgrade() { return { "border-color": this.id === 11 ? "#4BDCFF" : "#333333" } },
    },
    buyables: {
        11: {
            title: "Amplifier",
            display() { return "Next: " + format(this.cost()) },
            cost(amount) { return new Decimal(2).pow(amount) },        // [N-SELFTOTAL] ×2 per purchase
            effect(amount) { return new Decimal(2).pow(amount) },      // [N-SELFTOTAL] ×2 per purchase
            effectDisplay() { return "×" + format(this.effect()) },
        },
    },
    milestones: {
        0: {
            requirementDescription: "10 contract points",
            effectDescription: "Automates contract-point upgrades (autoPrestige).",   // [N-AUTOFLAG]
            done() { return player[this.layer].best.gte(10) },
        },
    },
    upgrades: {
        11: { title: "Tiny price", description: "A nearly free opener.", cost: new Decimal("1e-30") },   // [N-ALLOWSMALL]
        12: { title: "Honest", description: "Doubles contract gain.", cost: new Decimal(1e3), effect() { return new Decimal(2) }, effectDisplay() { return format(this.effect()) + "x" } },
        12: { title: "Dishonest", description: "Triples contract gain.", cost: new Decimal(1e4), effect() { return new Decimal(3) }, effectDisplay() { return format(this.effect()) + "x" } },   // [N-COMPID] id 12 again
        13: { title: "Wrong readout", description: "Boosts contract gain.", cost: new Decimal(1e5), effect() { return new Decimal(2) }, effectDisplay() { return "×1.5" } },   // [N-EFFECTHONEST]
        14: { title: "Exit ticket", description: "Unlock a new layer.", cost: new Decimal(1e9), effect() { return new Decimal(4) }, effectDisplay() { return format(this.effect()) + "x" } },
    },
})

// ---- phase-⑫ (2026-12-12) rule fixtures -----------------------------------
// [N-REGDEAD] a grant registry whose whitelist forgets g4 — g4 is counted as owned by
// registry loops while nothing applies its effect (The-Softcap-Tree CAP_RAISES incident).
var ZZ_GRANTS = {
    g1: { test() { return hasUpgrade("zz", 11) }, mult: 2 },
    g2: { test() { return hasUpgrade("zz", 13) }, mult: 2 },
    g3: { test() { return hasUpgrade("zz", 14) }, mult: 2 },
    g4: { test() { return hasMilestone("zz", 0) }, mult: 2 },
}
var ZZ_WHITELIST = ["g1", "g2", "g3"]

addLayer("zz", {
    name: "zeta",
    symbol: "ZZ",
    position: 5,
    row: 4,
    startData() { return { unlocked: true, points: new Decimal(0), stress: new Decimal(0) } },
    color: "#FF9800",
    resource: "zeta points",
    baseResource: "prestige points",
    baseAmount() { return player.a.points },
    requires: new Decimal(1e6),
    type: "normal",
    exponent: 0.5,
    update(diff) {
        // [N-MINCLAMP] a hard ceiling on an accumulator
        player.zz.stress = player.zz.stress.add(diff).min(1e6)
    },
    gainMult() { return new Decimal(1) },
    gainExp() { return new Decimal(1) },
    layerShown() { return true },
    tabFormat: [
        "main-display",
        "prestige-button",
        ["microtabs", "stuff"],
    ],
    microtabs: {
        stuff: {
            "Upgrades": { content: [["upgrades", [11, 12]]] },   // [N-TABSLOTROWS] ids where rows belong
            "Milestones": { content: ["milestones"] },
        },
    },
    upgrades: {
        11: { title: "Opener", description: "Boosts zeta gain.", cost: new Decimal(1) },
        12: { title: "Second", description: "Boosts zeta gain again.", cost: new Decimal(10) },
        13: { title: "Third", description: "Boosts zeta gain.", cost: new Decimal(100) },
        14: { title: "Fourth", description: "Boosts zeta gain.", cost: new Decimal(1e3) },
        15: { title: "Liar", description: "Doubles zeta gain.", cost: new Decimal(1e4) },   // [N-PROMISEDEAD] promises x2, nothing reads it
    },
    milestones: {
        0: {
            requirementDescription: "10 zeta points",              // [N-MSDONE] done fires at 50
            effectDescription: "Unlocks the registry entry.",      // no multiplier promise
            done() { return player[this.layer].best.gte(50) },
        },
    },
    achievements: {
        0: { name: "Zero", done() { return player.zz.points.gte(1) } },   // [N-GRIDIDDOMAIN] id 0 is unreachable
    },
})
