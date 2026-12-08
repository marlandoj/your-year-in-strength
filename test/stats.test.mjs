import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFiles } from "../src/engine/loader.js";
import { computeStats } from "../src/engine/stats.js";
import { emptyYearData } from "../src/engine/model.js";
import { fixtureFile, sampleFile, acceptance } from "./helpers.mjs";

function sampleStats() {
  const r = loadFiles([sampleFile()]);
  assert.equal(r.empty, false);
  return computeStats(r.data);
}

test("ACCEPTANCE: engine output on the bundled sample equals the verified 2026 values", () => {
  const A = acceptance();
  const s = sampleStats();
  assert.equal(s.year, A.year);
  assert.equal(s.motion.steps, A.steps, "total steps");
  assert.equal(s.motion.distanceKm, A.distance_km, "distance km");
  assert.equal(s.peak.weekStart, A.best_week_start, "best week");
  assert.equal(s.peak.steps, A.best_week_steps, "best week steps");
  assert.equal(s.peak.runnerUp.weekStart, A.runner_up_week_start);
  assert.equal(s.peak.runnerUp.steps, A.runner_up_week_steps);
  assert.equal(s.work.trackedSessions, A.tracked_workouts, "tracked workouts");
  assert.equal(s.strength.sessions, A.hevy.sessions, "hevy sessions");
  assert.equal(s.strength.firstDate, A.hevy.first);
  assert.equal(s.strength.lastDate, A.hevy.last);
  assert.equal(s.strength.sets, A.hevy.sets, "hevy sets");
  assert.equal(s.strength.reps, A.hevy.reps, "hevy reps");
  assert.equal(s.strength.volumeLbs, A.hevy.volume_lbs, "hevy volume lbs");
  assert.equal(s.strength.volumeTons, A.hevy.volume_tons);
  assert.equal(s.strength.activeWeeks, A.hevy.active_weeks);
  assert.equal(s.strength.longestStreakWeeks, A.hevy.longest_weekly_streak);
  assert.deepEqual(s.strength.heaviest.slice(0, A.hevy.heaviest.length).map((h) => [h.name, h.lbs]), A.hevy.heaviest);
  assert.equal(s.closer.kind, "race");
  assert.equal(s.closer.name, A.race.name);
  assert.equal(s.closer.date, A.race.date);
  assert.equal(s.closer.timeS, A.race.time_s);
  assert.equal(s.closer.paceSecPerMi, A.race.pace_sec_per_mi);
  assert.equal(s.archetype.id, A.archetype);
});

test("sample: coverage, outdoors evidence and monthly rhythm are computed, not asserted", () => {
  const s = sampleStats();
  assert.equal(s.coverage.start, "2026-01-01");
  assert.equal(s.coverage.end, "2026-12-06");
  assert.equal(s.coverage.partial, false);
  assert.equal(s.outdoors.confirmedCount, 2);
  assert.equal(s.outdoors.leadCount, 4);
  const southMountain = s.outdoors.confirmed.find((o) => o.date === "2026-10-04");
  assert.ok(southMountain.tracked, "Oct 4 hike is cross-referenced with that day's tracked walks");
  assert.equal(southMountain.tracked.hrMax, 178);
  assert.equal(s.work.monthlySource, "strength");
  assert.equal(s.work.monthly.length, 12);
  assert.equal(s.work.monthly.reduce((a, m) => a + m.count, 0), 155);
  assert.equal(s.work.busiestMonth.month, "2026-01");
  assert.equal(s.work.busiestMonth.count, 25);
});

test("empty model: every chapter reports hasData=false and nothing throws", () => {
  const d = emptyYearData();
  d.meta.year = 2026;
  const s = computeStats(d);
  assert.equal(s.hasAnyData, false);
  assert.equal(s.motion.hasData, false);
  assert.equal(s.peak.hasData, false);
  assert.equal(s.work.hasData, false);
  assert.equal(s.strength.hasData, false);
  assert.equal(s.outdoors.hasData, false);
  assert.equal(s.closer.kind, "none");
  assert.equal(s.archetype.id, "none");
  assert.equal(s.motion.steps, 0);
  assert.equal(s.coverage.start, null);
});

test("partial year (autumn only): totals cover only what is present, coverage flagged", () => {
  const r = loadFiles([fixtureFile("hc-weekly-mini.json")]);
  const s = computeStats(r.data);
  assert.equal(s.motion.steps, 37613 + 101361 + 55503);
  assert.equal(s.motion.distanceKm, 49.6);
  assert.equal(s.motion.weeksCovered, 3);
  assert.equal(s.coverage.start, "2026-09-21");
  assert.equal(s.coverage.end, "2026-10-11");
  assert.equal(s.coverage.partial, true);
  assert.equal(s.peak.weekStart, "2026-09-28");
  assert.equal(s.peak.steps, 101361);
  assert.equal(s.strength.hasData, false);
  assert.equal(s.work.hasData, false);
  assert.equal(s.closer.kind, "none");
  assert.equal(s.archetype.id, "starter", "too little data for any stronger archetype");
});

test("strength-only file: motion/peak absent, strength chapter present, closer is the last session", () => {
  const r = loadFiles([fixtureFile("hevy-mini.csv")]);
  const s = computeStats(r.data);
  assert.equal(s.motion.hasData, false);
  assert.equal(s.peak.hasData, false);
  assert.equal(s.strength.sessions, 3);
  assert.equal(s.strength.sets, 9);
  assert.equal(s.strength.longestStreakWeeks, 1, "weeks Jan 5 and Jan 19 are not consecutive");
  assert.equal(s.strength.heaviest[0].name, "Leg Press (Machine)");
  assert.equal(s.work.monthlySource, "strength");
  assert.equal(s.closer.kind, "lastSession");
  assert.equal(s.closer.date, "2026-01-19");
  assert.equal(s.closer.sets, 1);
});

test("daily records bucket into Monday-start weeks; a weekly rollup for the same week wins", () => {
  const r = loadFiles([fixtureFile("samsung-steps-mini.csv")]);
  const s = computeStats(r.data);
  // Mar 2 (Mon) + Mar 3 (Tue) share a week; Mar 9 is the next Monday.
  assert.deepEqual(s.motion.weeklySeries.map((w) => [w.weekStart, w.steps]), [["2026-03-02", 20421], ["2026-03-09", 3000]]);
  r.data.activity.weeks.push({ weekStart: "2026-03-02", steps: 50000, distanceM: 0, kcal: 0 });
  const s2 = computeStats(r.data);
  assert.equal(s2.motion.steps, 53000);
});
