import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSampleFormat, toSampleFormat, FORMAT_ID } from "../src/engine/sample-format.js";
import { sampleText } from "./helpers.mjs";

test("loader round-trip: parse → serialise reproduces the committed sample byte for byte", () => {
  const text = sampleText();
  const json = JSON.parse(text);
  assert.equal(json.format, FORMAT_ID);
  const data = parseSampleFormat(json);
  const again = JSON.stringify(toSampleFormat(data), null, 1) + "\n";
  assert.equal(again, text);
});

test("the published sample carries summaries only: no set-level rows, no raw seed fields", () => {
  const text = sampleText();
  for (const needle of ['"set_index"', '"set_type"', '"superset_id"', '"exercise_notes"', '"rpe"', '"record_count"', '"coverage"']) {
    assert.ok(!text.includes(needle), `sample must not contain ${needle}`);
  }
  const json = JSON.parse(text);
  assert.equal(json.strength.sessions.length, 155);
  assert.ok(json.strength.sessions.every((s) => Array.isArray(s.exercises) && s.exercises.every((e) => !("sets_detail" in e) && typeof e.sets === "number")));
  assert.equal(json.activity.spans.length, 1, "one aggregate-only span for Jan 1 – Sep 20");
  assert.equal(json.activity.spans[0].start, "2026-01-01");
  assert.equal(json.activity.spans[0].end, "2026-09-20");
});

test("invalid dates in the format are rejected with a clear message", () => {
  assert.throws(() => parseSampleFormat({ format: FORMAT_ID, activity: { weeks: [{ week_start: "2026-13-01", steps: 1 }] } }), /Invalid date/);
  assert.throws(() => parseSampleFormat({ format: "other" }), /Not a/);
});
