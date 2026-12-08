import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHealthJson, parseStepsCsv, normaliseType } from "../src/engine/healthconnect.js";
import { fixture } from "./helpers.mjs";

test("weekly rollup JSON → weeks", () => {
  const { data, counts } = parseHealthJson(fixture("hc-weekly-mini.json"));
  assert.equal(counts.weeks, 3);
  assert.equal(data.activity.weeks[1].weekStart, "2026-09-28");
  assert.equal(data.activity.weeks[1].steps, 101361);
  assert.equal(data.activity.weeks[1].distanceM, 30385.68);
});

test("workout JSON → sessions with normalised types", () => {
  const { data, counts } = parseHealthJson(fixture("hc-workouts-mini.json"));
  assert.equal(counts.workouts, 4);
  const hike = data.workouts.sessions.find((s) => s.start.startsWith("2026-11-15"));
  assert.equal(hike.type, "hiking");
  assert.equal(hike.durationS, 3600);
  assert.equal(hike.distanceM, 8000);
  const other = data.workouts.sessions.find((s) => s.start.startsWith("2026-09-24"));
  assert.equal(other.type, "other");
  assert.equal(other.hrMax, null);
});

test("daily records and bare arrays are accepted", () => {
  const { data, counts } = parseHealthJson('[{"date":"2026-05-01","steps":1200,"distance_km":0.9},{"day":"2026-05-02","step_count":3000}]');
  assert.equal(counts.days, 2);
  assert.equal(data.activity.days[0].distanceM, 900);
});

test("invalid JSON and JSON without records are reported", () => {
  assert.throws(() => parseHealthJson("{not json"), /Not valid JSON/);
  const { counts } = parseHealthJson('{"hello":"world"}');
  assert.equal(counts.weeks + counts.days + counts.workouts, 0);
});

test("Samsung Health step_daily_trend CSV: metadata line skipped, one row per day (largest source wins)", () => {
  const { data, counts } = parseStepsCsv(fixture("samsung-steps-mini.csv"));
  assert.equal(counts.days, 3);
  assert.deepEqual(data.activity.days.map((d) => [d.date, d.steps]), [["2026-03-02", 8421], ["2026-03-03", 12000], ["2026-03-09", 3000]]);
  assert.equal(data.activity.days[0].distanceM, 6100.5);
});

test("generic date,steps CSV", () => {
  const { data } = parseStepsCsv("date,steps,distance_km\n2026-01-01,5000,3.5\n2026-01-02,bad,1\n");
  assert.equal(data.activity.days.length, 1);
  assert.equal(data.activity.days[0].distanceM, 3500);
});

test("type normalisation", () => {
  assert.equal(normaliseType("EXERCISE_TYPE_HIKING"), "hiking");
  assert.equal(normaliseType("Running"), "running");
  assert.equal(normaliseType("stand_up_paddleboarding"), "paddling");
  assert.equal(normaliseType(null), "other");
});
