// Hevy CSV export loader.
//
// Hevy exports one row per set with the columns:
//   title,start_time,end_time,description,exercise_title,superset_id,
//   exercise_notes,set_index,set_type,weight_lbs|weight_kg,reps,distance_miles|distance_km,
//   duration_seconds,rpe
//
// Counting rules (these reproduce the verified 2026 acceptance values):
//   session  = one distinct (title, start_time) pair
//   sets     = every row, warm-up sets included
//   reps     = Σ reps over rows that carry a reps value
//   volume   = Σ weight × reps over rows carrying both (lbs; kg exports are converted)
//   heaviest = max weight seen per exercise
// Set-level rows never leave this function: the output is session summaries only.

import { parseCsvObjects } from "./csv.js";
import { emptyYearData } from "./model.js";
import { parseHevyDateTime } from "./dates.js";

const KG_TO_LBS = 2.2046226218;

export function looksLikeHevyCsv(header) {
  const h = header.map((x) => x.toLowerCase());
  return h.includes("exercise_title") && h.includes("start_time") && (h.includes("set_index") || h.includes("reps"));
}

export function parseHevyCsv(text) {
  const { header, rows } = parseCsvObjects(text);
  const data = emptyYearData();
  if (!header.length) return { data, rowCount: 0, skipped: 0 };
  if (!looksLikeHevyCsv(header)) {
    throw new Error("Not a Hevy export: expected columns exercise_title, start_time, set_index, reps.");
  }
  const weightCol = header.find((h) => /^weight_(lbs|kg)$/i.test(h)) || "weight_lbs";
  const weightFactor = /kg$/i.test(weightCol) ? KG_TO_LBS : 1;

  const sessions = new Map();
  let skipped = 0;
  for (const r of rows) {
    const start = parseHevyDateTime(r.start_time);
    if (!start) {
      skipped++;
      continue;
    }
    const key = `${r.title}\u0000${start}`;
    let s = sessions.get(key);
    if (!s) {
      s = {
        start,
        end: parseHevyDateTime(r.end_time) || start,
        title: r.title || "Workout",
        sets: 0,
        reps: 0,
        volumeLbs: 0,
        exercises: new Map(),
      };
      sessions.set(key, s);
    }
    const weightRaw = r[weightCol];
    const weight = weightRaw === "" || weightRaw == null ? null : Number(weightRaw) * weightFactor;
    const reps = r.reps === "" || r.reps == null ? null : Number(r.reps);
    const name = r.exercise_title || "Exercise";
    let ex = s.exercises.get(name);
    if (!ex) {
      ex = { name, sets: 0, reps: 0, volumeLbs: 0, maxWeightLbs: null };
      s.exercises.set(name, ex);
    }
    s.sets++;
    ex.sets++;
    if (reps != null && Number.isFinite(reps)) {
      s.reps += reps;
      ex.reps += reps;
      if (weight != null && Number.isFinite(weight)) {
        const v = weight * reps;
        s.volumeLbs += v;
        ex.volumeLbs += v;
      }
    }
    if (weight != null && Number.isFinite(weight)) {
      ex.maxWeightLbs = ex.maxWeightLbs == null ? weight : Math.max(ex.maxWeightLbs, weight);
    }
  }

  data.strength.source = "hevy";
  data.strength.sessions = [...sessions.values()]
    .map((s) => ({
      start: s.start,
      end: s.end,
      title: s.title,
      sets: s.sets,
      reps: s.reps,
      volumeLbs: round1(s.volumeLbs),
      exercises: [...s.exercises.values()].map((e) => ({
        name: e.name,
        sets: e.sets,
        reps: e.reps,
        volumeLbs: round1(e.volumeLbs),
        maxWeightLbs: e.maxWeightLbs == null ? null : round1(e.maxWeightLbs),
      })),
    }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  data.meta.sources.push("Hevy CSV export");
  return { data, rowCount: rows.length, skipped };
}

function round1(x) {
  return Math.round(x * 10) / 10;
}
