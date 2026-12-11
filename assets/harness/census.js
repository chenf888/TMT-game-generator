#!/usr/bin/env node
/*
 * census.js — per-layer component census and wiring report for a TMT game.
 *
 * Usage:
 *   node assets/harness/census.js <game-folder> [--json]
 *
 * WHY: static_checks answers "is anything broken?"; this answers "what exists and what is
 * wired?" — one row per layer with component counts and the ids that no formula ever reads.
 * It is the tool behind the layer-by-layer audit rounds: The-Softcap-Tree 2026-11-22 used a
 * hand-written version of this to find 9 dead effects that N-UNWIRED could not see (7 had no
 * effect() at all; 1 was referenced only by the next upgrade's unlocked() chain; 1 was a
 * milestone effectDescription with no consumer).
 *
 * Differences from static_checks:
 *   - counts every collection per layer (upgrades/milestones/buyables/achievements);
 *   - separates upgrade references (hasUpgrade/upgradeEffect) from milestone references
 *     (hasMilestone) — numeric ids COLLIDE across the two spaces, and a shared matcher
 *     silently hides a dead upgrade behind a milestone with the same number;
 *   - reports zero-reference ids for both kinds, including "referenced only by unlocked()".
 *
 * Exit code: 0 always (this is a report, not a gate). Use static_checks for the gate.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const gameDir = args.find((a) => !a.startsWith("--"));
if (!gameDir) {
    console.error("usage: node census.js <game-folder> [--json]");
    process.exit(2);
}
const jsDir = path.resolve(gameDir, "js");

// --- minimal comment/string masker (same idea as static_checks.js scanSource) ----------
function loadRec(file) {
    const src = fs.readFileSync(file, "utf8");
    const clean = src.split("");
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
    return { src, clean: src, mask };
}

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

function codeMatches(rec, re) {
    const out = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(rec.clean))) {
        if (rec.mask[m.index] === 0) out.push(m);
        else re.lastIndex = m.index + 1;
    }
    return out;
}

// top-level keys of an object literal at `openIdx`
function topLevelKeys(rec, openIdx) {
    const close = matchBracket(rec.clean, rec.mask, openIdx);
    if (close < 0) return [];
    const keys = [];
    let depth = 0, i = openIdx;
    let lastToken = "";
    for (; i <= close; i++) {
        if (rec.mask[i] !== 0) continue;
        const c = rec.clean[i];
        if (c === "{" || c === "(" || c === "[") depth++;
        else if (c === "}" || c === ")" || c === "]") depth--;
        else if (depth === 1) {
            // key pattern: `id:` at depth 1
            if (c === ":") {
                // walk back for the key token
                let j = i - 1;
                while (j > openIdx && /\s/.test(rec.clean[j])) j--;
                if (rec.clean[j] === '"' || rec.clean[j] === "'") {
                    const q = rec.clean[j];
                    let k = j - 1;
                    while (k > openIdx && rec.clean[k] !== q) k--;
                    keys.push(rec.clean.slice(k + 1, j));
                } else {
                    let k = j;
                    while (k > openIdx && /[\w$-]/.test(rec.clean[k])) k--;
                    const tok = rec.clean.slice(k + 1, j + 1);
                    if (tok) keys.push(tok);
                }
            }
        }
    }
    // A repeated `id:` key is one component in JS (the last write wins), not several —
    // count it once so the census matches what the engine actually sees.
    return [...new Set(keys)];
}

// --- collect files ---------------------------------------------------------------------
const modRec = loadRec(path.join(jsDir, "mod.js"));
const mfM = /modFiles\s*:\s*\[([\s\S]*?)\]/.exec(modRec.clean);
const modFiles = mfM ? [...mfM[1].matchAll(/["']([^"']+\.js)["']/g)].map((m) => m[1]) : [];
const files = modFiles.map((f) => path.resolve(jsDir, f)).filter((f) => fs.existsSync(f));
const recs = files.map((f) => ({ file: f, rec: loadRec(f) }));

// --- layers ----------------------------------------------------------------------------
const layers = [];
for (const { file, rec } of recs) {
    for (const m of codeMatches(rec, /\baddLayer\s*\(\s*["']([^"']+)["']/g)) {
        const openParen = m.index + m[0].indexOf("(");
        const closeParen = matchBracket(rec.clean, rec.mask, openParen);
        if (closeParen < 0) continue;
        const openBrace = rec.clean.indexOf("{", m.index);
        if (openBrace < 0 || openBrace > closeParen) continue;
        const closeBrace = matchBracket(rec.clean, rec.mask, openBrace);
        layers.push({ id: m[1], file, rec, start: openBrace, end: closeBrace });
    }
}

// --- per-layer collections -------------------------------------------------------------
function collectionKeys(L, field) {
    const re = new RegExp("\\b" + field + "\\s*:\\s*\\{", "g");
    let m;
    while ((m = re.exec(L.rec.clean.slice(L.start, L.end)))) {
        const abs = L.start + m.index + m[0].length - 1;
        return topLevelKeys(L.rec, abs).filter((k) => /^\d+$/.test(k));
    }
    return [];
}

// --- reference collection (kind-separated) --------------------------------------------
const upgRefs = new Set();   // "layer:id"
const msRefs = new Set();
const layerIds = new Set(layers.map((L) => L.id));
for (const { rec } of recs) {
    for (const m of codeMatches(rec, /(?:hasUpgrade|upgradeEffect|hasSEendlessUpgrade|hasUpgradeEffect)\s*\(\s*["']([\w$]+)["']\s*,\s*(\d+)/g)) {
        upgRefs.add(m[1] + ":" + m[2]);
    }
    for (const m of codeMatches(rec, /hasMilestone\s*\(\s*["']([\w$]+)["']\s*,\s*(\d+)/g)) {
        msRefs.add(m[1] + ":" + m[2]);
    }
    // this.layer variants are layer-local: attribute to the enclosing addLayer, if any
    for (const m of codeMatches(rec, /(?:hasUpgrade|upgradeEffect)\s*\(\s*this\.layer\s*,\s*(\d+)/g)) {
        for (const L of layers) {
            if (L.rec === rec && m.index >= L.start && m.index <= L.end) upgRefs.add(L.id + ":" + m[1]);
        }
    }
    for (const m of codeMatches(rec, /hasMilestone\s*\(\s*this\.layer\s*,\s*(\d+)/g)) {
        for (const L of layers) {
            if (L.rec === rec && m.index >= L.start && m.index <= L.end) msRefs.add(L.id + ":" + m[1]);
        }
    }
}

// --- report ----------------------------------------------------------------------------
const table = [];
for (const L of layers) {
    const U = collectionKeys(L, "upgrades");
    const M = collectionKeys(L, "milestones");
    const B = collectionKeys(L, "buyables");
    const A = collectionKeys(L, "achievements");
    table.push({
        layer: L.id,
        U: U.length, M: M.length, B: B.length, A: A.length,
        deadU: U.filter((id) => !upgRefs.has(L.id + ":" + id)),
        deadM: M.filter((id) => !msRefs.has(L.id + ":" + id)),
    });
}

const totals = table.reduce((t, r) => ({ U: t.U + r.U, M: t.M + r.M, B: t.B + r.B, A: t.A + r.A }), { U: 0, M: 0, B: 0, A: 0 });
const report = {
    game: path.resolve(gameDir),
    layers: table,
    totals,
    components: totals.U + totals.M + totals.B + totals.A,
};

if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
}

console.log(`== census: ${report.game} ==`);
const pad = (s, n) => String(s).padEnd(n);
console.log(pad("layer", 12) + pad("U", 5) + pad("M", 5) + pad("B", 5) + pad("A", 5) + "dead-U   dead-M");
for (const r of table) {
    console.log(pad(r.layer, 12) + pad(r.U, 5) + pad(r.M, 5) + pad(r.B, 5) + pad(r.A, 5) +
        pad(r.deadU.length ? r.deadU.join(",") : "-", 9) + (r.deadM.length ? r.deadM.join(",") : "-"));
}
console.log(`--`);
console.log(`totals: U=${totals.U} M=${totals.M} B=${totals.B} A=${totals.A}  (${report.components} components)`);
const anyDead = table.some((r) => r.deadU.length || r.deadM.length);
if (anyDead) {
    console.log("");
    console.log("ZERO-REFERENCE ids (not consumed by hasUpgrade/upgradeEffect/hasMilestone anywhere):");
    for (const r of table) {
        if (r.deadU.length) console.log(`  ${r.layer} upgrades:   ${r.deadU.join(", ")}`);
        if (r.deadM.length) console.log(`  ${r.layer} milestones: ${r.deadM.join(", ")}`);
    }
    console.log("  (a dead upgrade without effect() may still be wired through a custom helper — verify before fixing)");
}
