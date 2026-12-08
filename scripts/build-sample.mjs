#!/usr/bin/env node
// Build-time sample generator.
//
// Reads the RAW seed files (never committed) and writes the DERIVED public
// sample `public/sample/marlando-2026.json` in the app's own format:
// weekly series, aggregate-only coverage spans, workout session summaries,
// strength session summaries (no set rows), the outdoors chapter and the race.
//
//   node scripts/build-sample.mjs [--seed <dir>] [--check]
//
// --seed   directory holding hevy-workouts.csv, metrics-weekly-2026.json,
//          workouts-2026.json (default: the repo root, which is where the
//          factory seed lands; all of those names are git-ignored).
// --check  do not write; exit 1 if the regenerated sample differs from the
//          committed one (determinism check used by verify.sh).
//
// Exits 0 with a notice (and writes nothing) when the raw seed is absent, so
// the committed sample is the source of truth on a clean clone.

import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseHevyCsv } from "../src/engine/hevy.js";
import { parseHealthJson } from "../src/engine/healthconnect.js";
import { emptyYearData, mergeYearData, sliceYear } from "../src/engine/model.js";
import { toSampleFormat } from "../src/engine/sample-format.js";
import { computeStats } from "../src/engine/stats.js";
import { fmtDate } from "../src/engine/dates.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const SEED = resolve(argVal("--seed") || process.env.SEED_DIR || ROOT);
const CHECK = args.includes("--check");
const OUT = join(ROOT, "public", "sample", "marlando-2026.json");
const YEAR = 2026;

const seedFiles = {
  hevy: join(SEED, "hevy-workouts.csv"),
  weekly: join(SEED, "metrics-weekly-2026.json"),
  workouts: join(SEED, "workouts-2026.json"),
  // The seed names are swapped relative to their content: "race-course.jpg" is
  // the finish-line photo of the runner, "race-finish.jpg" is the splits table.
  finishPhoto: join(SEED, "race-course.jpg"),
  splitsPhoto: join(SEED, "race-finish.jpg"),
};

const missing = ["hevy", "weekly", "workouts"].filter((k) => !existsSync(seedFiles[k]));
if (missing.length) {
  console.log(`[build-sample] raw seed not present in ${SEED} (missing ${missing.join(", ")}); keeping committed sample.`);
  process.exit(0);
}

const verified = JSON.parse(readFileSync(join(ROOT, "data", "verified-2026.json"), "utf8"));
const outdoors = JSON.parse(readFileSync(join(ROOT, "data", "outdoors-2026.json"), "utf8"));
const race = JSON.parse(readFileSync(join(ROOT, "data", "race-2026.json"), "utf8"));
const HC = verified.health_connect;

// ---- strength: Hevy CSV → session summaries (set rows never leave this process)
const hevy = parseHevyCsv(readFileSync(seedFiles.hevy, "utf8")).data;

// ---- activity: weekly rollups from the Dec 6 pull + verified best week + balancing span
const weekly = parseHealthJson(readFileSync(seedFiles.weekly, "utf8")).data;
const weeks = weekly.activity.weeks
  .filter((w) => w.weekStart.startsWith(`${YEAR}-`))
  .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
const bestWeek = weeks.find((w) => w.weekStart === HC.best_week_start);
if (!bestWeek) throw new Error(`weekly pull has no week ${HC.best_week_start}`);
if (bestWeek.steps !== HC.best_week_steps) {
  // The Dec 6 pull captured the race week before the backfill completed; the
  // verified full-week step count replaces it. Distance/kcal stay as pulled
  // (partial) and are flagged, so nothing is invented.
  bestWeek.steps = HC.best_week_steps;
  bestWeek.partialFields = ["distance_m", "active_kcal"];
}
const sumW = (f) => weeks.reduce((a, w) => a + f(w), 0);
const spanEnd = addDaysStr(weeks[0].weekStart, -1);
const span = {
  start: `${YEAR}-01-01`,
  end: spanEnd,
  steps: HC.total_steps - sumW((w) => w.steps),
  distanceM: Math.round(HC.total_distance_km * 1000 - sumW((w) => w.distanceM)),
  kcal: Math.round(HC.total_active_kcal - sumW((w) => w.kcal)),
  label: `Jan 1 – ${fmtDate(spanEnd)} aggregate (verified year totals minus the listed weeks; weekly detail for this stretch is not in the published sample)`,
};
if (span.steps < 0 || span.distanceM < 0) throw new Error("verified totals are smaller than the listed weeks");

// ---- workouts: Dec 6 pull sessions + the race + balancing count span
const wk = parseHealthJson(readFileSync(seedFiles.workouts, "utf8")).data;
const sessions = wk.workouts.sessions.filter((s) => s.start.startsWith(`${YEAR}-`)).sort((a, b) => (a.start < b.start ? -1 : 1));
sessions.push({
  start: race.start,
  end: race.end,
  type: "running",
  durationS: race.time_s,
  distanceM: Math.round(race.distance_km * 1000),
  kcal: 0,
  hrAvg: null,
  hrMax: null,
  source: "race-timing",
});
sessions.sort((a, b) => (a.start < b.start ? -1 : 1));
const wSpanEnd = addDaysStr(sessions[0].start.slice(0, 10), -1);
const workoutSpan = {
  start: HC.workout_range[0],
  end: wSpanEnd,
  count: HC.workout_sessions - sessions.length,
  label: `${fmtDate(HC.workout_range[0])} – ${fmtDate(wSpanEnd)}: ${HC.workout_sessions - sessions.length} tracked sessions (verified count minus the listed sessions; session detail for this stretch is not in the published sample)`,
};
if (workoutSpan.count < 0) throw new Error("verified workout count is smaller than the listed sessions");

// ---- assemble
const data = emptyYearData();
data.meta.title = "Marlando's 2026";
data.meta.subject = "Marlando";
data.meta.year = YEAR;
data.meta.generatedAt = verified.data_as_of;
data.meta.sources = [
  "Health Connect (Samsung Galaxy Z Fold 7): weekly step/distance/energy rollups Jan 1 – Dec 6 2026",
  "Health Connect workout sessions (autumn sync window listed individually; earlier sessions as a count)",
  "Hevy export, 2026 slice: 155 sessions summarised per session (set rows not published)",
  "Outdoors chapter: own records, confirmed outings and leads labelled as such",
  "Hot Chocolate Run 15K official results, Dec 6 2026",
];
data.meta.notes = [
  "Derived sample generated at build time from the raw exports; raw files are not published.",
  `Weekly step detail is listed from ${weeks[0].weekStart}; Jan 1 – ${spanEnd} is carried as one aggregate span.`,
  `Week of ${HC.best_week_start}: steps are the verified full-week count; distance and energy are as synced on Dec 6 (partial).`,
];
data.activity.weeks = weeks;
data.activity.spans = [span];
data.workouts.sessions = sessions;
data.workouts.spans = [workoutSpan];
mergeYearData(data, sliceYear(hevy, YEAR));
data.outdoors.confirmed = outdoors.confirmed;
data.outdoors.leads = outdoors.leads;
data.race = {
  name: race.name,
  date: race.date,
  start: race.start,
  place: race.place,
  distanceKm: race.distance_km,
  distanceMi: race.distance_mi,
  timeS: race.time_s,
  paceSecPerMi: race.pace_sec_per_mi,
  splits: race.splits.map((s) => ({ label: s.label, distanceMi: s.distance_mi, timeS: s.time_s })),
  photo: race.photo,
  photoCredit: race.photo_credit,
};

const sample = toSampleFormat(data);
const json = JSON.stringify(sample, null, 1) + "\n";

// ---- self-check against the verified values before writing anything
const stats = computeStats(sliceYear(data, YEAR));
const checks = [
  ["steps", stats.motion.steps, HC.total_steps],
  ["distance km", stats.motion.distanceKm, HC.total_distance_km],
  ["best week", stats.peak.weekStart, HC.best_week_start],
  ["best week steps", stats.peak.steps, HC.best_week_steps],
  ["tracked workouts", stats.work.trackedSessions, HC.workout_sessions],
  ["hevy sessions", stats.strength.sessions, verified.hevy_2026.sessions],
  ["hevy sets", stats.strength.sets, verified.hevy_2026.sets],
  ["hevy reps", stats.strength.reps, verified.hevy_2026.reps],
  ["hevy volume", stats.strength.volumeLbs, verified.hevy_2026.volume_lbs],
  ["hevy streak", stats.strength.longestStreakWeeks, verified.hevy_2026.longest_weekly_streak],
];
let bad = 0;
for (const [name, got, want] of checks) {
  const ok = got === want;
  if (!ok) bad++;
  console.log(`[build-sample] ${ok ? "ok " : "BAD"} ${name}: ${got}${ok ? "" : ` (want ${want})`}`);
}
if (bad) {
  console.error(`[build-sample] ${bad} acceptance value(s) do not match; not writing.`);
  process.exit(1);
}

if (CHECK) {
  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (current !== json) {
    console.error(`[build-sample] committed sample differs from a fresh regeneration: ${OUT}`);
    process.exit(1);
  }
  console.log("[build-sample] committed sample matches regeneration.");
  process.exit(0);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, json);
console.log(`[build-sample] wrote ${OUT} (${json.length} bytes, ${sample.strength.sessions.length} strength sessions, ${sample.activity.weeks.length} weeks + ${sample.activity.spans.length} span)`);

const photos = join(ROOT, "public", "photos");
mkdirSync(photos, { recursive: true });
if (existsSync(seedFiles.finishPhoto)) copyFileSync(seedFiles.finishPhoto, join(photos, "race-finish.jpg"));
if (existsSync(seedFiles.splitsPhoto)) copyFileSync(seedFiles.splitsPhoto, join(photos, "race-splits.jpg"));

function addDaysStr(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}
