import { test } from "node:test";
import assert from "node:assert/strict";
import { computeArchetype, THRESHOLDS as T, ARCHETYPES } from "../src/engine/archetype.js";

const base = (over = {}) => ({
  hasAnyData: true,
  strength: { sessions: 0, longestStreakWeeks: 0, volumeLbs: 0 },
  motion: { steps: 0, distanceKm: 0 },
  peak: { weeksRanked: 0, ratioToMedian: null },
  work: { trackedSessions: 0 },
  ...over,
});

test("rule order and thresholds", () => {
  assert.equal(computeArchetype(base({ hasAnyData: false })).id, "none");
  assert.equal(computeArchetype(base({ strength: { sessions: T.relentlessSessions, longestStreakWeeks: T.relentlessStreakWeeks, volumeLbs: 0 } })).id, "relentless");
  assert.equal(computeArchetype(base({ strength: { sessions: T.relentlessSessions, longestStreakWeeks: T.relentlessStreakWeeks - 1, volumeLbs: 0 } })).id, "regular", "streak too short → falls through to the session-count rule");
  assert.equal(computeArchetype(base({ strength: { sessions: 20, longestStreakWeeks: T.relentlessStreakWeeks, volumeLbs: 0 } })).id, "starter");
  assert.equal(computeArchetype(base({ motion: { steps: 0, distanceKm: T.longHaulKm } })).id, "longhauler");
  assert.equal(computeArchetype(base({ motion: { steps: T.longHaulSteps, distanceKm: 0 } })).id, "longhauler");
  assert.equal(computeArchetype(base({ strength: { sessions: 10, longestStreakWeeks: 2, volumeLbs: T.builderVolumeLbs } })).id, "builder");
  assert.equal(computeArchetype(base({ peak: { weeksRanked: T.surgerMinWeeks, ratioToMedian: T.surgerRatio } })).id, "surger");
  assert.equal(computeArchetype(base({ peak: { weeksRanked: T.surgerMinWeeks - 1, ratioToMedian: 9 } })).id, "starter", "needs enough weeks");
  assert.equal(computeArchetype(base({ work: { trackedSessions: 30 }, strength: { sessions: 22, longestStreakWeeks: 3, volumeLbs: 0 } })).id, "regular");
  assert.equal(computeArchetype(base({ work: { trackedSessions: 51 } })).id, "starter");
});

test("relentless beats long hauler when both apply (first match wins)", () => {
  const a = computeArchetype(base({ strength: { sessions: 200, longestStreakWeeks: 52, volumeLbs: 5e6 }, motion: { steps: 9e6, distanceKm: 3000 } }));
  assert.equal(a.id, "relentless");
  assert.ok(a.reason.includes("200 strength sessions"));
});

test("every archetype carries a full palette and the result is deterministic", () => {
  for (const a of Object.values(ARCHETYPES)) for (const k of ["bg", "bg2", "ink", "accent", "muted"]) assert.match(a.palette[k], /^#[0-9a-f]{6}$/i);
  const s = base({ strength: { sessions: 155, longestStreakWeeks: 48, volumeLbs: 3324178 } });
  assert.deepEqual(computeArchetype(s), computeArchetype(s));
});
