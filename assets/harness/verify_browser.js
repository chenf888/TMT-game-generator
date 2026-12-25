#!/usr/bin/env node
/* =============================================================================
 * verify_browser.js — zero-dependency headless-browser verification & playtest
 * for a The Modding Tree game. Drives the REAL engine in Chrome or Edge over the
 * Chrome DevTools Protocol (Node >= 22 built-in WebSocket + fetch; no npm packages).
 *
 * WHY THIS EXISTS
 *   Static regex checks and Node stub harnesses cannot prove a Vue page mounts, a
 *   button renders, a prestige survives reload, or a custom mini-game works. And
 *   asking the model to tell the user "paste this in the console" is a dead loop.
 *   This script opens the game itself, clicks with the real engine functions,
 *   reads the real DOM, takes screenshots you can view, and can fast-forward the
 *   REAL economy (gameLoop + doReset, not a port) to measure pacing.
 *
 * USAGE (from the game folder or pointing at it):
 *   node <skill>/assets/harness/verify_browser.js <game-dir> [options]
 *
 * Options:
 *   --no-play             Skip the greedy economy playtest (default: 300 sim-seconds)
 *   --play <sim-seconds>  Greedy playtest length in simulated seconds (default 300)
 *   --play-max <sim-sec>  Upper cap of greedy playtest (default 7200 = 2 sim-hours)
 *   --at <layerId>        Also test from a late-game state: greedy-sim until layerId
 *                         first unlocks (or --give state expr), then run DOM audits
 *   --give "<js expr>"    Set a custom browser state before DOM audits, e.g.
 *                         "player.points = new Decimal('1e50'); ['b','c'].forEach(l=>player[l].unlocked=true)"
 *   --step "<js expr>"    Extra interaction expression(s) to evaluate and verify no throw
 *                         (repeatable). You can call doReset, buyUpg, clickClickable, etc.
 *   --shots <dir>         Directory for PNG screenshots (default <game>/tools/shots)
 *   --only-screenshot     Only boot, run DOM audits and take screenshots
 *   --custom <file.js>    Export `async (page) => any` for bespoke playtests; `page` exposes
 *                         .evaluate(expr), .screenshot(name), .wait(ms), .report(obj)
 *   --chrome <path>       Explicit path to chrome.exe / msedge.exe / chromium
 *   --json                Machine-readable JSON summary on stdout
 *
 * Output:
 *   - Writes screenshots (01-boot.png, layer-<id>.png, …) you can inspect with read_image.
 *   - Prints FAIL/WARN lines. Exit code 1 if any hard gate failed, else 0.
 *   - Never touches the user's real browser profile or saves (isolated temp profile).
 * ========================================================================== */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { spawn } = require("child_process");

const args = process.argv.slice(2);
function flag(name) { return args.includes("--" + name); }
function opt(name, fallback) {
    const i = args.indexOf("--" + name);
    return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
}
function optAll(name) {
    const out = [];
    for (let i = 0; i < args.length; i++)
        if (args[i] === "--" + name && args[i + 1]) out.push(args[++i]);
    return out;
}

const positional = [];
for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
        if (["--play", "--play-max", "--at", "--give", "--step", "--shots", "--custom", "--chrome"].includes(args[i])) i++;
        continue;
    }
    positional.push(args[i]);
}
const gameDir = path.resolve(positional[0] || path.join(__dirname, "..", ".."));
if (!fs.existsSync(path.join(gameDir, "index.html"))) {
    console.error("ERROR: no index.html under " + gameDir);
    process.exit(2);
}
const shotsDir = path.resolve(opt("shots", path.join(gameDir, "tools", "shots")));
const asJson = flag("json");
const report = { game: gameDir, fail: [], warn: [], info: {}, domAudit: [], gridAudit: [], interactions: [], playtest: null, screenshots: [], consoleErrors: [] };
function fail(code, msg) { report.fail.push({ code, msg }); if (!asJson) console.error(`[FAIL] ${code}: ${msg}`); }
function warn(code, msg) { report.warn.push({ code, msg }); if (!asJson) console.log(`[WARN] ${code}: ${msg}`); }
function ok(code, msg) { if (!asJson) console.log(`[OK]   ${code}: ${msg}`); }

// ---------------------------------------------------------------------------
// No-store static server on an ephemeral port
// ---------------------------------------------------------------------------
const MIME = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
    ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon",
    ".json": "application/json", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
    ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
};
function startServer() {
    return new Promise((resolve, reject) => {
        const srv = http.createServer((req, res) => {
            let urlPath;
            try { urlPath = decodeURIComponent((req.url || "/").split("?")[0]); } catch { res.writeHead(400); return res.end(); }
            if (urlPath === "/") urlPath = "/index.html";
            const file = path.normalize(path.join(gameDir, urlPath));
            if (!file.startsWith(gameDir)) { res.writeHead(403); return res.end(); }
            fs.readFile(file, (err, data) => {
                if (err) { res.writeHead(404); return res.end("not found"); }
                res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
                res.end(data);
            });
        });
        srv.once("error", reject);
        srv.listen(0, "127.0.0.1", () => resolve(srv));
    });
}

function findBrowser() {
    const explicit = opt("chrome", null);
    const candidates = [
        explicit, process.env.CHROME_PATH,
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ].filter(Boolean);
    for (const c of candidates) if (fs.existsSync(c)) return c;
    throw new Error("No Chrome/Edge found. Pass --chrome <path>.");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
    constructor(wsUrl) {
        this.ws = new WebSocket(wsUrl);
        this.id = 0;
        this.pending = new Map();
        this.handlers = new Map();
        this.ready = new Promise((resolve, reject) => {
            this.ws.addEventListener("open", () => resolve());
            this.ws.addEventListener("error", (e) => reject(new Error("CDP WebSocket error: " + (e.message || "unknown"))));
        });
        this.ws.addEventListener("message", (ev) => {
            let msg;
            try { msg = JSON.parse(ev.data); } catch { return; }
            if (msg.id && this.pending.has(msg.id)) {
                const { resolve, reject } = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error) reject(new Error(msg.error.message + " (" + JSON.stringify(msg.error.data || "") + ")"));
                else resolve(msg.result);
            } else if (msg.method) {
                const list = this.handlers.get(msg.method) || [];
                for (const fn of list) fn(msg.params || {});
            }
        });
    }
    on(method, fn) {
        if (!this.handlers.has(method)) this.handlers.set(method, []);
        this.handlers.get(method).push(fn);
    }
    send(method, params = {}, timeoutMs = 60000) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (this.pending.has(id)) { this.pending.delete(id); reject(new Error("CDP timeout: " + method)); }
            }, timeoutMs);
            this.pending.set(id, {
                resolve: (v) => { clearTimeout(timer); resolve(v); },
                reject: (e) => { clearTimeout(timer); reject(e); },
            });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }
    async evaluate(expression, timeoutMs = 60000) {
        const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
        if (r.exceptionDetails) {
            const d = r.exceptionDetails;
            const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || "unknown";
            throw new Error(String(desc).split("\n").slice(0, 5).join("\n"));
        }
        return r.result ? r.result.value : undefined;
    }
    close() { try { this.ws.close(); } catch {} }
}

async function waitForPageLoad(cdp, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const state = await cdp.evaluate("({ rs: document.readyState, ok: typeof player !== 'undefined' && typeof tmp !== 'undefined' && !!player, loading: (document.body && document.body.innerText || '').trim() })").catch(() => null);
        if (state && state.rs === "complete" && state.ok && state.loading && state.loading !== "Loading..." && !/^Loading\.{3}$/m.test(state.loading)) {
            // Make sure Vue actually mounted (app exists or root has children and no mustaches left)
            const vueOk = await cdp.evaluate("!document.getElementById('app') || !document.getElementById('app').textContent.includes('{{')").catch(() => true);
            if (vueOk) return state;
        }
        await sleep(250);
    }
    const dump = await cdp.evaluate("({ rs: document.readyState, hasPlayer: typeof player !== 'undefined', hasTmp: typeof tmp !== 'undefined', body: (document.body ? document.body.innerText : '').slice(0, 300) })").catch(() => ({}));
    throw new Error("Page did not boot into a mounted TMT game within timeout: " + JSON.stringify(dump));
}

// Page-side browser harness (injected as strings so it runs inside the game).
const PAGE_HELPERS = `
window.__tmtHelper = {
    async settle(ms = 250) { await new Promise(r => setTimeout(r, ms)); updateTemp(); updateTemp(); },
    summary() {
        const out = { points: player.points ? player.points.toString() : null, tab: player.tab, navTab: player.navTab, layers: {} };
        for (const id of Object.keys(layers)) {
            const p = player[id];
            if (!p) continue;
            out.layers[id] = {
                unlocked: !!p.unlocked, points: p.points && p.points.toString ? p.points.toString() : String(p.points),
                upgrades: (p.upgrades || []).length, milestones: (p.milestones || []).length,
                canReset: !!tmp[id].canReset
            };
        }
        return out;
    },
    // Greedy driver over REAL engine functions. No re-implemented formulas.
    greedyStep(opts) {
        const maxClicks = opts.maxClicks || 3;
        let actions = 0;
        const ids = Object.keys(layers);
        // unlock by threshold: many custom systems use unlocked = true once affordable/resettable
        for (const id of ids) {
            if (!player[id] || player[id].unlocked || !layers[id].canReset) continue;
            try { if (canReset(id)) { player[id].unlocked = true; actions++; } } catch (e) {}
        }
        // 1. Prestige where worthwhile: gain > 0 (or static/custom), and either resetsNothing, or gain beats current holdings substantially.
        for (const id of ids) {
            if (!player[id] || !tmp[id] || tmp[id].type === "none") continue;
            try {
                const t = tmp[id];
                if (t.layerShown === false && !player[id].unlocked) continue;
                if (!t.canReset || !canReset(id)) continue;
                const gain = tmp[id].resetGain;
                if (t.type === "normal") {
                    const cur = player[id].points;
                    // never prestige for < 1.25x current bank unless points are 0 or early (<1e6 total presses)
                    const worth = gain.gt(cur.times(cur.gte(10) ? 1.25 : 0));
                    const keepAll = run(layers[id].resetsNothing, layers[id]) === true;
                    if (!worth && !keepAll && cur.gt(0)) continue;
                }
                doReset(id);
                actions++;
            } catch (e) { window.__bootErrors.push("greedy doReset " + id + ": " + e.message); }
        }
        // 2. Buy upgrades (cheapest first across all unlocked layers), click clickables, buy buyables.
        for (const id of ids) {
            if (!player[id] || !player[id].unlocked) continue;
            try {
                if (tmp[id].upgrades) {
                    const ups = Object.keys(tmp[id].upgrades).filter(k => !isNaN(Number(k)) || tmp[id].upgrades[k]).sort((a, b) => {
                        const ca = new Decimal(tmp[id].upgrades[a].cost || 0), cb = new Decimal(tmp[id].upgrades[b].cost || 0);
                        return ca.cmp(cb);
                    });
                    for (const uid of ups) {
                        if (actions >= maxClicks * 4) break;
                        const before = player[id].upgrades.length;
                        buyUpg(id, Number(uid));
                        if (player[id].upgrades.length > before) actions++;
                    }
                }
                if (tmp[id].clickables) {
                    for (const cid of Object.keys(tmp[id].clickables)) {
                        if (!isNaN(Number(cid)) === false) continue;
                        const before = JSON.stringify(player[id].clickables);
                        clickClickable(id, Number(cid));
                        if (JSON.stringify(player[id].clickables) !== before) actions++;
                    }
                }
                if (tmp[id].buyables) {
                    for (const bid of Object.keys(tmp[id].buyables)) {
                        if (isNaN(Number(bid))) continue;
                        const before = String(player[id].buyables[bid]);
                        buyBuyable(id, Number(bid));
                        if (String(player[id].buyables[bid]) !== before) actions++;
                    }
                }
            } catch (e) { window.__bootErrors.push("greedy buy " + id + ": " + e.message); }
        }
        updateTemp(); updateTemp();
        return actions;
    }
};`;

async function main() {
    fs.mkdirSync(shotsDir, { recursive: true });
    const srv = await startServer();
    const port = srv.address().port;
    const browserBin = findBrowser();
    const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "tmt-cdp-"));
    const chrome = spawn(browserBin, [
        "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
        "--no-first-run", "--no-default-browser-check", "--mute-audio",
        "--window-size=1600,1000", "--remote-debugging-port=0",
        "--user-data-dir=" + userDir, "about:blank",
    ], { stdio: ["ignore", "pipe", "pipe"] });

    let wsBrowserUrl = null;
    let stderrBuf = "";
    chrome.stderr.on("data", (d) => {
        stderrBuf += d.toString();
        const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) wsBrowserUrl = m[1];
    });

    let cdp = null;
    const cleanup = async () => {
        if (cdp) cdp.close();
        try { chrome.kill("SIGKILL"); } catch {}
        try { srv.close(); } catch {}
        try { fs.rmSync(userDir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
    };
    process.on("SIGINT", async () => { await cleanup(); process.exit(130); });

    try {
        const t0 = Date.now();
        while (!wsBrowserUrl && Date.now() - t0 < 15000) await sleep(100);
        if (!wsBrowserUrl) throw new Error("Chrome DevTools endpoint did not appear:\n" + stderrBuf.slice(-600));
        const debugPort = new URL(wsBrowserUrl).port;
        // Find the page target via HTTP discovery (avoids needing Target.attachToTarget flat sessions)
        const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
        const pageTarget = targets.find((t) => t.type === "page");
        if (!pageTarget) throw new Error("No page target found in Chrome");
        cdp = new CDP(pageTarget.webSocketDebuggerUrl);
        await cdp.ready;

        const pageErrors = report.consoleErrors;
        cdp.on("Runtime.exceptionThrown", (p) => {
            const d = p.exceptionDetails || {};
            pageErrors.push("exception: " + ((d.exception && d.exception.description) || d.text || JSON.stringify(d)).split("\n").slice(0, 6).join(" | "));
        });
        cdp.on("Runtime.consoleAPICalled", (p) => {
            if (p.type === "error") {
                const txt = (p.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || "")).join(" ");
                const frames = p.stackTrace && p.stackTrace.callFrames
                    ? p.stackTrace.callFrames.slice(0, 6).map((f) => `${f.functionName || "anon"}@${(f.url || "").split("/").pop()}:${f.lineNumber + 1}`).join(" <- ")
                    : "";
                pageErrors.push("console.error: " + txt.slice(0, 400) + (frames ? "  [" + frames + "]" : ""));
            }
        });
        cdp.on("Network.loadingFailed", (p) => {
            if (!p.canceled) pageErrors.push("network-failed: " + (p.errorText || "") + " " + (p.blockedReason || ""));
        });

        await cdp.send("Page.enable");
        await cdp.send("Runtime.enable");
        await cdp.send("Network.enable");
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });

        const shoot = async (name) => {
            const r = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
            const file = path.join(shotsDir, name + ".png");
            fs.writeFileSync(file, Buffer.from(r.data, "base64"));
            report.screenshots.push(file);
            if (!asJson) console.log("  [shot] " + file);
            return file;
        };
        const bootUrl = `http://127.0.0.1:${port}/index.html`;
        await cdp.send("Page.navigate", { url: bootUrl });
        await waitForPageLoad(cdp);
        await sleep(600);
        await cdp.evaluate(PAGE_HELPERS);

        // 1. Boot + console + bootErrors + first screenshot
        const bootErrs = await cdp.evaluate("window.__bootErrors || []");
        for (const e of bootErrs) fail("boot-error", e);
        if (bootErrs.length === 0) ok("boot", "game booted, Vue mounted, __bootErrors empty");

        const runAudits = async (label) => {
            await cdp.evaluate(PAGE_HELPERS);
            await cdp.evaluate("__tmtHelper.settle(300)");
            const domSrc = fs.readFileSync(path.join(__dirname, "dom-audit.js"), "utf8");
            const gridSrc = fs.readFileSync(path.join(__dirname, "grid-audit.js"), "utf8");
            const dom = await cdp.evaluate(domSrc);
            report.domAudit.push({ state: label, ...dom });
            for (const f of dom.findings) {
                // overflow can be a pure aesthetic choice on bespoke layouts — keep it a WARN
                if (f.kind === "text-overflow") warn("dom-overflow", `[${label}] ${f.detail}`);
                else fail("dom-" + f.kind, `[${label}] ${f.detail}`);
            }
            const grid = await cdp.evaluate(gridSrc, 120000);
            report.gridAudit.push({ state: label, ...grid });
            for (const f of grid.findings) fail("grid-" + f.kind, `[${label}] ${f.detail}`);
            ok("dom-audit", `[${label}] dom findings=${dom.findings.length}, grid findings=${grid.findings.length}, layers visited=${grid.rows.length}`);
        };

        await runAudits("fresh");
        await shoot("01-boot");

        const onlyShots = flag("only-screenshot");
        const customFile = opt("custom", null);

        // 2. Early greedy playtest (REAL gameLoop + REAL doReset/buyUpg in-page)
        if (!onlyShots && !customFile) {
            const playSec = Number(opt("play", "300"));
            const playMax = Number(opt("play-max", "7200"));
            const targetSec = Math.max(playSec, 0);
            const capSec = Math.max(playMax, targetSec);
            const result = await cdp.evaluate(`(async () => {
                clearInterval(interval); // stop wall-clock ticker while we fast-forward
                options.offlineProd = false;
                const dt = 0.2;
                const events = [];
                const firstUnlock = {}, firstReset = {};
                let firstBuy = null;
                const t0 = performance.now();
                let simT = 0, step = 0;
                const MAX_SEC = ${capSec};
                while (simT < MAX_SEC) {
                    const actions = __tmtHelper.greedyStep({ maxClicks: 2 });
                    gameLoop(dt);
                    simT += dt; step++;
                    if (firstBuy === null && actions > 0 && simT >= 0.2) {
                        const anyU = Object.keys(layers).some(l => player[l] && player[l].upgrades && player[l].upgrades.length > 0);
                        if (anyU) firstBuy = +simT.toFixed(1);
                    }
                    if (step % 25 === 0) { // log every ~5 sim-sec (throttled wall loop)
                        for (const id of Object.keys(layers)) {
                            if (!player[id] || id === "tree-tab") continue;
                            if (player[id].unlocked && firstUnlock[id] === undefined) firstUnlock[id] = +simT.toFixed(1);
                            if (player[id].total && player[id].total.gt(0) && firstReset[id] === undefined) firstReset[id] = +simT.toFixed(1);
                        }
                    }
                    if (simT >= ${targetSec} && step % 250 === 0) {
                        // stop early once all non-side layers have reset at least once, or at MAX_SEC
                        const mainIds = Object.keys(layers).filter(l => tmp[l].row !== "side" && tmp[l].type !== "none");
                        if (mainIds.length && mainIds.every(id => player[id].total && player[id].total.gt(0))) break;
                    }
                    if (performance.now() - t0 > 25000) { events.push("wall-clock budget (25s) reached"); break; }
                    if (step % 2000 === 0) await new Promise(r => setTimeout(r, 0));
                }
                updateTemp(); updateTemp();
                const summary = __tmtHelper.summary();
                const wallMs = Math.round(performance.now() - t0);
                save(true);
                return { simSeconds: +simT.toFixed(1), wallMs, firstBuySeconds: firstBuy, firstUnlock, firstReset, summary, events, isEndgame: isEndgame() };
            })()`, 40000).catch((e) => { fail("greedy-play", e.message); return null; });
            report.playtest = result;
            if (result) {
                ok("greedy-play", `advanced ${result.simSeconds}s of REAL gameLoop in ${result.wallMs}ms wall time; first purchase=${result.firstBuySeconds === null ? "n/a" : result.firstBuySeconds + "s"}; unlocked=${Object.keys(result.firstUnlock).length}`);
                // Per-tick throughput check (perf regression)
                const perf = await cdp.evaluate(`(() => {
                    clearInterval(interval);
                    const t = performance.now();
                    for (let i = 0; i < 1000; i++) gameLoop(0.05);
                    return (performance.now() - t) / 1000;
                })()`).catch(() => null);
                if (perf !== null) {
                    report.info.avgTickMs = +perf.toFixed(4);
                    if (perf > 5) warn("slow-tick", `average gameLoop(0.05) took ${perf.toFixed(2)} ms (>5 ms)`);
                }
            }
        }

        // 3. Interaction probes: real prestige per resettable layer, buy, save->reload, DOM audits on unlocked layers
        if (!onlyShots) {
            const inter = await cdp.evaluate(`(async () => {
                const results = [];
                const beforeReload = __tmtHelper.summary();
                // Prestige each unlocked resettable layer once, verifying doReset contract
                for (const id of Object.keys(layers)) {
                    if (!player[id] || !tmp[id] || tmp[id].type === "none" || tmp[id].row === "side") continue;
                    player[id].unlocked = true;
                    if (tmp[id].requires && player.points && typeof player.points.gte === "function") {
                        // give base resource via normal channel if it's the root currency so prestige is legitimately affordable
                        if (layers[id].baseResource === "points") {
                            const need = new Decimal(tmp[id].requires).times(100);
                            if (player.points.lt(need)) player.points = need;
                        }
                    }
                    updateTemp(); updateTemp();
                    try {
                        const gain = tmp[id].resetGain;
                        const can = canReset(id);
                        doReset(id);
                        updateTemp(); updateTemp();
                        results.push({ layer: id, kind: "prestige", couldReset: !!can, gain: gain ? gain.toString() : null, pointsNow: player[id].points.toString(), isNaN: player[id].points.toString() === "NaN" });
                    } catch (e) {
                        results.push({ layer: id, kind: "prestige", error: e.message });
                    }
                }
                save(true);
                return results;
            })()`).catch((e) => { fail("interactions", e.message); return []; });
            report.interactions = inter;
            for (const r of inter) {
                if (r.error) fail("prestige-throw", `${r.layer}: ${r.error}`);
                else if (r.isNaN) fail("prestige-nan", `${r.layer}: points became NaN after prestige`);
            }

            // Reload from the save we just wrote and compare layer points (save round-trip)
            const before = await cdp.evaluate("__tmtHelper.summary().layers").catch(() => null);
            await cdp.send("Page.reload");
            await waitForPageLoad(cdp);
            await sleep(400);
            await cdp.evaluate(PAGE_HELPERS);
            const after = await cdp.evaluate("__tmtHelper.summary().layers").catch(() => ({}));
            if (before) {
                const mismatches = [];
                for (const k of Object.keys(before)) {
                    if (after[k] && before[k].points !== after[k].points) mismatches.push(`${k}: ${before[k].points} -> ${after[k].points}`);
                }
                if (mismatches.length) fail("save-roundtrip", "values changed across save() -> reload: " + mismatches.slice(0, 6).join(", "));
                else ok("save-roundtrip", "save() -> page reload preserved all layer point values");
            }
            await runAudits("post-play");

            // Extra user-supplied step expressions (or --at / --give late states)
            for (const step of optAll("step")) {
                try {
                    await cdp.evaluate(`(async () => { ${step.includes("return ") ? step : "return (" + step + ")"} })()`);
                    await cdp.evaluate("__tmtHelper.settle(200)");
                    await shoot("step-" + crypto.createHash("md5").update(step).digest("hex").slice(0, 6));
                    ok("step", step.slice(0, 90));
                } catch (e) { fail("step-throw", `${step} -> ${e.message}`); }
            }

            const giveExpr = opt("give", null) || (opt("at", null) ? `player['${opt("at", "")}'].unlocked = true` : null);
            if (giveExpr) {
                try {
                    await cdp.evaluate(`(async () => { ${giveExpr.includes("return ") ? giveExpr : giveExpr}; updateTemp(); updateTemp(); })()`);
                    await cdp.evaluate("__tmtHelper.settle(200)");
                    await runAudits("late/" + (opt("at", null) || "give"));
                    // Shoot each unlocked layer tab so the model can actually LOOK at its game
                    const layerIds = await cdp.evaluate("Object.keys(layers).filter(id => id !== 'tree-tab' && layers[id].layerShown !== 'ghost' && typeof layers[id].startData === 'function' && player[id] && (player[id].unlocked || layers[id].leftTab))");
                    for (const id of layerIds) {
                        try {
                            await cdp.evaluate(`(async () => {
                                if (layers['${id}'].leftTab) showNavTab('${id}'); else showTab('${id}');
                                await __tmtHelper.settle(250);
                            })()`);
                            await shoot("layer-" + id.replace(/[^\w-]/g, "_"));
                        } catch (e) { warn("tab-open", `layer ${id}: ${e.message}`); }
                    }
                    const endText = await cdp.evaluate("({ ended: !!tmp.gameEnded, text: document.body.innerText.slice(0, 400) })");
                    report.info.finalView = endText;
                } catch (e) { fail("late-state", e.message); }
            }
        }

        if (customFile) {
            const abs = path.resolve(customFile);
            delete require.cache[abs];
            const fn = require(abs);
            const pageApi = {
                evaluate: (expr, t) => cdp.evaluate(expr, t),
                wait: sleep,
                screenshot: (name) => shoot(name),
                report: (obj) => { report.custom = obj; },
            };
            try {
                const out = await fn(pageApi);
                if (out !== undefined && report.custom === undefined) report.custom = out;
                await shoot("99-custom-end");
            } catch (e) { fail("custom-script", e.message + "\n" + (e.stack || "")); }
        }

        // Final console / bootErrors sweep
        const finalBoot = await cdp.evaluate("(window.__bootErrors || []).slice(-20)").catch(() => []);
        for (const e of finalBoot) if (!report.fail.some((f) => f.msg === e)) fail("boot-error-final", e);
        const uniqConsole = [...new Set(pageErrors)];
        report.consoleErrors = uniqConsole;
        const hardConsole = uniqConsole.filter((s) => !/favicon\.ico/i.test(s));
        if (hardConsole.length) for (const c of hardConsole.slice(0, 12)) fail("console", c);

        if (asJson) console.log(JSON.stringify(report, null, 2));
        else {
            console.log("\n== verify_browser summary ==");
            console.log(`FAIL: ${report.fail.length}   WARN: ${report.warn.length}   screenshots: ${report.screenshots.length}`);
            console.log("Screenshots dir: " + shotsDir + "  (open with read_image to judge the visual design!)");
        }
        process.exitCode = report.fail.length ? 1 : 0;
    } catch (e) {
        fail("harness", e.message);
        if (asJson) console.log(JSON.stringify(report, null, 2));
        process.exitCode = 1;
    } finally {
        await cleanup();
    }
}

main();
