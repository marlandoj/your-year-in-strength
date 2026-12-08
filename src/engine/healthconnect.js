// Health Connect / Samsung Health style loaders.
//
// Supported shapes (detected from the content, not the file name):
//
//  JSON
//   • { records: [ { week_start, step_count, distance_walking_running_meters, active_energy_burned_kcal } ] }
//       → weekly rollups
//   • { records: [ { date | day, step_count | steps, distance_meters | distance_km, active_energy_burned_kcal | kcal } ] }
//       → daily rollups
//   • { records: [ { start_datetime, end_datetime, workout_type, active_duration_sec, distance_meters, energy_burned_kcal, hr_average_bpm, hr_max_bpm } ] }
//       → workout sessions
//   A bare JSON array is treated as `records`. Records of different kinds may be mixed.
//
//  CSV
//   • Samsung Health step_daily_trend: columns day_time (epoch ms), count, distance, calorie
//       (one metadata line may precede the header; rows are deduped per day by keeping the largest count)
//   • Generic daily: columns date, steps[, distance_m | distance_km][, kcal | calories]
//
// Every loader returns a YearData holding only what it found.

import { parseCsv } from "./csv.js";
import { emptyYearData } from "./model.js";
import { dateOf, parseLooseDateTime, isValidDate, dateFromEpochMs, minutesBetween } from "./dates.js";

const num = (v) => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function pick(obj, ...keys) {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  return undefined;
}

export function parseHealthJson(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error("Not valid JSON.");
  }
  return healthFromObject(json);
}

export function healthFromObject(json) {
  const data = emptyYearData();
  let records = Array.isArray(json) ? json : Array.isArray(json?.records) ? json.records : null;
  if (!records) {
    // Some exports nest by type: { steps: [...], workouts: [...] }
    if (json && typeof json === "object") {
      records = [];
      for (const v of Object.values(json)) if (Array.isArray(v)) records.push(...v);
    }
  }
  if (!records || !records.length) return { data, counts: { weeks: 0, days: 0, workouts: 0, ignored: 0 } };

  const counts = { weeks: 0, days: 0, workouts: 0, ignored: 0 };
  for (const r of records) {
    if (!r || typeof r !== "object") {
      counts.ignored++;
      continue;
    }
    const weekStart = pick(r, "week_start", "weekStart");
    const day = pick(r, "date", "day", "local_date");
    const steps = num(pick(r, "step_count", "steps", "count"));
    const startDt = pick(r, "start_datetime", "startTime", "start_time", "start");
    const endDt = pick(r, "end_datetime", "endTime", "end_time", "end");
    const wtype = pick(r, "workout_type", "exercise_type", "activityType", "type");

    if (weekStart && steps != null) {
      const ws = dateOf(String(weekStart));
      if (!ws || !isValidDate(ws)) {
        counts.ignored++;
        continue;
      }
      data.activity.weeks.push({
        weekStart: ws,
        steps,
        distanceM: num(pick(r, "distance_walking_running_meters", "distance_meters", "distance_m")) ?? 0,
        kcal: num(pick(r, "active_energy_burned_kcal", "active_kcal", "kcal")) ?? 0,
      });
      counts.weeks++;
      continue;
    }
    if (day && steps != null && !startDt) {
      const d = dateOf(String(day));
      if (!d || !isValidDate(d)) {
        counts.ignored++;
        continue;
      }
      const km = num(pick(r, "distance_km"));
      data.activity.days.push({
        date: d,
        steps,
        distanceM: num(pick(r, "distance_walking_running_meters", "distance_meters", "distance_m")) ?? (km != null ? km * 1000 : 0),
        kcal: num(pick(r, "active_energy_burned_kcal", "active_kcal", "kcal", "calorie")) ?? 0,
      });
      counts.days++;
      continue;
    }
    if (startDt && (wtype || endDt)) {
      const start = parseLooseDateTime(String(startDt));
      if (!start) {
        counts.ignored++;
        continue;
      }
      const end = endDt ? parseLooseDateTime(String(endDt)) : null;
      let durationS = num(pick(r, "active_duration_sec", "duration_seconds", "duration_s"));
      if (durationS == null && end) {
        const mins = minutesBetween(start, end);
        durationS = mins == null ? null : Math.round(mins * 60);
      }
      data.workouts.sessions.push({
        start,
        end: end || start,
        type: normaliseType(wtype),
        durationS: durationS ?? 0,
        distanceM: num(pick(r, "distance_meters", "distance_m")) ?? (num(pick(r, "distance_km")) ?? 0) * 1000,
        kcal: num(pick(r, "energy_burned_kcal", "active_energy_burned_kcal", "kcal")) ?? 0,
        hrAvg: num(pick(r, "hr_average_bpm", "hr_avg")),
        hrMax: num(pick(r, "hr_max_bpm", "hr_max")),
        source: "health-connect",
      });
      counts.workouts++;
      continue;
    }
    counts.ignored++;
  }
  if (counts.weeks) data.meta.sources.push("Health Connect weekly step rollups");
  if (counts.days) data.meta.sources.push("Daily step records");
  if (counts.workouts) data.meta.sources.push("Health Connect workout sessions");
  return { data, counts };
}

export function normaliseType(t) {
  if (t == null) return "other";
  const s = String(t).toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "");
  if (!s) return "other";
  if (/walk/.test(s)) return "walking";
  if (/hik/.test(s)) return "hiking";
  if (/run|jog/.test(s)) return "running";
  if (/bik|cycl/.test(s)) return "cycling";
  if (/swim/.test(s)) return "swimming";
  if (/paddl|kayak|row/.test(s)) return "paddling";
  if (/strength|weight|gym|lift|calisthen/.test(s)) return "strength";
  return s;
}

export const OUTDOOR_TYPES = new Set(["hiking", "running", "cycling", "paddling", "swimming"]);

// ---------------------------------------------------------------- CSV -------

export function looksLikeStepsCsv(header) {
  const h = header.map((x) => x.toLowerCase().trim());
  const hasDay = h.includes("day_time") || h.includes("date") || h.includes("day");
  const hasSteps = h.includes("count") || h.includes("steps") || h.includes("step_count");
  return hasDay && hasSteps;
}

export function parseStepsCsv(text) {
  const rows = parseCsv(text);
  const data = emptyYearData();
  if (!rows.length) return { data, counts: { days: 0, ignored: 0 } };
  // Samsung Health files start with a metadata line like
  // "com.samsung.shealth.step_daily_trend,8000,1" before the header.
  let headerIdx = rows.findIndex((r) => looksLikeStepsCsv(r));
  if (headerIdx < 0) throw new Error("Not a steps CSV: expected date/day_time and steps/count columns.");
  const header = rows[headerIdx].map((x) => x.toLowerCase().trim());
  const col = (name) => header.indexOf(name);
  const cDay = col("day_time") >= 0 ? col("day_time") : col("date") >= 0 ? col("date") : col("day");
  const cSteps = col("count") >= 0 ? col("count") : col("steps") >= 0 ? col("steps") : col("step_count");
  const cDistM = col("distance_m") >= 0 ? col("distance_m") : col("distance_meters") >= 0 ? col("distance_meters") : col("distance");
  const cDistKm = col("distance_km");
  const cKcal = col("kcal") >= 0 ? col("kcal") : col("calories") >= 0 ? col("calories") : col("calorie");
  const isEpoch = col("day_time") >= 0;

  const byDay = new Map();
  let ignored = 0;
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length === 1 && r[0].trim() === "") continue;
    const rawDay = r[cDay];
    const steps = num(r[cSteps]);
    if (rawDay == null || steps == null) {
      ignored++;
      continue;
    }
    let date;
    if (isEpoch) {
      const ms = num(rawDay);
      date = ms == null ? dateOf(String(rawDay)) : dateFromEpochMs(ms);
    } else {
      date = dateOf(String(rawDay));
    }
    if (!date || !isValidDate(date)) {
      ignored++;
      continue;
    }
    let distanceM = cDistM >= 0 ? num(r[cDistM]) : null;
    if (distanceM == null && cDistKm >= 0) {
      const km = num(r[cDistKm]);
      distanceM = km == null ? null : km * 1000;
    }
    const kcal = cKcal >= 0 ? num(r[cKcal]) : null;
    const rec = { date, steps, distanceM: distanceM ?? 0, kcal: kcal ?? 0 };
    const prev = byDay.get(date);
    // Samsung writes one row per source app per day; keep the largest count so
    // phone + watch sources are not summed twice.
    if (!prev || rec.steps > prev.steps) byDay.set(date, rec);
  }
  data.activity.days = [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (data.activity.days.length) data.meta.sources.push(isEpoch ? "Samsung Health daily steps CSV" : "Daily steps CSV");
  return { data, counts: { days: data.activity.days.length, ignored } };
}
