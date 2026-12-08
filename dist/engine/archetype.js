// Archetype rule. Deterministic: same stats in, same archetype out.
// The first rule that matches wins; the order is the rule. Thresholds are
// exported so the README and the tests quote the same numbers.
//
//  1. THE RELENTLESS  strength sessions ≥ 100 AND longest weekly strength streak ≥ 40 weeks
//  2. THE LONG HAULER distance ≥ 1,000 km OR steps ≥ 2,500,000
//  3. THE BUILDER     strength volume ≥ 1,000,000 lbs
//  4. THE SURGER      best week ≥ 1.75 × median week, with at least 8 weeks of step data
//  5. THE REGULAR     tracked workouts + strength sessions ≥ 52 (one a week)
//  6. THE STARTER     anything else with data
//  0. NO SIGNAL       no data at all (the UI never reaches the card in this case)

export const THRESHOLDS = Object.freeze({
  relentlessSessions: 100,
  relentlessStreakWeeks: 40,
  longHaulKm: 1000,
  longHaulSteps: 2_500_000,
  builderVolumeLbs: 1_000_000,
  surgerRatio: 1.75,
  surgerMinWeeks: 8,
  regularSessions: 52,
});

// Each archetype carries its own palette (bg, ink, accent). The sample's
// archetype uses the dark plum-black + gold house palette.
export const ARCHETYPES = Object.freeze({
  relentless: {
    id: "relentless",
    name: "The Relentless",
    tagline: "Showed up every week. Then kept showing up.",
    palette: { bg: "#1a0b1e", bg2: "#2b1232", ink: "#f7f1e8", accent: "#f2c14e", muted: "#b9a6c4" },
  },
  longhauler: {
    id: "longhauler",
    name: "The Long Hauler",
    tagline: "Measured the year in kilometres.",
    palette: { bg: "#06182a", bg2: "#0d2b45", ink: "#eef7fb", accent: "#7fe3d8", muted: "#8fb3c7" },
  },
  builder: {
    id: "builder",
    name: "The Builder",
    tagline: "Moved serious weight, one set at a time.",
    palette: { bg: "#17181c", bg2: "#2a2c33", ink: "#f4f2ee", accent: "#ff8c42", muted: "#a3a6ad" },
  },
  surger: {
    id: "surger",
    name: "The Surger",
    tagline: "Quiet weeks, then one that went off.",
    palette: { bg: "#2a0a0e", bg2: "#4a1118", ink: "#fbeeea", accent: "#ff5e57", muted: "#c9939a" },
  },
  regular: {
    id: "regular",
    name: "The Regular",
    tagline: "A session a week, give or take. Habit built.",
    palette: { bg: "#0b1f14", bg2: "#153524", ink: "#eef8f0", accent: "#b7f26b", muted: "#8fb89a" },
  },
  starter: {
    id: "starter",
    name: "The Starter",
    tagline: "Every streak begins with a first week.",
    palette: { bg: "#101014", bg2: "#1e1e26", ink: "#f2f2f5", accent: "#9be7c4", muted: "#9a9aa8" },
  },
  none: {
    id: "none",
    name: "No Signal",
    tagline: "Nothing to read yet.",
    palette: { bg: "#101014", bg2: "#1e1e26", ink: "#f2f2f5", accent: "#9a9aa8", muted: "#9a9aa8" },
  },
});

export function computeArchetype(stats) {
  const T = THRESHOLDS;
  const s = stats.strength;
  const m = stats.motion;
  const p = stats.peak;
  const w = stats.work;
  const pick = (id, reason) => ({ ...ARCHETYPES[id], reason });

  if (!stats.hasAnyData) return pick("none", "No data loaded.");
  if (s.sessions >= T.relentlessSessions && s.longestStreakWeeks >= T.relentlessStreakWeeks) {
    return pick("relentless", `${s.sessions} strength sessions and a ${s.longestStreakWeeks}-week streak`);
  }
  if (m.distanceKm >= T.longHaulKm || m.steps >= T.longHaulSteps) {
    return pick("longhauler", `${m.distanceKm} km on foot`);
  }
  if (s.volumeLbs >= T.builderVolumeLbs) {
    return pick("builder", `${s.volumeLbs.toLocaleString("en-US")} lbs lifted`);
  }
  if (p.weeksRanked >= T.surgerMinWeeks && p.ratioToMedian != null && p.ratioToMedian >= T.surgerRatio) {
    return pick("surger", `best week ${p.ratioToMedian}× the median week`);
  }
  if (w.trackedSessions + s.sessions >= T.regularSessions) {
    return pick("regular", `${w.trackedSessions + s.sessions} sessions in the year`);
  }
  return pick("starter", "data loaded, streaks still ahead");
}
