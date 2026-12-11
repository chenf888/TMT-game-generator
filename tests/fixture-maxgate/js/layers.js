// fixture-maxgate layers — both defects are pass-A-invisible by construction.
addLayer("m", {
    name: "maxgate",
    symbol: "M",
    position: 0,
    startData() { return { unlocked: true, points: new Decimal(0), best: new Decimal(0) } },
    color: "#DC8C4B",
    resource: "maxgate points",
    row: 0,
    baseResource: "points",
    baseAmount() { return player.points },
    requires: new Decimal(10),
    type: "normal",
    exponent: 0.5,
    tabFormat: ["main-display", "prestige-button", "upgrades"],

    upgrades: {
        11: {
            title: "Gated Crash",
            description: "Opens a branch a fresh save never reaches.",
            cost: new Decimal(1),
            effect() { return new Decimal(2) },
        },
        12: {
            title: "Silent Native Op",
            description: "A Decimal that meets a native operator, then a Decimal method.",
            cost: new Decimal(1),
            // The exact shape that shipped in The-Hundred-Days-Tree: `m = m * 1.03`
            // leaves a plain number, and the next .times() throws. Pass A never executes
            // this body (its stub returns a constant); the static twin is N-DECNATIVE.
            effect() { var v = new Decimal(1); v = v * 1.03; return v.times(2) },
        },
        13: {
            title: "Silent NaN",
            description: "An effect body that only runs once owned.",
            cost: new Decimal(1),
            // 0 / 0 — NaN. Pass A never executes this body either.
            effect() { return new Decimal(0).div(0) },
        },
    },

    // Pass A runs gainMult() with hasUpgrade() stubbed to false, so the broken line is
    // never reached. Pass B opens the gate and the throw surfaces as S-MAXTHROW.
    gainMult() {
        let ret = new Decimal(1)
        if (hasUpgrade("m", 11)) ret = ret.div(new new Decimal(1).div(1.5))
        if (hasUpgrade("m", 12)) ret = ret.times(upgradeEffect("m", 12))
        return ret
    },
})
