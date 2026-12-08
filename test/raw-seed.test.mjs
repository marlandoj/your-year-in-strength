// Runs only where the raw Hevy export is present (the build workspace). On a
// clean clone it is skipped; the committed sample carries the same assertions
// in stats.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHevyCsv } from "../src/engine/hevy.js";
import { sliceYear } from "../src/engine/model.js";
import { computeStats } from "../src/engine/stats.js";
import { hasRawSeed, rawHevyPath, acceptance } from "./helpers.mjs";

test("raw Hevy export (when present) reproduces the verified 2026 slice", { skip: !hasRawSeed() && "raw seed not present" }, () => {
  const A = acceptance().hevy;
  const { data } = parseHevyCsv(readFileSync(rawHevyPath, "utf8"));
  const s = computeStats(sliceYear(data, 2026));
  assert.equal(s.strength.sessions, A.sessions);
  assert.equal(s.strength.sets, A.sets);
  assert.equal(s.strength.reps, A.reps);
  assert.equal(s.strength.volumeLbs, A.volume_lbs);
  assert.equal(s.strength.activeWeeks, A.active_weeks);
  assert.equal(s.strength.longestStreakWeeks, A.longest_weekly_streak);
  assert.equal(s.strength.firstDate, A.first);
  assert.equal(s.strength.lastDate, A.last);
});
