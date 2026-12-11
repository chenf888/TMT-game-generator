// fixture-reach — the three Phase-⑬ defect classes, each one green on every earlier gate:
//   N-COMPREACH  a buyable the custom layout never renders (ri-Pebbles, Ouroboros 2026-11-15)
//   N-LGARITY    a one-argument lg() call, which renders "undefined" in both languages
//   N-LGDRIFT    zh/en branches stating different numbers for the same mechanic
// It is its own fixture so the reachability/lg rules get a positive control without
// disturbing fixture-bad's exact expected-rule lists.
let modInfo = {
    name: "Fixture Reach",
    id: "fixture-reach-test-cccccc",
    author: "TMT GG",
    pointsName: "points",
    modFiles: ["layers.js", "tree.js"],
    discordName: "",
    discordLink: "",
    initialStartPoints: new Decimal(10),
    offlineLimit: 1,
}

let VERSION = { num: "0.1", name: "First Steps" }

let changelog = `<h1>Changelog:</h1><br><h3>v0.1</h3><br>- Initial release.`

let winText = `Congratulations! You have beaten the fixture game!`

var doNotCallTheseFunctionsEveryTick = []

// The T2 bilingual helper this fixture opts into (two parameters).
function lg(cn, en) { return window.chinesemode ? cn : en }

function getStartPoints() { return new Decimal(modInfo.initialStartPoints) }

function canGenPoints() { return true }

function getPointGen() {
    if (!canGenPoints()) return new Decimal(0)
    let gain = new Decimal(1)
    if (hasUpgrade("r", 11)) gain = gain.times(2)
    return gain
}

function addedPlayerData() { return {} }

var displayThings = []

function isEndgame() { return player.points.gte(new Decimal("1e20")) }
