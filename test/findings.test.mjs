// Panel findings (fix round after build t_b1dff3be). One test block per finding:
//   1. steps-only files never render "0.0 km"
//   2. the covered span and the partial-year notice reach the UI
//   3. overlapping sources are never counted twice
//   4. a user-supplied file can never cause a network request
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadFiles } from "../src/engine/loader.js";
import { computeStats } from "../src/engine/stats.js";
import { dedupeYearData, emptyYearData } from "../src/engine/model.js";
import { isBundledAssetPath, parseSampleFormat, FORMAT_ID } from "../src/engine/sample-format.js";
import { cardSpec } from "../src/card.js";
import { esc } from "../src/ui.js";
import { motionHtml, closerHtml, loadCoverageHtml, coverageNote, duplicatesNote, photoSrc } from "../src/templates.js";
import { fixtureFile, sampleFile, acceptance, ROOT } from "./helpers.mjs";

const statsOf = (...files) => {
  const r = loadFiles(files);
  assert.equal(r.empty, false);
  return { r, s: computeStats(r.data) };
};

// ---------------------------------------------------------------- finding 1

test("finding 1: a steps-only file hides the distance stat instead of printing 0.0 km", () => {
  const { s } = statsOf(fixtureFile("steps-only-mini.csv"));
  assert.equal(s.motion.hasData, true);
  assert.equal(s.motion.steps, 94044);
  assert.equal(s.motion.distanceM, 0);
  assert.equal(s.motion.hasDistance, false, "no distance column → no distance");
  const html = motionHtml(s);
  assert.ok(!html.includes("0.0"), "motion screen must not render 0.0 km");
  assert.ok(!html.includes("km on foot") && !html.includes(">miles<"), "distance tiles are hidden");
  assert.ok(html.includes("steps a day"), "the steps-a-day tile stays");
  assert.ok(html.includes('<div class="v">–</div><div class="k">distance · not in file</div>'), "a dash marks the absent distance");
  assert.ok(html.includes("94,044"), "the step total still renders");
  // The card follows the same rule: no kilometres tile for a steps-only year.
  assert.ok(!cardSpec(s).tiles.some((t) => /kilometres/.test(t.k)));
  // Peak-week km tile is already conditional; make sure it stays hidden too.
  assert.equal(s.peak.distanceKm, 0);
});

test("finding 1: the sample still shows its distance (359.2 km) exactly as before", () => {
  const { s } = statsOf(sampleFile());
  assert.equal(s.motion.hasDistance, true);
  const html = motionHtml(s);
  assert.ok(html.includes('<div class="v">359.2</div><div class="k">km on foot</div>'));
  assert.ok(html.includes("1,588,882"));
});

// ---------------------------------------------------------------- finding 2

test("finding 2: partial-year fixture → covered span and plain notice on the load screen and the motion screen", () => {
  const { s } = statsOf(fixtureFile("hc-weekly-mini.json"));
  assert.equal(s.coverage.partial, true);
  assert.equal(s.coverage.days, 21);
  const load = loadCoverageHtml(s);
  assert.ok(load.includes("<b>Sep 21 – Oct 11</b>"), "load screen names the covered span");
  assert.ok(load.includes("21 days"));
  assert.ok(load.includes('<span class="badge lead">partial year</span>'), "partial badge in the house badge style");
  assert.ok(load.includes("<b>Partial year.</b>") && load.includes("reflects that span, not the whole of 2026"), "plain notice");
  const motion = motionHtml(s);
  assert.ok(motion.includes("Data covers <b>Sep 21 – Oct 11</b> · 21 days."), "motion screen names the span");
  assert.ok(motion.includes("<b>Partial year:</b> these stats reflect that span only"), "motion screen carries the notice");
});

test("finding 2: a strength-only partial file carries the notice on the motion fallback too", () => {
  const { s } = statsOf(fixtureFile("hevy-mini.csv"));
  assert.equal(s.motion.hasData, false);
  assert.equal(s.coverage.partial, true);
  const motion = motionHtml(s);
  assert.ok(motion.includes("No step data in this file."));
  assert.ok(motion.includes("Data covers <b>Jan 5 – Jan 19</b>") && motion.includes("Partial year:"));
});

test("finding 2: the full-year sample shows its span without a partial notice", () => {
  const { s } = statsOf(sampleFile());
  assert.equal(s.coverage.partial, false);
  const load = loadCoverageHtml(s);
  assert.ok(load.includes("<b>Jan 1 – Dec 6</b>") && load.includes("340 days"));
  assert.ok(!load.includes("artial year"), "no partial notice for 340 covered days");
  assert.ok(motionHtml(s).includes("Data covers <b>Jan 1 – Dec 6</b> · 340 days."));
  assert.equal(coverageNote({ coverage: { start: null } }), "", "no dated records → no line");
});

// ---------------------------------------------------------------- finding 3

test("finding 3: the same Health Connect export dropped twice counts every workout once", () => {
  const twice = loadFiles([fixtureFile("hc-workouts-mini.json"), fixtureFile("hc-workouts-mini.json")]);
  assert.equal(twice.data.workouts.sessions.length, 4, "4 sessions, not 8");
  assert.equal(twice.duplicates.workouts, 4);
  const s = computeStats(twice.data);
  assert.equal(s.work.trackedSessions, 4);
  assert.ok(duplicatesNote(twice.duplicates).includes("4 records appeared in more than one file and were counted once."));
});

test("finding 3: two overlapping Health Connect pulls merge to the union of their sessions", () => {
  const r = loadFiles([fixtureFile("hc-workouts-mini.json"), fixtureFile("hc-workouts-overlap.json")]);
  assert.equal(r.data.workouts.sessions.length, 5, "4 + 3 with 2 shared → 5");
  assert.equal(r.duplicates.workouts, 2);
  assert.equal(computeStats(r.data).work.trackedSessions, 5);
  // Two walks on the same day at different times are different sessions.
  const oct4 = r.data.workouts.sessions.filter((x) => x.start.startsWith("2026-10-04"));
  assert.equal(oct4.length, 2);
});

test("finding 3: duplicated strength, weekly and daily records collapse; same-week rollups are never summed", () => {
  const hevy = loadFiles([fixtureFile("hevy-mini.csv"), fixtureFile("hevy-mini.csv")]);
  assert.equal(hevy.data.strength.sessions.length, 3);
  assert.equal(hevy.duplicates.strength, 4, "4 sessions in the file (incl. the 2025 one) seen twice");
  assert.equal(computeStats(hevy.data).strength.sets, 9);

  const weekly = loadFiles([fixtureFile("hc-weekly-mini.json"), fixtureFile("hc-weekly-mini.json")]);
  assert.equal(weekly.duplicates.weeks, 3);
  assert.equal(computeStats(weekly.data).motion.steps, 37613 + 101361 + 55503, "steps unchanged by the second copy");

  const days = loadFiles([fixtureFile("samsung-steps-mini.csv"), fixtureFile("samsung-steps-mini.csv")]);
  assert.equal(days.data.activity.days.length, 3);
  assert.equal(days.duplicates.days, 3);

  // Overlapping pulls of the same week: the fuller count wins, as with Samsung's per-day rule.
  const d = emptyYearData();
  d.activity.weeks.push({ weekStart: "2026-03-02", steps: 50000, distanceM: 1000, kcal: 0 }, { weekStart: "2026-03-02", steps: 62000, distanceM: 1200, kcal: 0 });
  const dropped = dedupeYearData(d);
  assert.equal(dropped.weeks, 1);
  assert.deepEqual(d.activity.weeks.map((w) => w.steps), [62000]);
});

test("finding 3: the bundled sample dropped twice yields exactly the single-load acceptance values", () => {
  const A = acceptance();
  const once = computeStats(loadFiles([sampleFile()]).data);
  const r = loadFiles([sampleFile(), sampleFile()]);
  const s = computeStats(r.data);
  assert.equal(r.duplicates.total, 11 + 1 + 39 + 1 + 155 + 6, "weeks + span + workouts + workout span + strength + outings");
  assert.equal(s.motion.steps, A.steps);
  assert.equal(s.motion.distanceKm, A.distance_km);
  assert.equal(s.peak.weekStart, A.best_week_start);
  assert.equal(s.peak.steps, A.best_week_steps);
  assert.equal(s.work.trackedSessions, A.tracked_workouts);
  assert.equal(s.strength.sessions, A.hevy.sessions);
  assert.equal(s.strength.sets, A.hevy.sets);
  assert.equal(s.strength.reps, A.hevy.reps);
  assert.equal(s.strength.volumeLbs, A.hevy.volume_lbs);
  assert.equal(s.strength.longestStreakWeeks, A.hevy.longest_weekly_streak);
  assert.equal(s.outdoors.confirmedCount, 2);
  assert.equal(s.outdoors.leadCount, 4);
  assert.equal(s.archetype.id, A.archetype);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(once)), "stats identical to a single load");
});

test("finding 3: a single load drops nothing, and Hevy sessions next to watch-tracked workouts stay separate ledgers", () => {
  const single = loadFiles([sampleFile()]);
  assert.equal(single.duplicates.total, 0, "the sample itself carries no duplicates");
  assert.equal(duplicatesNote(single.duplicates), "");
  // A Health Connect gym session on a Hevy day is a tracked workout; the Hevy
  // session is its set-by-set log. The headline never adds the two ledgers
  // ("N workouts tracked … M of them logged set by set"), so both are kept.
  const hc = { name: "hc.json", text: JSON.stringify({ records: [{ start_datetime: "2026-01-05 05:00:00", end_datetime: "2026-01-05 05:58:00", workout_type: "strength_training", active_duration_sec: 3480 }] }) };
  const { s } = statsOf(fixtureFile("hevy-mini.csv"), hc);
  assert.equal(s.work.trackedSessions, 1);
  assert.equal(s.strength.sessions, 3);
  assert.equal(s.work.listedSessions, 1);
});

// ---------------------------------------------------------------- finding 4

test("finding 4: a file naming an external image is loaded, but the image is neither fetched nor rendered", () => {
  const r = loadFiles([fixtureFile("hostile-external-url.json")]);
  assert.equal(r.empty, false);
  assert.equal(r.data.race.photo, null, "external photo URL dropped at parse time");
  assert.ok(r.data.meta.notes.some((n) => /Race photo omitted/.test(n) && n.includes("evil.example/pixel.png")), "the omission is recorded in the notes");
  const s = computeStats(r.data);
  assert.equal(s.closer.kind, "race");
  assert.equal(s.closer.photo, null);
  const html = closerHtml(s);
  assert.ok(!html.includes("<img"), "no image element at all");
  assert.ok(!/src=/.test(html), "no src attribute");
  assert.ok(!html.includes("evil.example/pixel.png"), "the URL does not reach the closer markup");
  assert.ok(html.startsWith('<section class="screen">'), "the photo layout class is not applied without a photo");
  assert.ok(html.includes("Evil 5K") && html.includes("25:00"), "the rest of the race still renders");
  // Hostile strings elsewhere in the file are text, never markup.
  assert.ok(html.includes("https://evil.example/credit"), "the credit is shown as plain text");
  assert.ok(!html.includes('href="'));
  const ex = s.strength.heaviest[0].name;
  assert.ok(ex.includes("<img"), "fixture sanity: the exercise name carries a tag");
  assert.ok(!esc(ex).includes("<img") && esc(ex).includes("&lt;img"), "esc() neutralises it everywhere the screens print user strings");
  assert.equal(photoSrc("https://evil.example/pixel.png"), null);
  assert.equal(photoSrc("photos/race-finish.jpg"), "photos/race-finish.jpg");
});

test("finding 4: only bundled photos/ assets pass the allow-list; the sample's own photo does", () => {
  for (const good of ["photos/race-finish.jpg", "photos/race-splits.jpg", "photos/My_Photo-2.PNG", "photos/a.webp"]) assert.equal(isBundledAssetPath(good), true, good);
  for (const bad of [
    "https://evil.example/pixel.png",
    "http://evil.example/pixel.png",
    "//evil.example/pixel.png",
    "/photos/race-finish.jpg",
    "photos/../app.js",
    "photos/x.svg",
    "data:image/png;base64,AAAA",
    "javascript:alert(1)",
    "race-finish.jpg",
    "photos/",
    "",
    null,
    42,
  ]) assert.equal(isBundledAssetPath(bad), false, String(bad));
  // A clean sample-format file keeps its bundled photo and adds no note.
  const d = parseSampleFormat({ format: FORMAT_ID, year: 2026, race: { name: "R", date: "2026-12-06", time_s: 1, photo: "photos/race-finish.jpg" } });
  assert.equal(d.race.photo, "photos/race-finish.jpg");
  assert.deepEqual(d.meta.notes, []);
});

test("finding 4: static audit — the only runtime fetch in src/ is the bundled sample; no remote URLs, fonts or images", () => {
  const walk = (dir, acc = []) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      statSync(p).isDirectory() ? walk(p, acc) : acc.push(p);
    }
    return acc;
  };
  const files = walk(join(ROOT, "src")).filter((f) => /\.(js|html|css)$/.test(f));
  assert.ok(files.length >= 15);
  const NETWORK = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|drawImage|createImageBitmap)\b|new\s+Image\b|@import|url\(|<link[^>]+rel="(?:preconnect|dns-prefetch|preload|prefetch)"|<script[^>]+src="(?:https?:)?\/\//;
  const REMOTE = /https?:\/\/[^\s"'`)]+/g;
  const fetches = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    const rel = f.slice(ROOT.length + 1);
    for (const line of text.split("\n")) {
      if (/^\s*\/\//.test(line)) continue; // comments
      const m = NETWORK.exec(line);
      if (m) {
        assert.equal(rel, "src/app.js", `${rel}: network-capable API ${m[0]}`);
        assert.ok(/fetch\(SAMPLE_URL,/.test(line), `${rel}: only fetch(SAMPLE_URL) is allowed, got: ${line.trim()}`);
        fetches.push(line.trim());
      }
      for (const u of line.match(REMOTE) || []) {
        // The SVG favicon's XML namespace is an identifier, not a resource.
        assert.equal(u.replace(/'$/, ""), "http://www.w3.org/2000/svg", `${rel}: remote URL ${u}`);
      }
    }
  }
  assert.equal(fetches.length, 1, "exactly one fetch call, for the bundled sample");
  const app = readFileSync(join(ROOT, "src/app.js"), "utf8");
  assert.match(app, /const SAMPLE_URL = "sample\/marlando-2026\.json";/, "the fetched path is a same-origin constant");
  // user strings only ever reach the DOM through esc() or textContent; no raw interpolation of user-supplied URLs
  assert.ok(!/src="\$\{(?!esc\()/.test(app), "every src attribute is escaped");
});
