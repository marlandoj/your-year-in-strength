import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHevyCsv, looksLikeHevyCsv } from "../src/engine/hevy.js";
import { parseHevyDateTime } from "../src/engine/dates.js";
import { fixture } from "./helpers.mjs";

test("Hevy date format parses to a local ISO date-time", () => {
  assert.equal(parseHevyDateTime("3 Dec 2026, 17:22"), "2026-12-03T17:22:00");
  assert.equal(parseHevyDateTime("19 Jan 2026, 05:00"), "2026-01-19T05:00:00");
  assert.equal(parseHevyDateTime("5 Mar 2026, 5:02pm"), "2026-03-05T17:02:00");
  assert.equal(parseHevyDateTime("2026-03-05 17:02:00"), "2026-03-05T17:02:00");
  assert.equal(parseHevyDateTime("31 Feb 2026, 10:00"), null);
  assert.equal(parseHevyDateTime("garbage"), null);
});

test("header detection", () => {
  assert.equal(looksLikeHevyCsv(["title", "start_time", "end_time", "exercise_title", "set_index", "reps"]), true);
  assert.equal(looksLikeHevyCsv(["date", "steps"]), false);
});

test("set rows collapse into session summaries with the documented counting rules", () => {
  const { data, rowCount, skipped } = parseHevyCsv(fixture("hevy-mini.csv"));
  assert.equal(rowCount, 10);
  assert.equal(skipped, 0);
  assert.equal(data.strength.source, "hevy");
  const s = data.strength.sessions;
  assert.equal(s.length, 4, "one session per distinct (title,start_time), across years");
  assert.deepEqual(s.map((x) => x.start), ["2025-12-20T09:00:00", "2026-01-05T05:00:00", "2026-01-07T17:30:00", "2026-01-19T17:30:00"]);

  const upper = s[1];
  assert.equal(upper.title, "Upper A");
  assert.equal(upper.sets, 5, "warm-up and bodyweight/cardio rows all count as sets");
  assert.equal(upper.reps, 10 + 8 + 5 + 12);
  assert.equal(upper.volumeLbs, 95 * 10 + 135 * 8 + 155 * 5 + 15 * 12);
  const bench = upper.exercises.find((e) => e.name === "Bench Press (Barbell)");
  assert.equal(bench.sets, 3);
  assert.equal(bench.maxWeightLbs, 155);
  const stairs = upper.exercises.find((e) => e.name === "Stair Machine (Floors)");
  assert.equal(stairs.sets, 1);
  assert.equal(stairs.reps, 0);
  assert.equal(stairs.maxWeightLbs, null);

  const lower = s[2];
  assert.equal(lower.volumeLbs, 185 * 5 * 2 + 270.5 * 10, "fractional weights are kept exactly");
  assert.ok(!JSON.stringify(data).includes("set_index"), "no set-level rows leak into the model");
});

test("kg exports convert to lbs", () => {
  const csv = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe
"A","1 Feb 2026, 10:00","1 Feb 2026, 11:00","","Squat (Barbell)",,"",0,"normal",100,5,,,
`;
  const { data } = parseHevyCsv(csv);
  assert.equal(data.strength.sessions.length, 1);
  assert.equal(Math.round(data.strength.sessions[0].volumeLbs), Math.round(100 * 2.2046226218 * 5));
});

test("rows with unparseable dates are skipped, not fatal", () => {
  const csv = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe
"A","not a date","","","Squat (Barbell)",,"",0,"normal",100,5,,,
"A","2 Feb 2026, 10:00","2 Feb 2026, 11:00","","Squat (Barbell)",,"",0,"normal",100,5,,,
`;
  const { data, skipped } = parseHevyCsv(csv);
  assert.equal(skipped, 1);
  assert.equal(data.strength.sessions.length, 1);
});

test("non-Hevy CSV and empty input are rejected cleanly", () => {
  assert.throws(() => parseHevyCsv("date,steps\n2026-01-01,5"), /Not a Hevy export/);
  const { data } = parseHevyCsv("");
  assert.equal(data.strength.sessions.length, 0);
});
