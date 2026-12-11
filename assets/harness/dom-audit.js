/* dom-audit.js — the display-layer gate for a TMT game.
 *
 * WHY: every defect below shipped past static_checks (0 FAIL), the load-time smoke harness and
 * the pacing simulator, because none of them can see rendered text (The Riemann Theorems Tree
 * 2026-12-12: 1e16 printed as "1e20", a buyable at ×1.1 read "×1", a blank Hotkeys list, a
 * half-English Chinese UI, 15 frozen popups covering the win text). This auditor reads what the
 * player actually sees and reports the four classes that recur.
 *
 * HOW (manual, 2 minutes):
 *   1. node assets/harness/simulate.js <game-folder> --save-at <lateLayer> --dt 1
 *      → writes <game>/tools/save-at-<lateLayer>.js
 *   2. node tools/serve.js  (no-store) and open the game in a browser
 *   3. Paste that file's one line into the console; the page reloads into the late state.
 *      Wait one frame (tmp recomputes per frame).
 *   4. Paste THIS file into the console and read the returned report.
 *      PASS = findings.length === 0. Repeat once with the other language if the game has one.
 *
 * HOW (automated, inside the agent's browser tooling):
 *   const src = fs.readFileSync("assets/harness/dom-audit.js", "utf8");
 *   await tab.playwright.evaluate(new Function("return (" + src + ")")());
 *   // or simply evaluate the file's text, since it is an IIFE returning the report.
 *
 * Returns { findings: [{ kind, detail }], counts: { total } }.
 */
(function domAudit() {
    const findings = [];
    const add = (kind, detail) => findings.push({ kind, detail });

    const bodyText = document.body ? (document.body.innerText || "") : "";

    // 1. Scientific notation in player-visible text. The standing display rule is full digits
    //    with thousands separators ("1,000,000,000"); the engine's stock format() prints
    //    "1.00e9" from 1e9 up, so any e-notation here is a display patch that did not cover a
    //    range (break_eternity's layer 1 starts at 9e15 — see engine-known-defects.md #1).
    const sci = bodyText.match(/\b\d+(?:\.\d+)?e[+-]?\d+\b/g);
    if (sci) add("scientific-notation", [...new Set(sci)].slice(0, 8).join(", "));

    // 2. Bad tokens: an undefined/NaN/Infinity amount, or an object that never got formatted.
    for (const token of ["undefined", "NaN", "Infinity", "[object Object]"]) {
        const re = new RegExp("(^|[^\\w])" + token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^\\w]|$)");
        if (re.test(bodyText)) add("bad-token", token);
    }

    // 3. Function source rendered as text: the info tab prints hotkeys[key].description from
    //    the RAW definition, so a description written as a plain method shows its own source.
    //    Require a brace so lore text like "the function f(z) is holomorphic" never matches.
    const fnSource = bodyText.match(/(?:function\s*[\w$]*\s*\([^)]*\)\s*\{|\)\s*=>\s*\{|\b[\w$]+\s*\(\s*\)\s*\{\s*return\b)/);
    if (fnSource) add("function-source", fnSource[0].slice(0, 60));

    // 4. Text rendered outside its card. Full-digit numbers and formula tokens are longer than
    //    the stock 120px upgrade box; overflow-wrap only helps if the theme sets it.
    let overflow = 0;
    const cards = document.querySelectorAll(".upg, .buyable, .milestone, .reset, .tabButton");
    cards.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = Array.from(range.getClientRects()).filter((x) => x.width > 0 && x.height > 0);
        for (const x of rects) {
            if (x.right > r.right + 1.5 || x.left < r.left - 1.5 || x.bottom > r.bottom + 1.5 || x.top < r.top - 1.5) {
                overflow++;
                break;
            }
        }
    });
    if (overflow) add("text-overflow", overflow + " of " + cards.length + " component(s) render text outside their box");

    // 5. Empty content grid on the CURRENT page. The class behind it (The-Softcap-Tree
    //    2026-11-22: tabFormat slots carrying ids where the renderer expects row numbers)
    //    renders every upgrades/buyables list blank while the page loads and all other gates
    //    stay green. Synchronous, current-tab only — the full sweep lives in grid-audit.js.
    if (typeof layers !== "undefined" && typeof player !== "undefined" && player.tab && layers[player.tab]) {
        const L = player.tab;
        const defs = layers[L];
        const SLOTS = [
            { slot: "upgrades", label: "upgrade", count: document.querySelectorAll('[id^="upgrade-' + L + '-"]').length },
            { slot: "buyables", label: "buyable", count: document.querySelectorAll('[id^="buyable-' + L + '-"]').length },
            { slot: "clickables", label: "clickable", count: document.querySelectorAll('[id^="clickable-' + L + '-"]').length },
            { slot: "achievements", label: "achievement", count: document.querySelectorAll(".achievement." + L).length },
        ];
        let content = null;
        const mt = defs.microtabs && defs.microtabs.stuff;
        const activeTab = player.subtabs && player.subtabs[L] && player.subtabs[L].stuff;
        if (activeTab && mt && mt[activeTab] && mt[activeTab].content) content = mt[activeTab].content;
        else if (Array.isArray(defs.tabFormat)) content = defs.tabFormat;
        let flat = "";
        try { flat = content ? JSON.stringify(content) : ""; } catch (_) {}
        for (const s of SLOTS) {
            if (!defs[s.slot]) continue;
            if (flat.indexOf('"' + s.slot + '"') < 0) continue; // slot not on this page
            let ungated = false;
            for (const k of Object.keys(defs[s.slot])) {
                if (isNaN(Number(k))) continue;
                if (typeof defs[s.slot][k].unlocked !== "function") { ungated = true; break; }
            }
            if (!ungated) continue; // every entry gated — zero boxes is legal
            if (s.count === 0) add("empty-grid", `${L}: the ${s.slot} slot is on the visible page, the layer defines it, an ungated entry exists — yet zero ${s.label} boxes rendered (malformed slot / unreachable ids; see grid-audit.js)`);
        }
    }

    const report = { findings, counts: { total: findings.length, cards: cards.length } };
    try { console.log("dom-audit:", report); } catch (_) {}
    return report;
})();
