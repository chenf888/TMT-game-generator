// fixture-maxgate — a SMOKE fixture (assets/harness/smoke.js), not a static one.
//
// Both defects below are invisible to the fresh-save pass and were real in a generated
// game (The-Ouroboros-Tree, 2026-11-15, B4): the crash sits behind a hasUpgrade() gate
// that a fresh save never opens, and the NaN sits in an effect() body that the fresh-save
// stubs replace with a constant. Only the maximal-save pass (S-MAXTHROW / S-MAXNAN)
// can see them.
let modInfo = {
    name: "Fixture MaxGate",
    id: "fixture-maxgate-test-dddddd",
    author: "TMT GG",
    pointsName: "points",
    modFiles: ["layers.js"],
    initialStartPoints: new Decimal(10),
    offlineLimit: 1,
}

let VERSION = { num: "0.1", name: "First Steps" }
let changelog = `<h1>Changelog:</h1>`
let winText = `Congratulations!`

var doNotCallTheseFunctionsEveryTick = []

function getStartPoints() { return new Decimal(modInfo.initialStartPoints) }
function canGenPoints() { return true }

function getPointGen() {
    if (!canGenPoints()) return new Decimal(0)
    return new Decimal(1)
}

function addedPlayerData() { return {} }
var displayThings = []
function isEndgame() { return player.points.gte(new Decimal("1e20")) }
