#!/usr/bin/env node
/*
 * run_tests.js - smoke tests for the tmt-game-generator (1.4.0) toolchain.
 *
 *   1. fixture-good : core static_checks.js reports 0 FAIL and 0 WARN; smoke.js passes.
 *   2. fixture-bad  : --full reports every injected legacy defect with zero unexpected
 *                     rules; core mode reports technical FAILs and NO design-quota noise.
 *   2b. dynamic layers: layers built by a runtime factory/loop pass smoke.js and core checks.
 *   3. scaffold     : scaffold.js produces a game that passes static_checks (0 FAIL),
 *                     smoke.js, README conventions, and has tools/ copied in. Plus, when
 *                     Node >= 22 and Chrome/Edge exist, a real headless browser pass.
 *   3b. template boot: loader wiring, grid row/col iteration, and commaFormat >=9e15 guard.
 *   4. fixture-ghost: unread engine fields flagged, valid fields not.
 *   5. reachability & maxgate: fixture-reach and fixture-maxgate positive controls.
 *   6. docs         : SKILL.md frontmatter version valid, no references to deleted v1 files,
 *                     and every local markdown link in SKILL.md resolves.
 */
"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CHECKS = path.join(ROOT, "scripts", "static_checks.js");
const SCAFFOLD = path.join(ROOT, "scripts", "scaffold.js");
const SMOKE = path.join(ROOT, "assets", "harness", "smoke.js");
const VERIFY = path.join(ROOT, "assets", "harness", "verify_browser.js");

let failures = 0;
function ok(cond, label, detail) {
    if (cond) console.log(`  ok  - ${label}`);
    else { failures++; console.error(`  FAIL- ${label}${detail ? "\n        " + String(detail).slice(0, 900) : ""}`); }
}

function runChecks(gameDir, extra) {
    const r = spawnSync(process.execPath, [CHECKS, gameDir, "--json"].concat(extra || []), { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    let parsed = null;
    try { parsed = JSON.parse(r.stdout); } catch (_) {}
    return { status: r.status, parsed, stderr: r.stderr };
}

// ---------------------------------------------------------------------------
console.log("== test 1: fixture-good must pass clean (core + smoke) ==");
{
    const dir = path.join(ROOT, "tests", "fixture-good");
    const { status, parsed, stderr } = runChecks(dir);
    if (!parsed) ok(false, "static_checks produced JSON", stderr || "(no stdout)");
    else {
        ok(status === 0, "core exit code 0", `status=${status}`);
        ok(parsed.findings.filter((f) => f.level !== "PASS").length === 0, "core 0 FAIL and 0 WARN (PASS lines suppressed in core)", JSON.stringify(parsed.findings, null, 2));
    }
    const h = spawnSync(process.execPath, [SMOKE, dir], { encoding: "utf8" });
    ok(h.status === 0, "smoke.js passes fixture-good", (h.stdout || "") + (h.stderr || ""));
}

// ---------------------------------------------------------------------------
console.log("== test 2: fixture-bad (full catches legacy, core stays surgical) ==");
{
    const dir = path.join(ROOT, "tests", "fixture-bad");
    const full = runChecks(dir, ["--full"]);
    if (!full.parsed) ok(false, "--full static_checks produced JSON", full.stderr || "");
    else {
        const failRules = new Set(full.parsed.findings.filter((f) => f.level === "FAIL").map((f) => f.rule));
        const warnRules = new Set(full.parsed.findings.filter((f) => f.level === "WARN").map((f) => f.rule));
        const expectedFails = [
            "M-ID", "C-RAWNUM", "D-STARTDATA", "D-PRESTIGE", "D-ROWMISSING", "D-REQLADDER",
            "D-BRANCH", "D-DUPKEY", "C-MOD", "C-EXPANTA", "M-UNREG", "D-MICROTABS",
            "C-CONTENT1ELEM", "N-UNWIRED", "N-ARROWTHIS", "N-MSDESTROY", "N-AUTOWIPE",
            "N-STATICMAX", "N-COMPID", "N-COMPSTYLETHIS", "N-SELFTOTAL", "N-AUTOFLAG",
            "C-CONTENTSTR", "D-CUSTOMNEXTAT", "D-DIFFNUM", "N-TABSLOTROWS",
        ];
        const expectedWarns = [
            "M-END-PLACEHOLDER", "D-REQRATIO", "D-AUTOCOLLIDE", "D-PUSHGUARD", "D-EFFECTMONO",
            "D-MECHQUOTA", "M-CHARSET", "N-PGBOOL", "D-LOCALWIRE", "D-EFFECTSHAPE", "D-COSTSPAN",
            "N-CONTRAST", "N-UNLOCKPAYGATE", "N-HOTKEYDESC", "M-VERCMP", "N-POINTSWRITE",
            "N-ALLOWSMALL", "N-EFFECTHONEST", "N-MAINSTR", "N-LANGTOGGLE", "D-ROW-UNSET",
            "D-UPDATELOCK", "N-BUYABLEDEAD", "N-TEXTSCI", "N-LANGCHROME", "N-PROMISEDEAD",
            "N-MSDONE", "N-GRIDIDDOMAIN", "N-REGDEAD", "N-MINCLAMP", "N-COMPREACH", "N-FACTORY",
            "N-AUTOWIPE",
        ];
        ok(full.status === 1, "--full exit code 1", `status=${full.status}`);
        for (const r of expectedFails) ok(failRules.has(r), `full FAIL ${r} reported`);
        for (const r of expectedWarns) ok(warnRules.has(r), `full WARN ${r} reported`);
        ok(!failRules.has("N-FACTORY"), "N-FACTORY is not a FAIL (factory-built layers are allowed)");
        ok(!warnRules.has("D-QLEDGER"), "D-QLEDGER ledger audit is gone");
        const unexpectedFails = [...failRules].filter((r) => !expectedFails.includes(r));
        const unexpectedWarns = [...warnRules].filter((r) => !expectedWarns.includes(r));
        ok(unexpectedFails.length === 0, "no unexpected --full FAIL rules", unexpectedFails.join(", "));
        ok(unexpectedWarns.length === 0, "no unexpected --full WARN rules", unexpectedWarns.join(", "));
    }

    const core = runChecks(dir);
    if (!core.parsed) ok(false, "core static_checks produced JSON on fixture-bad", core.stderr || "");
    else {
        const coreFails = new Set(core.parsed.findings.filter((f) => f.level === "FAIL").map((f) => f.rule));
        const coreWarns = core.parsed.findings.filter((f) => f.level === "WARN");
        ok(core.status === 1 && coreFails.size > 5, "core still catches real technical FAILs on fixture-bad", [...coreFails].join(","));
        const forbiddenCore = ["D-ROWMISSING", "D-REQLADDER", "D-MICROTABS", "N-UNWIRED", "D-COSTSPAN", "D-EFFECTSHAPE", "N-CONTRAST"];
        ok(!forbiddenCore.some((r) => coreFails.has(r)), "core FAILs contain NO quota/tree-shape/narrative-taste rules", [...coreFails].join(","));
        ok(coreWarns.length < 12, "core emits only a handful of high-signal WARNs on a heavily broken game", `got ${coreWarns.length} WARNs`);
    }
}

// ---------------------------------------------------------------------------
console.log("== test 2b: runtime factory / loop layers work in smoke.js and core checks ==");
{
    const dir = path.join(ROOT, "tests", ".tmp-factory");
    fs.rmSync(dir, { recursive: true, force: true });
    const s = spawnSync(process.execPath, [SCAFFOLD, "Factory Test", dir], { encoding: "utf8" });
    ok(s.status === 0, "scaffold for factory test", s.stderr);
    fs.writeFileSync(path.join(dir, "js", "gen.js"), `
for (const [id, row, col, name] of [["a", 0, 0, "Alpha"], ["b", 1, 0, "Beta"], ["c", 1, 1, "Gamma"]]) {
    addLayer(id, {
        name, symbol: id.toUpperCase(), row, position: col, color: "#88ccff",
        startData() { return { unlocked: id === "a", points: new Decimal(0) } },
        type: "normal", resource: name.toLowerCase() + " pts",
        baseResource: "points", baseAmount() { return player.points },
        requires: new Decimal(10 * (row + 1)), exponent: 0.5,
        gainMult() { return new Decimal(1) }, layerShown() { return true }
    });
}
`, "utf8");
    let mod = fs.readFileSync(path.join(dir, "js", "mod.js"), "utf8");
    mod = mod.replace('modFiles: ["layers.js", "tree.js"]', 'modFiles: ["gen.js", "layers.js", "tree.js"]');
    fs.writeFileSync(path.join(dir, "js", "mod.js"), mod, "utf8");
    const core = runChecks(dir);
    ok(core.parsed && !core.parsed.findings.some((f) => f.level === "FAIL"), "core static_checks accepts factory-generated layers (0 FAIL)", core.parsed ? JSON.stringify(core.parsed.findings.filter(f => f.level === "FAIL")) : core.stderr);
    const h = spawnSync(process.execPath, [SMOKE, dir], { encoding: "utf8" });
    ok(h.status === 0 && !/S-FACTORY/.test(h.stdout), "smoke.js inspects factory-generated layers without S-FACTORY", h.stdout.slice(-500));
    fs.rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
console.log("== test 3: scaffold output passes checks & headless browser ==");
{
    const out = path.join(ROOT, "tests", ".tmp-scaffold");
    fs.rmSync(out, { recursive: true, force: true });
    const s = spawnSync(process.execPath, [SCAFFOLD, "Smoke Test Game", out], { encoding: "utf8" });
    ok(s.status === 0, "scaffold exits 0", (s.stderr || s.stdout || "").slice(-800));
    if (s.status === 0) {
        const patched = fs.readFileSync(path.join(out, "js", "mod.js"), "utf8");
        ok(/id:\s*"[^"]+"/.test(patched), "modInfo.id patched in");
        ok(/name:\s*"Smoke Test Game"/.test(patched), "modInfo.name patched");
        ok(!/blowUpEverything/.test(patched), "template doNotCallTheseFunctionsEveryTick placeholder removed");
        const { status, parsed } = runChecks(out);
        ok(status === 0 && parsed, "scaffolded game static_checks core exits 0", parsed ? JSON.stringify(parsed.findings) : "");
        ok(parsed && parsed.findings.some((f) => f.rule === "M-END-PLACEHOLDER" && f.level === "WARN"), "placeholder-endgame WARN present pre-generation");
        const h = spawnSync(process.execPath, [path.join(out, "tools", "smoke.js")], { encoding: "utf8", cwd: out });
        ok(h.status === 0, "game-local tools/smoke.js reports 0 FAIL", (h.stdout || "") + (h.stderr || ""));
        for (const f of ["verify_browser.js", "smoke.js", "serve.js", "dom-audit.js", "grid-audit.js"])
            ok(fs.existsSync(path.join(out, "tools", f)), `tools/${f} shipped with game`);
        const rm = fs.readFileSync(path.join(out, "README.md"), "utf8");
        ok(rm.startsWith("# Smoke Test Game") && /## The Modding Tree \(engine\)/.test(rm), "README is game-first with engine attribution");
        ok(!fs.existsSync(path.join(out, "demo.html")) && !fs.existsSync(path.join(out, "js", "Demo")), "demo.html and js/Demo pruned from scaffold");

        // Real headless browser pass when Node >= 22 and Chrome/Edge are available.
        const major = Number(process.versions.node.split(".")[0]);
        const browserCandidates = [
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
            "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
            "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
            "/usr/bin/google-chrome", "/usr/bin/chromium",
        ];
        const hasBrowser = browserCandidates.some((p) => fs.existsSync(p)) || process.env.CHROME_PATH;
        if (major >= 22 && hasBrowser) {
            const v = spawnSync(process.execPath, [path.join(out, "tools", "verify_browser.js"), out, "--play", "60", "--give", "player.points = new Decimal(1000)"], { encoding: "utf8", timeout: 120000 });
            ok(v.status === 0, "verify_browser.js passes on a fresh scaffold in real Chrome/Edge (0 FAIL)", ((v.stdout || "") + (v.stderr || "")).slice(-1500));
            ok(fs.existsSync(path.join(out, "tools", "shots", "01-boot.png")), "verify_browser wrote 01-boot.png screenshot");
        } else {
            ok(true, "skipped real-browser pass (requires Node >= 22 and Chrome/Edge on machine)");
        }
    }
    fs.rmSync(out, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
console.log("== test 3b: template boot & display regression ==");
{
    const loader = fs.readFileSync(path.join(ROOT, "template", "js", "technical", "loader.js"), "utf8");
    ok(!/setAttribute\(\s*["']async["']/.test(loader), "template loader never setAttribute(\"async\")");
    ok(/script\.async\s*=\s*false/.test(loader), "template loader sets script.async = false (IDL property)");
    ok(/oneDone[\s\S]*readyState[\s\S]*start\(\)/.test(loader), "template loader starts load() only after every mod script reports back");
    const html = fs.readFileSync(path.join(ROOT, "template", "index.html"), "utf8");
    ok(!/<body[^>]*onload/.test(html), "template index.html does not boot from <body onload>");
    const support = fs.readFileSync(path.join(ROOT, "template", "js", "technical", "layerSupport.js"), "utf8");
    ok(/const c = up % 10/.test(support) && /c === 0 && Number\(up\) > 0/.test(support), "template setRowCol lifts cols to 10 for tail-zero ids");
    ok(/function rowRange\s*\(/.test(support), "template defines rowRange() so row 0 is iterable");
    const nf = fs.readFileSync(path.join(ROOT, "template", "js", "utils", "NumberFormating.js"), "utf8");
    ok(/9e15/.test(nf), "template commaFormat guards break_eternity layer-1 values (>= 9e15)");
}

// ---------------------------------------------------------------------------
console.log("== test 4: fixture-ghost flags every unread component key ==");
{
    const dir = path.join(ROOT, "tests", "fixture-ghost");
    const { parsed, stderr } = runChecks(dir, ["--full"]);
    if (!parsed) ok(false, "static_checks produced JSON", stderr || "");
    else {
        const warnRules = new Set(parsed.findings.filter((f) => f.level === "WARN").map((f) => f.rule));
        ok(warnRules.has("N-GHOSTFIELD"), "WARN N-GHOSTFIELD reported");
        const keys = parsed.findings.filter((f) => f.rule === "N-GHOSTFIELD").map((f) => (f.msg.match(/defines `([^`]+)`/) || [])[1]).filter(Boolean);
        for (const k of ["reward", "repeatable", "canBypass", "countTowardsCompletion", "persistent", "condition", "secret"])
            ok(keys.includes(k), `ghost key flagged: ${k}`, "got: " + [...new Set(keys)].join(", "));
        ok(!keys.includes("completionLimit") && !keys.includes("canComplete"), "completionLimit and canComplete NOT flagged");
        ok(!warnRules.has("D-DUPKEY"), "ghost fixture has no accidental D-DUPKEY");
    }
}

// ---------------------------------------------------------------------------
console.log("== test 5: reachability & maxgate fixture controls ==");
{
    const dir = path.join(ROOT, "tests", "fixture-reach");
    const { parsed } = runChecks(dir, ["--full"]);
    if (!parsed) ok(false, "fixture-reach produced JSON");
    else {
        const byRule = {};
        for (const f of parsed.findings) (byRule[f.rule] = byRule[f.rule] || []).push(f);
        ok((byRule["N-COMPREACH"] || []).some((f) => f.level === "WARN"), "N-COMPREACH reported on fixture-reach");
        ok((byRule["N-LGARITY"] || []).some((f) => f.level === "FAIL"), "N-LGARITY FAIL reported on fixture-reach");
        ok((byRule["N-LGDRIFT"] || []).some((f) => f.level === "WARN"), "N-LGDRIFT reported on fixture-reach");
    }
    const h = spawnSync(process.execPath, [SMOKE, path.join(ROOT, "tests", "fixture-maxgate")], { encoding: "utf8" });
    const hOut = (h.stdout || h.stderr || "");
    ok(h.status !== 0 && /S-MAXTHROW[^\n]*m\.gainMult\(\) threw/.test(hOut), "smoke.js Pass B catches a crash hidden behind a hasUpgrade() gate", hOut.slice(-400));
    ok(/S-MAXNAN/.test(hOut), "smoke.js Pass B catches a NaN inside an effect() body", hOut.slice(-400));
    const s = runChecks(path.join(ROOT, "tests", "fixture-maxgate"));
    ok(s.parsed && s.parsed.findings.some((f) => f.rule === "N-DECNATIVE" && f.level === "FAIL"), "core static_checks reports N-DECNATIVE FAIL on Decimal native-operator bug");
}

// ---------------------------------------------------------------------------
console.log("== test 6: docs consistency and no dangling v1 references ==");
{
    const skill = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
    ok(/^version:\s*\d+\.\d+\.\d+$/m.test(skill), "SKILL.md has a SemVer version in frontmatter");
    const deadRefs = [
        "blueprints.json", "fun-quota.json", "type-registry.json", "balance-defaults.json",
        "design-brief-template", "full-prompt-template", "large-game-prompt", "classify.js",
        "D-QLEDGER", "simulate.js", "Stage 2", "Stage 6.5",
    ];
    for (const d of deadRefs) ok(!skill.includes(d), `SKILL.md has no reference to v1 concept: ${d}`);

    // Every `references/...` or `scripts/...` path mentioned in backticks or markdown links exists.
    const mentioned = new Set();
    for (const m of skill.matchAll(/(?:\]\(|\b)(references\/[^\s)"'`\]]+\.md|scripts\/[^\s)"'`\]]+\.js)/g)) mentioned.add(m[1]);
    for (const rel of mentioned) ok(fs.existsSync(path.join(ROOT, rel)), `SKILL.md reference exists on disk: ${rel}`);

    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    ok(readme.includes("verify_browser.js") && !readme.includes("D-QLEDGER"), "README describes 1.4.0 browser verification and drops D-QLEDGER");
}

console.log(failures === 0 ? "\nALL SMOKE TESTS PASSED" : `\n${failures} SMOKE TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
