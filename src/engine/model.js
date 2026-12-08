// The normalised data model every loader produces and the stats engine consumes.
//
// YearData {
//   meta:     { title, subject, year, sources[], notes[], generatedAt }
//   activity: { weeks: WeekRollup[], days: DayRollup[], spans: ActivitySpan[] }
//   workouts: { sessions: WorkoutSession[], spans: CountSpan[] }
//   strength: { source, sessions: StrengthSession[] }
//   outdoors: { confirmed: Outing[], leads: Lead[] }
//   race:     Race | null
// }
//
// WeekRollup      { weekStart, steps, distanceM, kcal, partialFields? }
// DayRollup       { date, steps, distanceM, kcal }
// ActivitySpan    { start, end, steps, distanceM, kcal, label }   aggregate-only coverage
// CountSpan       { start, end, count, label }                     aggregate-only coverage
// WorkoutSession  { start, end, type, durationS, distanceM, kcal, hrAvg, hrMax, source }
// StrengthSession { start, end, title, sets, reps, volumeLbs, exercises: [{name, sets, reps, volumeLbs, maxWeightLbs}] }
// Outing          { date, place, activity, note }
// Lead            { date, place, activity, note }
// Race            { name, date, start, place, distanceKm, distanceMi, timeS, paceSecPerMi, splits:[{label, distanceMi, timeS}], photo }

export function emptyYearData() {
  return {
    meta: { title: "", subject: "", year: null, sources: [], notes: [], generatedAt: null },
    activity: { weeks: [], days: [], spans: [] },
    workouts: { sessions: [], spans: [] },
    strength: { source: null, sessions: [] },
    outdoors: { confirmed: [], leads: [] },
    race: null,
  };
}

export function isEmptyYearData(d) {
  if (!d) return true;
  return (
    d.activity.weeks.length === 0 &&
    d.activity.days.length === 0 &&
    d.activity.spans.length === 0 &&
    d.workouts.sessions.length === 0 &&
    d.workouts.spans.length === 0 &&
    d.strength.sessions.length === 0 &&
    d.outdoors.confirmed.length === 0 &&
    d.outdoors.leads.length === 0 &&
    !d.race
  );
}

// Merge b into a (a mutated and returned). Lists concatenate; scalar meta from b
// fills gaps in a.
export function mergeYearData(a, b) {
  if (!b) return a;
  for (const k of ["title", "subject", "generatedAt"]) if (!a.meta[k] && b.meta[k]) a.meta[k] = b.meta[k];
  if (a.meta.year == null && b.meta.year != null) a.meta.year = b.meta.year;
  a.meta.sources.push(...b.meta.sources.filter((s) => !a.meta.sources.includes(s)));
  a.meta.notes.push(...b.meta.notes.filter((s) => !a.meta.notes.includes(s)));
  a.activity.weeks.push(...b.activity.weeks);
  a.activity.days.push(...b.activity.days);
  a.activity.spans.push(...b.activity.spans);
  a.workouts.sessions.push(...b.workouts.sessions);
  a.workouts.spans.push(...b.workouts.spans);
  if (b.strength.sessions.length) {
    a.strength.source = a.strength.source || b.strength.source;
    a.strength.sessions.push(...b.strength.sessions);
  }
  a.outdoors.confirmed.push(...b.outdoors.confirmed);
  a.outdoors.leads.push(...b.outdoors.leads);
  if (!a.race && b.race) a.race = b.race;
  return a;
}

// Every calendar year that has at least one dated record.
export function yearsPresent(d) {
  const years = new Set();
  const add = (s) => {
    const m = /^(\d{4})/.exec(s || "");
    if (m) years.add(+m[1]);
  };
  d.activity.weeks.forEach((w) => add(w.weekStart));
  d.activity.days.forEach((x) => add(x.date));
  d.activity.spans.forEach((s) => {
    add(s.start);
    add(s.end);
  });
  d.workouts.sessions.forEach((s) => add(s.start));
  d.workouts.spans.forEach((s) => {
    add(s.start);
    add(s.end);
  });
  d.strength.sessions.forEach((s) => add(s.start));
  d.outdoors.confirmed.forEach((o) => add(o.date));
  d.outdoors.leads.forEach((o) => add(o.date));
  if (d.race) add(d.race.date);
  return [...years].sort((a, b) => a - b);
}

// Keep only the records that fall inside the given calendar year. Weekly
// rollups are assigned to the year of their Monday. Spans must sit inside the
// year entirely, otherwise they are dropped with a note (we cannot split an
// aggregate honestly).
export function sliceYear(d, year) {
  const inYear = (s) => typeof s === "string" && s.startsWith(String(year) + "-");
  const out = emptyYearData();
  out.meta = { ...d.meta, sources: [...d.meta.sources], notes: [...d.meta.notes], year };
  out.activity.weeks = d.activity.weeks.filter((w) => inYear(w.weekStart));
  out.activity.days = d.activity.days.filter((x) => inYear(x.date));
  for (const s of d.activity.spans) {
    if (inYear(s.start) && inYear(s.end)) out.activity.spans.push(s);
    else out.meta.notes.push(`Dropped activity span ${s.start}→${s.end}: not inside ${year}.`);
  }
  out.workouts.sessions = d.workouts.sessions.filter((s) => inYear(s.start));
  for (const s of d.workouts.spans) {
    if (inYear(s.start) && inYear(s.end)) out.workouts.spans.push(s);
    else out.meta.notes.push(`Dropped workout span ${s.start}→${s.end}: not inside ${year}.`);
  }
  out.strength.source = d.strength.source;
  out.strength.sessions = d.strength.sessions.filter((s) => inYear(s.start));
  out.outdoors.confirmed = d.outdoors.confirmed.filter((o) => inYear(o.date));
  out.outdoors.leads = d.outdoors.leads.filter((o) => inYear(o.date));
  out.race = d.race && inYear(d.race.date) ? d.race : null;
  return out;
}
