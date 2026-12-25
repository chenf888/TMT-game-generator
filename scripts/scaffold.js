#!/usr/bin/env node
/*
 * scaffold.js — create a new TMT game folder from the engine template.
 *
 * Usage:
 *   node scaffold.js "Game Name" [output-dir] [--from <template-dir>] [--author <name>] [--points-name <name>] [--force]
 *
 * Template resolution order:
 *   1. --from flag
 *   2. TMT_TEMPLATE environment variable
 *   3. <skill-root>/template                     (bundled copy — ships with the skill)
 *   4. <skill-root>/../The-Modding-Tree-master   (sibling of the skill folder — dev layout)
 *   5. ./The-Modding-Tree-master                 (relative to the current working directory)
 *
 * What it does:
 *   - Copies the WHOLE template folder to the output directory.
 *   - Patches js/mod.js: modInfo.name / modInfo.id (slug + random suffix; the savefile key —
 *     set once, never change) / author / pointsName / modFiles, plus VERSION, changelog and
 *     winText placeholders. offlineLimit stays at the template default of 1 hour.
 *   - Verifies every patched field by re-parsing the result and runs `node --check` on it.
 *   - Patches index.html with a UTF-8 charset meta and the __bootErrors collector.
 *   - Copies verification tools into <game>/tools/ (verify_browser.js, smoke.js,
 *     serve.js, dom-audit.js, grid-audit.js), removes demo.html / js/Demo, and writes a
 *     game-first README.md (keeping the engine README below for attribution).
 *   - Legacy flags (--type / --modifier / --blueprint) are accepted and ignored.
 *
 * No third-party dependencies. Node >= 18 (uses fs.cpSync).
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

// ---------------------------------------------------------------------------
// arg parsing
// ---------------------------------------------------------------------------
function printHelp() {
    console.log(`Usage: node scaffold.js "Game Name" [output-dir] [options]

Creates a new playable TMT game folder from the engine template and patches js/mod.js.

Positional:
  "Game Name"        Required. Quoted if it contains spaces.
  [output-dir]       Optional. Defaults to "./<slug-of-name>" relative to the cwd.

Options:
  --from <dir>       Template folder (default: bundled template/, then fallbacks)
  --author <name>    modInfo.author (default: "AI")
  --points-name <n>  modInfo.pointsName (default: "points")
  --force            Overwrite the output directory if it exists (careful!)
  -h, --help         Show this help`);
}

function parseArgs(argv) {
    const opts = { name: null, outDir: null, from: null, author: "AI", pointsName: "points", force: false, type: null, modifiers: [], blueprint: null };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "-h" || a === "--help") { printHelp(); process.exit(0); }
        else if (a === "--from") opts.from = argv[++i];
        else if (a === "--author") opts.author = argv[++i];
        else if (a === "--points-name") opts.pointsName = argv[++i];
        else if (a === "--type" || a === "--blueprint" || a === "--modifier") { opts.ignored = (opts.ignored || []).concat([a, argv[i + 1]]); i++; }
        else if (a === "--force") opts.force = true;
        else if (a.startsWith("--")) { console.error(`Unknown option: ${a}`); process.exit(2); }
        else if (opts.name === null) opts.name = a;
        else if (opts.outDir === null) opts.outDir = a;
        else { console.error(`Unexpected extra argument: ${a}`); process.exit(2); }
    }
    if (!opts.name) { printHelp(); process.exit(2); }
    return opts;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function slugify(name) {
    const ascii = name.toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
    if (ascii) return ascii;
    // Non-Latin names (e.g. Chinese "活字印刷坊") produce no ASCII slug; keep a short
    // readable hash suffix rather than every Chinese game becoming "tmt-game-xxxxxx".
    const crypto = require("crypto");
    return "tmt-" + crypto.createHash("sha256").update(String(name)).digest("hex").slice(0, 6);
}

function randomSuffix(len) {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = "";
    for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
}

// Escape a string for safe insertion inside a JS template literal in the GENERATED file.
function escapeTemplateLiteral(s) {
    return s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}

function resolveTemplate(explicit) {
    const candidates = [];
    if (explicit) candidates.push(explicit);
    if (process.env.TMT_TEMPLATE) candidates.push(process.env.TMT_TEMPLATE);
    candidates.push(path.resolve(__dirname, "..", "template"));                       // bundled with the skill
    candidates.push(path.resolve(__dirname, "..", "..", "The-Modding-Tree-master"));  // dev-workspace sibling
    candidates.push(path.resolve(process.cwd(), "The-Modding-Tree-master"));
    for (const c of candidates) {
        try {
            const p = path.resolve(c);
            if (fs.existsSync(path.join(p, "index.html")) && fs.existsSync(path.join(p, "js", "mod.js"))) return p;
        } catch (_) { /* unreadable candidate — try next */ }
    }
    console.error("ERROR: could not locate the TMT template folder (expected a folder containing index.html and js/mod.js).");
    console.error("Tried:");
    for (const c of candidates) console.error("  - " + path.resolve(c));
    console.error("Pass it explicitly: node scaffold.js \"Game Name\" out --from /path/to/The-Modding-Tree-master");
    process.exit(2);
}

function die(msg) {
    console.error("ERROR: " + msg);
    process.exit(1);
}

// Replace exactly once; remember whether it happened.
function replaceOnce(hay, needle, replacement, label, patches) {
    if (!hay.includes(needle)) return [hay, false];
    patches.push(label);
    return [hay.replace(needle, replacement), true];
}

// ---------------------------------------------------------------------------
// mod.js patching
// ---------------------------------------------------------------------------
function patchModJs(src, opts, modId) {
    const patches = [];
    let out = src;

    // --- modInfo block: operate only inside `let modInfo = { ... };` so that
    //     VERSION.name etc. are never touched by the same replacements.
    const blockStart = out.indexOf("modInfo");
    const objOpen = out.indexOf("{", blockStart);
    if (blockStart < 0 || objOpen < 0) die("js/mod.js: cannot find the modInfo object");
    let depth = 0, objClose = -1;
    for (let i = objOpen; i < out.length; i++) {
        const ch = out[i];
        if (ch === "{") depth++;
        else if (ch === "}") { depth--; if (depth === 0) { objClose = i; break; } }
    }
    if (objClose < 0) die("js/mod.js: unbalanced braces in modInfo");

    let info = out.slice(objOpen, objClose + 1);

    // name
    const escapedName = opts.name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    [info,] = replaceOnce(info, 'name: "The ??? Tree"', `name: "${escapedName}"`, "modInfo.name", patches);
    if (!/name:\s*"[^"]*"/.test(info)) die("js/mod.js: could not patch modInfo.name");
    // generic fallback in case the template name line ever changes
    if (!info.includes(`name: "${escapedName}"`)) {
        info = info.replace(/name:\s*"[^"]*"/, `name: "${escapedName}"`);
        if (!patches.includes("modInfo.name")) patches.push("modInfo.name");
    }

    // id — the template ships WITHOUT an id; insert one right after the name line.
    // (id keys the localStorage savefile: set once, never change.)
    if (/^\s*id\s*:/m.test(info)) {
        // id already present (future template) — replace its value instead of adding a second key.
        info = info.replace(/^(\s*)id\s*:\s*"[^"]*"/m, `$1id: "${modId}"`);
    } else {
        info = info.replace(/(name:\s*"[^"]*",)/, `$1\n    id: "${modId}",  // savefile key — set once, NEVER change (changing it erases all saves)`);
    }
    patches.push("modInfo.id");

    // author
    const escapedAuthor = opts.author.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    [info,] = replaceOnce(info, 'author: "nobody"', `author: "${escapedAuthor}"`, "modInfo.author", patches);
    if (!info.includes(`author: "${escapedAuthor}"`)) {
        info = info.replace(/author:\s*"[^"]*"/, `author: "${escapedAuthor}"`);
        if (!patches.includes("modInfo.author")) patches.push("modInfo.author");
    }

    // pointsName
    const escapedPoints = opts.pointsName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    if (!/pointsName\s*:\s*"/.test(info)) die("js/mod.js: could not find modInfo.pointsName");
    info = info.replace(/pointsName:\s*"[^"]*"/, `pointsName: "${escapedPoints}"`);
    patches.push("modInfo.pointsName");

    // modFiles — normalized baseline; per-layer files must be appended during generation.
    if (!/modFiles\s*:\s*\[/.test(info)) die("js/mod.js: could not find modInfo.modFiles");
    info = info.replace(/modFiles\s*:\s*\[[^\]]*\](\s*,)?/, 'modFiles: ["layers.js", "tree.js"],  // TODO(generation): append every new layer file here');
    patches.push("modInfo.modFiles");

    // offlineLimit — keep small (07 hard rule 17: do not balance around offline progress).
    if (!/offlineLimit\s*:/.test(info)) {
        info = info.replace(/(discordLink\s*:\s*"[^"]*",)/, `$1\n    offlineLimit: 1,  // hours`);
        patches.push("modInfo.offlineLimit");
    }

    out = out.slice(0, objOpen) + info + out.slice(objClose + 1);

    // --- VERSION block. Templates differ: TMT-master ships num "0.0" / name
    //     "Literally nothing"; the Nebula re-skeleton ships num "1.0" / name
    //     "Nebula". Patch whatever version line exists inside `let VERSION = {...}`.
    const verStart = out.indexOf("let VERSION");
    if (verStart >= 0) {
        const verOpen = out.indexOf("{", verStart);
        const verEnd = out.indexOf("}", verOpen);
        if (verOpen > 0 && verEnd > verOpen) {
            let ver = out.slice(verStart, verEnd + 1);
            [ver,] = replaceOnce(ver, 'num: "0.0"', 'num: "0.1"', "VERSION.num", patches);
            if (!/num:\s*"0\.1"/.test(ver)) {
                ver = ver.replace(/num:\s*"[^"]*"/, 'num: "0.1"');
                if (!patches.includes("VERSION.num")) patches.push("VERSION.num");
            }
            [ver,] = replaceOnce(ver, 'name: "Literally nothing"', 'name: "Initial build"', "VERSION.name", patches);
            if (!/name:\s*"Initial build"/.test(ver)) {
                ver = ver.replace(/name:\s*"[^"]*"/, 'name: "Initial build"');
                if (!patches.includes("VERSION.name")) patches.push("VERSION.name");
            }
            out = out.slice(0, verStart) + ver + out.slice(verEnd + 1);
        }
    }
    if (!/VERSION\s*=\s*\{[\s\S]*?num:\s*"0\.1"/.test(out)) die("js/mod.js: could not patch VERSION.num");

    // --- changelog placeholder (replace the whole first template literal)
    const changelogRe = /let changelog = `[\s\S]*?`/;
    if (!changelogRe.test(out)) die("js/mod.js: could not find changelog");
    out = out.replace(changelogRe,
        "let changelog = `<h1>Changelog:</h1><br>\n\t<h3>v0.1</h3><br>\n\t\t- Initial scaffold of " + escapeTemplateLiteral(opts.name) + " (generated by the TMT Game Generator skill).`");
    patches.push("changelog");

    // --- winText placeholder
    const winTextRe = /let winText = `[\s\S]*?`/;
    if (!winTextRe.test(out)) die("js/mod.js: could not find winText");
    out = out.replace(winTextRe,
        "let winText = `Congratulations! You have beaten " + escapeTemplateLiteral(opts.name) + "!`");
    patches.push("winText");

    // --- sanity: the custom-action registry must survive patching
    if (!/doNotCallTheseFunctionsEveryTick/.test(out)) die("js/mod.js: doNotCallTheseFunctionsEveryTick disappeared during patching");

    return { out, patches };
}

function verifyPatchedModJs(content, opts, modId) {
    const problems = [];
    const mustHave = [
        [`id:\\s*"${modId}"`, `modInfo.id = ${modId}`],
        [`name:\\s*"${opts.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "modInfo.name"],
        [`author:\\s*"${opts.author.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "modInfo.author"],
        [`pointsName:\\s*"${opts.pointsName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "modInfo.pointsName"],
        [/modFiles:\s*\[[^\]]*layers\.js[^\]]*tree\.js[^\]]*\]/.source, "modInfo.modFiles(layers.js+tree.js)"],
        [/offlineLimit\s*:\s*\d/.source, "modInfo.offlineLimit"],
        [/VERSION\s*=\s*\{[\s\S]*?num:\s*"0\.1"/.source, "VERSION.num"],
        [/let changelog\s*=/, "changelog"],
        [/let winText\s*=/, "winText"],
        [/function isEndgame\(\)/, "isEndgame"],
        [/function getPointGen\(\)/, "getPointGen"],
        [/doNotCallTheseFunctionsEveryTick/.source, "doNotCallTheseFunctionsEveryTick"],
    ];
    for (const [re, label] of mustHave) {
        if (!new RegExp(re).test(content)) problems.push("missing/incorrect: " + label);
    }
    return problems;
}

function copyTools(outDir) {
    const srcDir = path.resolve(__dirname, "..", "assets", "harness");
    const dstDir = path.join(outDir, "tools");
    fs.mkdirSync(dstDir, { recursive: true });
    for (const f of ["verify_browser.js", "smoke.js", "serve.js", "dom-audit.js", "grid-audit.js"]) {
        const s = path.join(srcDir, f);
        if (fs.existsSync(s)) fs.copyFileSync(s, path.join(dstDir, f));
    }
    console.log("Copied tools/ : verify_browser.js, smoke.js, serve.js, dom-audit.js, grid-audit.js");
}

// ---------------------------------------------------------------------------
// game-first README skeleton (Stage 3 fills the placeholders; Stage 6 re-checks counts)
// ---------------------------------------------------------------------------
function writeGameReadme(outDir, opts, modId) {
    const readmePath = path.join(outDir, "README.md");
    // The file just copied from the template IS the engine's README — keep it verbatim
    // below the game section so the attribution never disappears (SKILL.md Stage 3).
    const engineReadme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, "utf8").trim() : "";
    const name = String(opts.name).replace(/[`\r\n]/g, "").replace(/\|/g, "\\|");
    const game = [
        `# ${name}`,
        ``,
        `<!-- Game-first README. scaffold.js wrote this skeleton; Stage 3 fills the placeholders`,
        `     and the end of the build replaces them with real totals. The engine README`,
        `     is kept verbatim below for attribution. -->`,
        ``,
        `**${name}** is an incremental game built on [The Modding Tree](https://github.com/Acamaeda/The-Modding-Tree) v2.7.`,
        ``,
        `**Play:** open \`index.html\` in a browser — no build step. A local static server is optional`,
        `(\`npx http-server .\`, \`python -m http.server\`); after edits prefer the no-store server`,
        `(\`node tools/serve.js\`, copied with the harness) so the browser never serves stale mod files.`,
        ``,
        `**Saving:** autosaves to localStorage under the save key derived from \`modInfo.id = "${modId}"\`.`,
        `Never change the id — changing it erases every save.`,
        ``,
        `**One-line design:** <!-- TODO(Stage 3): fill in the one-line pitch -->`,
        ``,
        `**Content totals** <!-- TODO(Stage 6): replace with the counted numbers from the finished build.`,
        `     Count by capturing addLayer calls and reading Object.keys(def.upgrades).filter(k => !isNaN(Number(k)))`,
        `     per layer — brace-counting the generated source over-counts. -->`,
        ``,
        `| Layers | Upgrades | Milestones | Challenges | Buyables | Achievements |`,
        `|---|---|---|---|---|---|`,
        `| — | — | — | — | — | — |`,
        ``,
        `**Where things live:**`,
        ``,
        `| Path | Role |`,
        `|---|---|`,
        `| \`js/mod.js\` | economy root: getPointGen, isEndgame, displayThings |`,
        `| \`js/\` (modFiles) | layer and feature files (every one listed in modInfo.modFiles) |`,
        `| \`js/tuning.js\` | (optional) shared pacing constants |`,
        `| \`tools/\` | smoke.js (load-time harness) + simulate.js (pacing measurement) |`,
        `| \`design-brief.md\` | the design contract this build implements |`,
        ``,
    ].join("\n");
    const tail = engineReadme ? `\n## The Modding Tree (engine)\n\n${engineReadme}\n` : "";
    fs.writeFileSync(readmePath, game + tail, "utf8");
    console.log("Wrote README.md: game-first skeleton");
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
function main() {
    const opts = parseArgs(process.argv.slice(2));
    const templateDir = resolveTemplate(opts.from);
    const slug = slugify(opts.name);
    const modId = `${slug}-${randomSuffix(6)}`;
    const outDir = path.resolve(opts.outDir || path.join(process.cwd(), slug));

    if (fs.existsSync(outDir) && fs.readdirSync(outDir).length > 0 && !opts.force) {
        die(`output directory already exists and is not empty: ${outDir}\nChoose another output dir or pass --force.`);
    }

    console.log(`Template : ${templateDir}`);
    console.log(`Output   : ${outDir}`);
    console.log(`Copying template ...`);
    // Never carry the template's own .git (history bloat + locked pack files on Windows).
    fs.cpSync(templateDir, outDir, {
        recursive: true,
        verbatimSymlinks: false,
        filter: (src) => {
            const rel = path.relative(templateDir, src);
            return rel === "" || !rel.split(path.sep)[0].startsWith(".git");
        },
    });

    // Patch index.html: (a) ensure a charset meta so theme glyphs (×, —, emoji) survive
    // any static server (M-CHARSET: without it some servers render them as mojibake);
    // (b) inject a boot-error collector that records message + stack first line — a bare
    // message names the mood, not the file (The Smallpox Tree §12 #4: __bootErrors held
    // only "X is not a function" until the collector learned to carry the stack's first line).
    const indexPath = path.join(outDir, "index.html");
    if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, "utf8");
        let touched = false;
        if (!/charset/i.test(html)) {
            html = html.replace(/<head>/i, '<head>\n\t<meta charset="utf-8" />');
            touched = true;
            console.log("Patched index.html: charset meta injected");
        }
        if (!/__bootErrors/.test(html)) {
            const collector = '<script>window.__bootErrors=[];window.addEventListener("error",e=>__bootErrors.push(String(e.message)+" @ "+(e.error&&e.error.stack?e.error.stack.split("\\n")[1]:"?")));window.addEventListener("unhandledrejection",e=>__bootErrors.push(String(e.reason)));</script>';
            html = html.replace(/<\/head>/i, "\t" + collector + "\n</head>");
            touched = true;
            console.log("Patched index.html: boot-error collector injected (message + stack line)");
        }
        if (touched) fs.writeFileSync(indexPath, html, "utf8");
    }

    // Patch js/mod.js
    const modJsPath = path.join(outDir, "js", "mod.js");
    if (!fs.existsSync(modJsPath)) die("template has no js/mod.js — not a TMT template?");
    const src = fs.readFileSync(modJsPath, "utf8");
    const { out, patches } = patchModJs(src, opts, modId);

    const problems = verifyPatchedModJs(out, opts, modId);
    if (problems.length) {
        console.error(out.slice(0, 400)); // context for debugging
        die("patched js/mod.js failed verification:\n  - " + problems.join("\n  - "));
    }
    fs.writeFileSync(modJsPath, out, "utf8");

    // Syntax check the patched file with the running node itself.
    const chk = spawnSync(process.execPath, ["--check", modJsPath], { stdio: "pipe" });
    if (chk.status !== 0) {
        console.error(chk.stderr && chk.stderr.toString());
        die("patched js/mod.js does not parse (node --check failed)");
    }

    console.log(`\nPatched js/mod.js: ${patches.join(", ")}`);

    writeToolsAndRemoveDemo(outDir, opts);

    writeGameReadme(outDir, opts, modId);

    console.log(`\n============================================================`);
    console.log(`  Game    : ${opts.name}`);
    console.log(`  modInfo.id = "${modId}"`);
    console.log(`  >>> Record this id. It keys the savefile; changing it later`);
    console.log(`  >>> erases every player save. (07 hard rule 3)`);
    console.log(`============================================================`);
    console.log(`
Quick verification (tools are already in tools/):
  1. node tools/smoke.js
  2. node "${path.resolve(__dirname, "static_checks.js")}" "${outDir}"
  3. node tools/verify_browser.js "${outDir}" --give "player.points = new Decimal(1e6)"
  Then inspect tools/shots/*.png with read_image.`);
}

function writeToolsAndRemoveDemo(outDir, opts) {
    copyTools(outDir);
    // Remove demo.html and js/Demo from the scaffolded game (they are engine demo
    // material, not part of the user's game).
    for (const p of [path.join(outDir, "demo.html"), path.join(outDir, "js", "Demo")]) {
        if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }
}

main();
