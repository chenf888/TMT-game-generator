// fixture-reach layers — one layer, three injected Phase-⑬ defects.
addLayer("r", {
    name: "reach",
    symbol: "R",
    position: 0,
    startData() { return { unlocked: true, points: new Decimal(0), best: new Decimal(0) } },
    color: "#4BDCA0",
    resource: "reach points",
    row: 0,
    baseResource: "points",
    baseAmount() { return player.points },
    requires: new Decimal(10),
    type: "normal",
    exponent: 0.5,

    // The custom layout: microtabs with Upgrades only. The buyables below are therefore
    // unreachable — exactly the ri-Pebbles bug. [N-COMPREACH]
    tabFormat: [
        "main-display",
        "prestige-button",
        ["microtabs", "stuff"],
    ],
    microtabs: {
        stuff: {
            "Upgrades": { content: [["blank", "12px"], "upgrades"] },
            "Notes": { content: [
                ["blank", "12px"],
                // one argument: the English branch is undefined [N-LGARITY]
                ["display-text", function() { return lg("只有中文") }],
                // both branches present, numbers disagree [N-LGDRIFT]
                ["display-text", function() { return lg("每层价格 ÷1.5", "each floor costs ÷2.5") }],
            ] },
        },
    },

    upgrades: {
        11: { title: "Real", description: "A properly wired upgrade.", cost: new Decimal(1), effect() { return new Decimal(2) }, effectDisplay() { return format(this.effect()) + "x" } },
    },
    // defined, effect wired into gainMult — and still unreachable, because no tab renders it
    buyables: {
        11: {
            title() { return "Unreachable Pebble" },
            display() { return "Cost: " + format(tmp[this.layer].buyables[this.id].cost) },
            cost(x) { return new Decimal(10).times(Decimal.pow(2, x)) },
            effect(x) { return Decimal.pow(1.5, x) },
            canAfford() { return player[this.layer].points.gte(tmp[this.layer].buyables[this.id].cost) },
            buy() { setBuyableAmount(this.layer, this.id, getBuyableAmount(this.layer, this.id).add(1)) },
        },
    },
    gainMult() {
        let ret = new Decimal(1)
        if (hasUpgrade("r", 11)) ret = ret.times(2)
        ret = ret.times(buyableEffect("r", 11))
        return ret
    },
})
