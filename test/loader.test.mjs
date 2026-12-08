import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFiles, parseFileText, LoadError } from "../src/engine/loader.js";
import { computeStats } from "../src/engine/stats.js";
import { fixtureFile, sampleFile } from "./helpers.mjs";

test("empty file: graceful error, empty result, no throw", () => {
  const r = loadFiles([{ name: "empty.csv", text: "" }]);
  assert.equal(r.empty, true);
  assert.equal(r.year, null);
  assert.deepEqual(r.years, []);
  assert.match(r.errors[0], /is empty/);
  // stats on the (empty) model must not crash either
  const s = computeStats({ ...r.data, meta: { ...r.data.meta, year: 2026 } });
  assert.equal(s.hasAnyData, false);
  assert.equal(s.archetype.id, "none");
});

test("whitespace-only, unknown text, and bad JSON are all graceful", () => {
  const r = loadFiles([
    { name: "blank.txt", text: "   \n  " },
    { name: "notes.txt", text: "just some words" },
    { name: "broken.json", text: "{\"records\": [" },
    { name: "nothing.json", text: "{\"records\": []}" },
  ]);
  assert.equal(r.empty, true);
  assert.equal(r.errors.length, 4);
  assert.throws(() => parseFileText("x", "nope"), LoadError);
});

test("multiple files merge and the latest year is chosen by default", () => {
  const r = loadFiles([fixtureFile("hevy-mini.csv"), fixtureFile("hc-weekly-mini.json"), fixtureFile("hc-workouts-mini.json"), fixtureFile("samsung-steps-mini.csv")]);
  assert.equal(r.empty, false);
  assert.deepEqual(r.years, [2025, 2026]);
  assert.equal(r.year, 2026);
  assert.equal(r.errors.length, 0);
  assert.deepEqual(r.loaded.map((f) => f.kind), ["hevy-csv", "health-json", "health-json", "steps-csv"]);
  assert.equal(r.data.strength.sessions.length, 3, "2025 session sliced away");
  assert.equal(r.data.activity.weeks.length, 3);
  assert.equal(r.data.activity.days.length, 3);
  assert.equal(r.data.workouts.sessions.length, 4);
});

test("an explicit year selects that year's slice", () => {
  const r = loadFiles([fixtureFile("hevy-mini.csv")], { year: 2025 });
  assert.equal(r.year, 2025);
  assert.equal(r.data.strength.sessions.length, 1);
});

test("a good file next to a bad one still loads", () => {
  const r = loadFiles([{ name: "bad.csv", text: "a,b\n1,2" }, fixtureFile("hc-weekly-mini.json")]);
  assert.equal(r.empty, false);
  assert.equal(r.errors.length, 1);
  assert.equal(r.loaded.length, 1);
});

test("the bundled sample loads as the app's own format and reports its year", () => {
  const r = loadFiles([sampleFile()]);
  assert.equal(r.empty, false);
  assert.equal(r.year, 2026);
  assert.equal(r.loaded[0].kind, "year-in-strength");
  assert.equal(r.data.meta.subject, "Marlando");
});
