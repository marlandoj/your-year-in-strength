// The stats engine. Pure function of a YearData (already sliced to one year).
// Everything the screens and the card show comes from here.

import { weekStartOf, addDays, daysBetween, monthKey, minutesBetween, dateOf, MONTH_LABELS } from "./dates.js";
import { OUTDOOR_TYPES } from "./healthconnect.js";
import { computeArchetype } from "./archetype.js";

const sum = (xs, f) => xs.reduce((a, x) => a + (f ? f(x) : x), 0);
const byStart = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);

function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Weekly series: explicit weekly rollups + daily records bucketed by Monday.
// If a week has both a rollup and days, the rollup wins (never double count).
function weeklySeries(activity) {
  const map = new Map();
  for (const w of activity.weeks) {
    const prev = map.get(w.weekStart);
    if (prev) {
      prev.steps += w.steps;
      prev.distanceM += w.distanceM;
      prev.kcal += w.kcal;
    } else map.set(w.weekStart, { weekStart: w.weekStart, steps: w.steps, distanceM: w.distanceM, kcal: w.kcal, fromDays: false });
  }
  const dayBuckets = new Map();
  for (const d of activity.days) {
    const ws = weekStartOf(d.date);
    if (map.has(ws) && !map.get(ws).fromDays) continue;
    let b = dayBuckets.get(ws);
    if (!b) {
      b = { weekStart: ws, steps: 0, distanceM: 0, kcal: 0, fromDays: true, days: 0 };
      dayBuckets.set(ws, b);
    }
    b.steps += d.steps;
    b.distanceM += d.distanceM;
    b.kcal += d.kcal;
    b.days++;
  }
  for (const [k, v] of dayBuckets) if (!map.has(k)) map.set(k, v);
  return [...map.values()].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

function coverageOf(data, weeks) {
  let start = null, end = null;
  const touch = (s) => {
    const d = dateOf(s);
    if (!d) return;
    if (!start || d < start) start = d;
    if (!end || d > end) end = d;
  };
  weeks.forEach((w) => {
    touch(w.weekStart);
    touch(addDays(w.weekStart, 6));
  });
  data.activity.spans.forEach((s) => {
    touch(s.start);
    touch(s.end);
  });
  data.workouts.sessions.forEach((s) => touch(s.start));
  data.workouts.spans.forEach((s) => {
    touch(s.start);
    touch(s.end);
  });
  data.strength.sessions.forEach((s) => touch(s.start));
  data.outdoors.confirmed.forEach((o) => touch(o.date));
  if (data.race) touch(data.race.date);
  if (!start) return { start: null, end: null, days: 0, partial: true, label: "no dated records" };
  const year = data.meta.year;
  // Clamp to the year (weekly rollups can spill a few days past Dec 31).
  if (year) {
    const y0 = `${year}-01-01`, y1 = `${year}-12-31`;
    if (start < y0) start = y0;
    if (end > y1) end = y1;
  }
  const days = daysBetween(start, end);
  return { start, end, days, partial: days < 300, label: `${start} → ${end}` };
}

export function computeStats(data) {
  const year = data.meta.year;
  const weeks = weeklySeries(data.activity);
  const spans = data.activity.spans;

  // ---- S1 motion ----------------------------------------------------------
  const stepsWeeks = sum(weeks, (w) => w.steps);
  const steps = stepsWeeks + sum(spans, (s) => s.steps);
  const distanceM = sum(weeks, (w) => w.distanceM) + sum(spans, (s) => s.distanceM);
  const kcal = sum(weeks, (w) => w.kcal) + sum(spans, (s) => s.kcal);
  const spanWeeks = sum(spans, (s) => daysBetween(s.start, s.end) / 7);
  const weeksCovered = weeks.length + spanWeeks;
  const daysCovered = weeks.length * 7 + sum(spans, (s) => daysBetween(s.start, s.end));
  const motion = {
    hasData: steps > 0 || distanceM > 0,
    // A steps-only source (date,steps CSV, step_count-only records) carries no
    // distance at all; the screens and the card must not print "0.0 km" for it.
    hasDistance: distanceM > 0,
    steps: Math.round(steps),
    distanceM: Math.round(distanceM),
    distanceKm: Math.round(distanceM / 100) / 10,
    distanceMi: Math.round((distanceM / 1609.344) * 10) / 10,
    kcal: Math.round(kcal),
    weeksCovered: Math.round(weeksCovered * 10) / 10,
    daysCovered,
    avgWeekSteps: weeksCovered ? Math.round(steps / weeksCovered) : 0,
    avgDaySteps: daysCovered ? Math.round(steps / daysCovered) : 0,
    weeklySeries: weeks.map((w) => ({ weekStart: w.weekStart, steps: w.steps, distanceM: w.distanceM })),
    spans: spans.map((s) => ({ start: s.start, end: s.end, steps: s.steps, distanceM: s.distanceM, label: s.label })),
  };

  // ---- S2 peak ------------------------------------------------------------
  const ranked = [...weeks].sort((a, b) => b.steps - a.steps || (a.weekStart < b.weekStart ? -1 : 1));
  const best = ranked[0] || null;
  const med = median(weeks.map((w) => w.steps));
  const peak = {
    hasData: !!best && best.steps > 0,
    weekStart: best ? best.weekStart : null,
    weekEnd: best ? addDays(best.weekStart, 6) : null,
    steps: best ? Math.round(best.steps) : 0,
    distanceM: best ? Math.round(best.distanceM) : 0,
    distanceKm: best ? Math.round(best.distanceM / 100) / 10 : 0,
    runnerUp: ranked[1] ? { weekStart: ranked[1].weekStart, steps: Math.round(ranked[1].steps) } : null,
    medianWeekSteps: Math.round(med),
    ratioToMedian: med > 0 && best ? Math.round((best.steps / med) * 100) / 100 : null,
    weeksRanked: weeks.length,
  };

  // ---- S3 work ------------------------------------------------------------
  const wsess = [...data.workouts.sessions].sort(byStart);
  const ssess = [...data.strength.sessions].sort(byStart);
  const listed = wsess.length;
  const spanCount = sum(data.workouts.spans, (s) => s.count);
  const trackedSessions = listed + spanCount;
  const activeSeconds = sum(wsess, (s) => s.durationS || 0);
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, label: MONTH_LABELS[i], count: 0 }));
  const monthlySource = ssess.length ? "strength" : wsess.length ? "workouts" : null;
  const monthlyBasis = monthlySource === "strength" ? ssess : wsess;
  for (const s of monthlyBasis) {
    const mk = monthKey(s.start);
    const slot = months.find((m) => m.month === mk);
    if (slot) slot.count++;
  }
  const busiest = months.reduce((a, m) => (m.count > (a ? a.count : -1) ? m : a), null);
  const typeCounts = {};
  for (const s of wsess) typeCounts[s.type] = (typeCounts[s.type] || 0) + 1;
  const work = {
    hasData: trackedSessions > 0 || ssess.length > 0,
    trackedSessions,
    listedSessions: listed,
    spanSessions: spanCount,
    strengthSessions: ssess.length,
    firstDate: wsess.length || data.workouts.spans.length ? minDate([...wsess.map((s) => s.start), ...data.workouts.spans.map((s) => s.start)]) : null,
    lastDate: wsess.length || data.workouts.spans.length ? maxDate([...wsess.map((s) => s.start), ...data.workouts.spans.map((s) => s.end)]) : null,
    activeHoursListed: Math.round((activeSeconds / 3600) * 10) / 10,
    monthly: months,
    monthlySource,
    busiestMonth: busiest && busiest.count > 0 ? busiest : null,
    typeCounts,
    spans: data.workouts.spans.map((s) => ({ start: s.start, end: s.end, count: s.count, label: s.label })),
  };

  // ---- S4 strength --------------------------------------------------------
  const sets = sum(ssess, (s) => s.sets);
  const reps = sum(ssess, (s) => s.reps);
  const volumeLbs = Math.round(sum(ssess, (s) => s.volumeLbs));
  const weekSet = new Set(ssess.map((s) => weekStartOf(s.start)));
  const weekList = [...weekSet].sort();
  let streak = weekList.length ? 1 : 0, bestStreak = streak;
  for (let i = 1; i < weekList.length; i++) {
    if (addDays(weekList[i - 1], 7) === weekList[i]) streak++;
    else streak = 1;
    if (streak > bestStreak) bestStreak = streak;
  }
  const heaviestMap = new Map();
  const exerciseSets = new Map();
  for (const s of ssess) {
    for (const e of s.exercises) {
      if (e.maxWeightLbs != null) {
        const prev = heaviestMap.get(e.name);
        if (prev == null || e.maxWeightLbs > prev) heaviestMap.set(e.name, e.maxWeightLbs);
      }
      exerciseSets.set(e.name, (exerciseSets.get(e.name) || 0) + e.sets);
    }
  }
  const heaviest = [...heaviestMap.entries()]
    .map(([name, lbs]) => ({ name, lbs }))
    .sort((a, b) => b.lbs - a.lbs || a.name.localeCompare(b.name))
    .slice(0, 6);
  const topExercises = [...exerciseSets.entries()]
    .map(([name, n]) => ({ name, sets: n }))
    .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name))
    .slice(0, 6);
  const durations = ssess.map((s) => minutesBetween(s.start, s.end)).filter((m) => m != null && m > 0 && m < 600);
  const strength = {
    hasData: ssess.length > 0,
    source: data.strength.source,
    sessions: ssess.length,
    sets,
    reps,
    volumeLbs,
    volumeTons: Math.round(volumeLbs / 2000),
    activeWeeks: weekSet.size,
    longestStreakWeeks: bestStreak,
    firstDate: ssess.length ? dateOf(ssess[0].start) : null,
    lastDate: ssess.length ? dateOf(ssess[ssess.length - 1].start) : null,
    heaviest,
    topExercises,
    avgSessionMin: durations.length ? Math.round(sum(durations) / durations.length) : null,
    monthly: months.map((m) => ({ ...m })), // filled below
  };
  if (monthlySource !== "strength") {
    for (const s of ssess) {
      const slot = strength.monthly.find((m) => m.month === monthKey(s.start));
      if (slot) slot.count++;
    }
  }

  // ---- S5 outdoors --------------------------------------------------------
  const outdoorWorkouts = wsess.filter((s) => OUTDOOR_TYPES.has(s.type));
  const confirmed = [...data.outdoors.confirmed]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((o) => {
      const onDay = wsess.filter((s) => dateOf(s.start) === o.date && (s.type === "walking" || OUTDOOR_TYPES.has(s.type)));
      const dist = sum(onDay, (s) => s.distanceM || 0);
      const mins = sum(onDay, (s) => (s.durationS || 0) / 60);
      const hr = onDay.map((s) => s.hrMax).filter((x) => x != null);
      return {
        ...o,
        tracked: onDay.length
          ? { sessions: onDay.length, distanceKm: Math.round(dist / 100) / 10, minutes: Math.round(mins), hrMax: hr.length ? Math.max(...hr) : null }
          : null,
      };
    });
  const leads = [...data.outdoors.leads].sort((a, b) => (a.date < b.date ? -1 : 1));
  const places = new Set(confirmed.map((o) => o.place));
  const outdoors = {
    hasData: confirmed.length > 0 || leads.length > 0 || outdoorWorkouts.length > 0,
    confirmed,
    leads,
    confirmedCount: confirmed.length,
    leadCount: leads.length,
    distinctPlaces: places.size,
    outdoorWorkouts: outdoorWorkouts.map((s) => ({ date: dateOf(s.start), type: s.type, distanceKm: Math.round((s.distanceM || 0) / 100) / 10, minutes: Math.round((s.durationS || 0) / 60) })),
    firstDate: confirmed.length ? confirmed[0].date : outdoorWorkouts.length ? dateOf(outdoorWorkouts[0].start) : null,
    lastDate: confirmed.length ? confirmed[confirmed.length - 1].date : outdoorWorkouts.length ? dateOf(outdoorWorkouts[outdoorWorkouts.length - 1].start) : null,
  };

  // ---- S6 closer ----------------------------------------------------------
  let closer;
  if (data.race) {
    const r = data.race;
    closer = {
      kind: "race",
      name: r.name,
      date: r.date,
      place: r.place,
      distanceKm: r.distanceKm,
      distanceMi: r.distanceMi,
      timeS: r.timeS,
      paceSecPerMi: r.paceSecPerMi ?? (r.distanceMi ? Math.round(r.timeS / r.distanceMi) : null),
      splits: r.splits,
      photo: r.photo,
      photoCredit: r.photoCredit,
    };
  } else {
    const all = [...wsess.map((s) => ({ ...s, kind: "workout" })), ...ssess.map((s) => ({ ...s, kind: "strength" }))].sort(byStart);
    const last = all[all.length - 1];
    closer = last
      ? {
          kind: "lastSession",
          date: dateOf(last.start),
          title: last.kind === "strength" ? last.title : prettyType(last.type),
          minutes: last.kind === "strength" ? minutesBetween(last.start, last.end) : Math.round((last.durationS || 0) / 60),
          distanceKm: last.kind === "workout" ? Math.round((last.distanceM || 0) / 100) / 10 : null,
          sets: last.kind === "strength" ? last.sets : null,
          volumeLbs: last.kind === "strength" ? Math.round(last.volumeLbs) : null,
        }
      : { kind: "none" };
  }

  const coverage = coverageOf(data, weeks);
  const stats = {
    year,
    subject: data.meta.subject || "",
    title: data.meta.title || "",
    sources: data.meta.sources,
    notes: data.meta.notes,
    coverage,
    motion,
    peak,
    work,
    strength,
    outdoors,
    closer,
    hasAnyData: motion.hasData || work.hasData || strength.hasData || outdoors.hasData || closer.kind !== "none",
  };
  stats.archetype = computeArchetype(stats);
  return stats;
}

export function prettyType(t) {
  if (!t) return "Workout";
  return t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function minDate(xs) {
  let m = null;
  for (const x of xs) {
    const d = dateOf(x);
    if (d && (!m || d < m)) m = d;
  }
  return m;
}
function maxDate(xs) {
  let m = null;
  for (const x of xs) {
    const d = dateOf(x);
    if (d && (!m || d > m)) m = d;
  }
  return m;
}
