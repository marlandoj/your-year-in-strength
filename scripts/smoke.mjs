#!/usr/bin/env node
// Build smoke check for dist/:
//  1. required files exist and index.html references resolve;
//  2. no raw seed file shipped;
//  3. every ES module in dist/ imports cleanly under Node (engine + card are
//     DOM-free; app.js/chart.js/ui.js are checked by static parse only);
//  4. the engine run on dist/sample/marlando-2026.json equals the acceptance fixture;
//  5. optional: a headless Chromium (if found) opens the built site with
//     ?selftest=1 and we read the card dimensions and stats from the DOM.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
let failures = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const bad = (m) => {
  failures++;
  console.log(`  FAIL ${m}`);
};

// 1. files + references
const required = ["index.html", "styles.css", "app.js", "card.js", "chart.js", "ui.js", "motion.js", "templates.js", "engine/stats.js", "engine/loader.js", "sample/marlando-2026.json", "photos/race-finish.jpg"];
for (const f of required) existsSync(join(DIST, f)) ? ok(`dist/${f}`) : bad(`missing dist/${f}`);
const html = readFileSync(join(DIST, "index.html"), "utf8");
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
  const ref = m[1];
  if (ref.startsWith("data:")) continue;
  existsSync(join(DIST, ref)) ? ok(`index.html → ${ref}`) : bad(`index.html references missing ${ref}`);
}
html.includes("__BUILD__") ? bad("build stamp not substituted") : ok("build stamp substituted");

// 2. no raw seed
const walk = (d, acc = []) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    statSync(p).isDirectory() ? walk(p, acc) : acc.push(p);
  }
  return acc;
};
const files = walk(DIST).map((f) => relative(DIST, f));
const forbidden = files.filter((f) => /hevy-workouts\.csv|metrics-weekly|workouts-2026\.json|sleep-2026|summary-2026-synced|location-evidence|hevy-summary/.test(f));
forbidden.length ? bad(`raw seed shipped: ${forbidden.join(", ")}`) : ok("no raw seed files in dist/");

// 3. modules import / parse
for (const f of files.filter((f) => f.endsWith(".js"))) {
  if (/^(app|chart|ui)\.js$/.test(f)) {
    // DOM-bound modules: syntax check only, via a temporary .mjs copy so Node parses them as ESM.
    const tmp = join(tmpdir(), `yis-check-${process.pid}-${f.replace(/\W/g, "_")}.mjs`);
    writeFileSync(tmp, readFileSync(join(DIST, f), "utf8"));
    const r = spawnSync(process.execPath, ["--check", tmp], { encoding: "utf8" });
    unlinkSync(tmp);
    r.status === 0 ? ok(`parses ${f}`) : bad(`syntax error in ${f}: ${r.stderr}`);
    continue;
  }
  try {
    await import(pathToFileURL(join(DIST, f)).href);
    ok(`imports ${f}`);
  } catch (e) {
    bad(`cannot import ${f}: ${e.message}`);
  }
}

// 4. engine on the shipped sample
const { loadFiles } = await import(pathToFileURL(join(DIST, "engine/loader.js")).href);
const { computeStats } = await import(pathToFileURL(join(DIST, "engine/stats.js")).href);
const A = JSON.parse(readFileSync(join(ROOT, "test/fixtures/acceptance-2026.json"), "utf8"));
const r = loadFiles([{ name: "marlando-2026.json", text: readFileSync(join(DIST, "sample/marlando-2026.json"), "utf8") }]);
const s = computeStats(r.data);
const expect = [
  ["steps", s.motion.steps, A.steps],
  ["distance km", s.motion.distanceKm, A.distance_km],
  ["best week", s.peak.weekStart, A.best_week_start],
  ["best week steps", s.peak.steps, A.best_week_steps],
  ["hevy sessions", s.strength.sessions, A.hevy.sessions],
  ["hevy sets", s.strength.sets, A.hevy.sets],
  ["hevy volume", s.strength.volumeLbs, A.hevy.volume_lbs],
  ["archetype", s.archetype.id, A.archetype],
];
for (const [n, got, want] of expect) got === want ? ok(`shipped sample ${n} = ${got}`) : bad(`shipped sample ${n} = ${got}, want ${want}`);

// 5. headless browser (optional)
const chrome = findChrome();
if (!chrome) {
  console.log("  skip headless browser check (no Chromium found; set CHROME=/path/to/chrome to enable)");
} else {
  const port = 4199 + Math.floor(Math.random() * 300);
  const server = await serve(DIST, port);
  try {
    const url = `http://127.0.0.1:${port}/?selftest=1`;
    const args = ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--virtual-time-budget=15000", "--run-all-compositor-stages-before-draw", "--dump-dom", url];
    const out = await run(chrome, args, 60000);
    const m = /<pre id="selftest">([\s\S]*?)<\/pre>/.exec(out);
    if (!m) bad(`headless: no selftest output in DOM (${out.length} bytes)`);
    else {
      const res = JSON.parse(decodeEntities(m[1]));
      if (!res.ok) bad(`headless selftest failed: ${res.error}`);
      else {
        res.card.width === 1080 && res.card.height === 1920 ? ok(`headless: card canvas 1080×1920, PNG ${res.card.pngBytes} bytes`) : bad(`headless: card is ${res.card.width}×${res.card.height}`);
        res.card.type === "image/png" && res.card.pngBytes > 10000 ? ok("headless: PNG export produced") : bad("headless: PNG export too small or wrong type");
        res.steps === A.steps && res.hevyVolumeLbs === A.hevy.volume_lbs ? ok("headless: in-browser engine matches acceptance") : bad("headless: in-browser stats mismatch");
        res.screens === 8 ? ok("headless: all 8 screens rendered") : bad(`headless: ${res.screens} screens`);
        // Motion settles: the counted headline is the exact total, the stage
        // holds one screen, and the progress bar sits on the last screen.
        const mo = res.motion || {};
        const want = A.steps.toLocaleString("en-US");
        mo.headline === want ? ok(`headless: motion settled, headline counted up to ${mo.headline}`) : bad(`headless: motion headline ${mo.headline}, want ${want}`);
        mo.staged > 0 ? ok(`headless: ${mo.staged} staged blocks on the motion screen`) : bad("headless: no staged reveal blocks");
        mo.settledScreens === 1 ? ok("headless: outgoing screens removed after the transition") : bad(`headless: ${mo.settledScreens} screens left on the stage`);
        mo.progress === 7 && mo.progressDone === 7 ? ok("headless: progress indicator on screen 8 of 8") : bad(`headless: progress ${mo.progress}/${mo.progressDone}`);
      }
    }
  } catch (e) {
    bad(`headless run error: ${e.message}`);
  } finally {
    server.close();
  }
}

console.log(failures ? `\nsmoke: ${failures} failure(s)` : "\nsmoke: all checks passed");
process.exit(failures ? 1 : 0);

// ---------------------------------------------------------------- helpers
function findChrome() {
  const env = process.env.CHROME;
  if (env && existsSync(env)) return env;
  const home = process.env.HOME || "";
  const candidates = [];
  const pw = join(home, ".cache", "ms-playwright");
  if (existsSync(pw)) {
    for (const d of readdirSync(pw)) {
      if (d.startsWith("chromium_headless_shell")) candidates.push(join(pw, d, "chrome-headless-shell-linux64", "chrome-headless-shell"));
      if (d.startsWith("chromium-")) candidates.push(join(pw, d, "chrome-linux64", "chrome"), join(pw, d, "chrome-linux", "chrome"));
    }
  }
  candidates.push("/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable");
  return candidates.find((c) => existsSync(c)) || null;
}

function serve(dir, port) {
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png" };
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = join(dir, p);
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { "Content-Type": TYPES[file.slice(file.lastIndexOf("."))] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

function run(cmd, args, timeout) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const t = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("timeout"));
    }, timeout);
    p.on("close", (code) => {
      clearTimeout(t);
      if (out.length) resolve(out);
      else reject(new Error(`exit ${code}: ${err.slice(-400)}`));
    });
  });
}

function decodeEntities(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
