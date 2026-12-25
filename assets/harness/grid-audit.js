/* grid-audit.js — the "does anything actually render?" gate for grid content.
 *
 * WHY: static_checks can prove a content slot is well-formed but not that the DOM shows
 * boxes. The-Softcap-Tree 2026-11-22 shipped nine layers of blank upgrade/buyable lists
 * (tabFormat slots carried component IDS where the renderer expects ROW numbers, so it
 * looked up id 111 and rendered nothing) while static_checks reported 101 PASS, the smoke
 * harness was clean and the simulator ran the full 9 h. Counting rendered boxes is the only
 * gate that sees this class.
 *
 * HOW (manual): open the game (prefer a late save: `simulate.js --save-at <layer>`), paste
 * this file into the console. It walks EVERY layer and EVERY microtab, waits a frame per
 * switch, and returns { findings, rows, counts }. PASS = findings.length === 0.
 * Repeat once with the other language if the game has one.
 *
 * HOW (automated): evaluate the file text in the page and await the result:
 *   await tab.playwright.evaluate("(" + src + ")()")
 * The file is an async IIFE, so the browser tooling must await it.
 *
 * What it checks, per (layer, microtab):
 *   - the page contains an "upgrades"/"buyables"/"clickables"/"achievements" slot AND
 *   - the layer defines that collection AND at least one entry of it has no unlocked()
 *     gate (i.e. something SHOULD be visible by default)
 *   - yet zero boxes of that type are in the DOM  -> finding "empty-grid".
 * A fully gated collection may legitimately render zero boxes; that is why the
 * "has an ungated entry" condition exists.
 */
(async function gridAudit() {
    const findings = [];
    const rows = [];
    if (typeof layers === "undefined" || typeof player === "undefined" || typeof showTab !== "function") {
        return { findings: [{ kind: "not-a-game", detail: "layers/player/showTab missing — run inside a loaded game page" }], rows: [], counts: { total: 0 } };
    }
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // Vue re-renders asynchronously: a single fixed sleep reports empty grids on slow
    // machines. Poll the rendered box counts until they stop changing (or ~1 s cap).
    const settle = async (L) => {
        const counts = () => SLOTS.map((s) => s.count(L));
        let prev = counts(), stable = 0;
        for (let waited = 0; waited < 1000 && stable < 3; waited += 50) {
            await sleep(50);
            const next = counts();
            if (next.every((n, i) => n === prev[i])) stable++;
            else stable = 0;
            prev = next;
        }
    };

    const SLOTS = [
        { slot: "upgrades",    label: "upgrade",    count: (L) => document.querySelectorAll('[id^="upgrade-' + L + '-"]').length },
        { slot: "buyables",    label: "buyable",    count: (L) => document.querySelectorAll('[id^="buyable-' + L + '-"]').length },
        { slot: "clickables",  label: "clickable",  count: (L) => document.querySelectorAll('[id^="clickable-' + L + '-"]').length },
        { slot: "achievements", label: "achievement", count: (L) => document.querySelectorAll(".achievement." + L).length },
    ];

    // does this layer's rendered page (tabFormat or the active microtab's content) mention
    // the slot at all? JSON.stringify drops functions but keeps the slot-name strings.
    function pageHasSlot(L, fam, tab, slot) {
        let content;
        const mt = fam && layers[L].microtabs && layers[L].microtabs[fam];
        if (tab && mt && mt[tab] && mt[tab].content) content = mt[tab].content;
        else if (tab && layers[L].tabFormat && !Array.isArray(layers[L].tabFormat) && layers[L].tabFormat[tab]) content = layers[L].tabFormat[tab].content;
        else if (Array.isArray(layers[L].tabFormat)) content = layers[L].tabFormat;
        else return false;
        try { return JSON.stringify(content).indexOf('"' + slot + '"') >= 0; } catch (e) { return false; }
    }

    // does the collection contain at least one entry without an unlocked() gate?
    function hasUngated(L, slot) {
        const coll = layers[L][slot];
        if (!coll) return false;
        for (const k of Object.keys(coll)) {
            if (isNaN(Number(k))) continue; // rows/cols and friends
            if (typeof coll[k].unlocked !== "function") return true;
        }
        return false;
    }

    const layerIds = Object.keys(layers).filter((id) =>
        layers[id] && (layers[id].upgrades || layers[id].buyables || layers[id].clickables || layers[id].achievements));
    for (const L of layerIds) {
        // a locked layer renders no page at all — zero boxes there is not a defect
        if (player[L] && player[L].unlocked === false) continue;
        if (layers[L].leftTab) showNavTab(L); else showTab(L);
        await settle(L);
        const views = [];
        if (layers[L].microtabs) {
            for (const fam of Object.keys(layers[L].microtabs)) {
                for (const sub of Object.keys(layers[L].microtabs[fam])) views.push({ fam, sub, label: fam + ":" + sub });
            }
        } else if (layers[L].tabFormat && !Array.isArray(layers[L].tabFormat)) {
            for (const key of Object.keys(layers[L].tabFormat)) views.push({ fam: null, sub: key, label: key });
        } else views.push({ fam: null, sub: null, label: "main" });
        for (const v of views) {
            if (v.sub) {
                player.subtabs[L] = player.subtabs[L] || {};
                player.subtabs[L][v.fam || "mainTabs"] = v.sub;
            }
            updateTabFormats();
            await settle(L);
            const row = { layer: L, tab: v.label };
            for (const s of SLOTS) row[s.slot] = s.count(L);
            rows.push(row);
            for (const s of SLOTS) {
                if (!layers[L][s.slot]) continue;
                if (!pageHasSlot(L, v.fam, v.sub, s.slot)) continue;
                if (!hasUngated(L, s.slot)) continue; // fully gated — zero boxes is legal
                if (row[s.slot] === 0) {
                    findings.push({
                        kind: "empty-grid",
                        detail: `${L} / ${v.label}: the ${s.slot} slot is on the page, the layer defines it, and at least one entry has no unlocked() gate — yet zero ${s.label} boxes rendered. The slot is malformed (ids where row numbers belong?) or every id is unreachable.`,
                    });
                }
            }
        }
    }
    return { findings, rows, counts: { total: findings.length } };
})()
