// The app's own derived data format ("year-in-strength/1").
//
// This is what the build-time sample generator writes and what a visitor can
// also hand-author. It carries aggregates, weekly/daily series and session-level
// summaries only. See README "Data formats" for the field list.

import { emptyYearData } from "./model.js";
import { dateOf, isValidDate, parseLooseDateTime } from "./dates.js";
import { normaliseType } from "./healthconnect.js";

export const FORMAT_ID = "year-in-strength/1";

export function looksLikeSampleFormat(json) {
  return !!json && typeof json === "object" && json.format === FORMAT_ID;
}

// The only field in any supported format that can name a resource to load is
// race.photo. A user-supplied file must never make the page fetch anything, so
// a photo is shown only when it names a bundled asset: a plain file name under
// photos/ with an image extension. No scheme, no host, no "..", no data: URI.
const BUNDLED_PHOTO = /^photos\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp)$/i;
export function isBundledAssetPath(p) {
  return typeof p === "string" && !p.includes("..") && BUNDLED_PHOTO.test(p);
}

const num = (v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const nnum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v, fallback = "") => (typeof v === "string" ? v : fallback);

function reqDate(v, what) {
  const d = dateOf(str(v));
  if (!d || !isValidDate(d)) throw new Error(`Invalid date for ${what}: ${JSON.stringify(v)}`);
  return d;
}

function reqDateTime(v, what) {
  const dt = parseLooseDateTime(str(v));
  if (!dt) throw new Error(`Invalid date-time for ${what}: ${JSON.stringify(v)}`);
  return dt;
}

export function parseSampleFormat(json) {
  if (!looksLikeSampleFormat(json)) throw new Error(`Not a ${FORMAT_ID} file.`);
  const d = emptyYearData();
  d.meta.title = str(json.title);
  d.meta.subject = str(json.subject);
  d.meta.year = Number.isInteger(json.year) ? json.year : null;
  d.meta.generatedAt = str(json.generated_at) || null;
  d.meta.sources = Array.isArray(json.sources) ? json.sources.filter((s) => typeof s === "string") : [];
  d.meta.notes = Array.isArray(json.notes) ? json.notes.filter((s) => typeof s === "string") : [];

  const act = json.activity || {};
  for (const w of act.weeks || []) {
    d.activity.weeks.push({
      weekStart: reqDate(w.week_start, "activity.weeks[].week_start"),
      steps: num(w.steps),
      distanceM: num(w.distance_m),
      kcal: num(w.active_kcal),
      partialFields: Array.isArray(w.partial_fields) ? w.partial_fields : undefined,
    });
  }
  for (const x of act.days || []) {
    d.activity.days.push({
      date: reqDate(x.date, "activity.days[].date"),
      steps: num(x.steps),
      distanceM: num(x.distance_m),
      kcal: num(x.active_kcal),
    });
  }
  for (const s of act.spans || []) {
    d.activity.spans.push({
      start: reqDate(s.start, "activity.spans[].start"),
      end: reqDate(s.end, "activity.spans[].end"),
      steps: num(s.steps),
      distanceM: num(s.distance_m),
      kcal: num(s.active_kcal),
      label: str(s.label),
    });
  }

  const wk = json.workouts || {};
  for (const s of wk.sessions || []) {
    const start = reqDateTime(s.start, "workouts.sessions[].start");
    d.workouts.sessions.push({
      start,
      end: s.end ? reqDateTime(s.end, "workouts.sessions[].end") : start,
      type: normaliseType(s.type),
      durationS: num(s.duration_s),
      distanceM: num(s.distance_m),
      kcal: num(s.kcal),
      hrAvg: nnum(s.hr_avg),
      hrMax: nnum(s.hr_max),
      source: str(s.source, "export"),
    });
  }
  for (const s of wk.spans || []) {
    d.workouts.spans.push({
      start: reqDate(s.start, "workouts.spans[].start"),
      end: reqDate(s.end, "workouts.spans[].end"),
      count: num(s.count),
      label: str(s.label),
    });
  }

  const st = json.strength || {};
  if (Array.isArray(st.sessions) && st.sessions.length) {
    d.strength.source = str(st.source, "strength");
    for (const s of st.sessions) {
      const start = reqDateTime(s.start, "strength.sessions[].start");
      d.strength.sessions.push({
        start,
        end: s.end ? reqDateTime(s.end, "strength.sessions[].end") : start,
        title: str(s.title, "Workout"),
        sets: num(s.sets),
        reps: num(s.reps),
        volumeLbs: num(s.volume_lbs),
        exercises: (s.exercises || []).map((e) => ({
          name: str(e.name, "Exercise"),
          sets: num(e.sets),
          reps: num(e.reps),
          volumeLbs: num(e.volume_lbs),
          maxWeightLbs: nnum(e.max_weight_lbs),
        })),
      });
    }
  }

  const od = json.outdoors || {};
  for (const o of od.confirmed || []) {
    d.outdoors.confirmed.push({
      date: reqDate(o.date, "outdoors.confirmed[].date"),
      place: str(o.place),
      activity: str(o.activity),
      note: str(o.note),
    });
  }
  for (const o of od.leads || []) {
    d.outdoors.leads.push({
      date: reqDate(o.date, "outdoors.leads[].date"),
      place: str(o.place),
      activity: str(o.activity),
      note: str(o.note),
    });
  }

  if (json.race && typeof json.race === "object") {
    const r = json.race;
    const photo = str(r.photo) || null;
    const photoOk = photo != null && isBundledAssetPath(photo);
    if (photo != null && !photoOk) {
      d.meta.notes.push(`Race photo omitted: ${JSON.stringify(photo.slice(0, 80))} is not a bundled asset. Only photos/ files shipped with the site are shown; nothing external is fetched.`);
    }
    d.race = {
      name: str(r.name, "Race"),
      date: reqDate(r.date, "race.date"),
      start: r.start ? reqDateTime(r.start, "race.start") : null,
      place: str(r.place),
      distanceKm: num(r.distance_km),
      distanceMi: num(r.distance_mi),
      timeS: num(r.time_s),
      paceSecPerMi: nnum(r.pace_sec_per_mi),
      splits: (r.splits || []).map((s) => ({ label: str(s.label), distanceMi: num(s.distance_mi), timeS: num(s.time_s) })),
      photo: photoOk ? photo : null,
      photoCredit: str(r.photo_credit) || null,
    };
  }
  return d;
}

// Inverse of parseSampleFormat: YearData → plain JSON in the published format.
export function toSampleFormat(d) {
  return {
    format: FORMAT_ID,
    title: d.meta.title,
    subject: d.meta.subject,
    year: d.meta.year,
    generated_at: d.meta.generatedAt,
    sources: d.meta.sources,
    notes: d.meta.notes,
    activity: {
      weeks: d.activity.weeks.map((w) => ({
        week_start: w.weekStart,
        steps: w.steps,
        distance_m: w.distanceM,
        active_kcal: w.kcal,
        ...(w.partialFields ? { partial_fields: w.partialFields } : {}),
      })),
      days: d.activity.days.map((x) => ({ date: x.date, steps: x.steps, distance_m: x.distanceM, active_kcal: x.kcal })),
      spans: d.activity.spans.map((s) => ({ start: s.start, end: s.end, steps: s.steps, distance_m: s.distanceM, active_kcal: s.kcal, label: s.label })),
    },
    workouts: {
      sessions: d.workouts.sessions.map((s) => ({
        start: s.start,
        end: s.end,
        type: s.type,
        duration_s: s.durationS,
        distance_m: s.distanceM,
        kcal: s.kcal,
        hr_avg: s.hrAvg,
        hr_max: s.hrMax,
        source: s.source,
      })),
      spans: d.workouts.spans.map((s) => ({ start: s.start, end: s.end, count: s.count, label: s.label })),
    },
    strength: {
      source: d.strength.source,
      sessions: d.strength.sessions.map((s) => ({
        start: s.start,
        end: s.end,
        title: s.title,
        sets: s.sets,
        reps: s.reps,
        volume_lbs: s.volumeLbs,
        exercises: s.exercises.map((e) => ({ name: e.name, sets: e.sets, reps: e.reps, volume_lbs: e.volumeLbs, max_weight_lbs: e.maxWeightLbs })),
      })),
    },
    outdoors: {
      confirmed: d.outdoors.confirmed.map((o) => ({ date: o.date, place: o.place, activity: o.activity, note: o.note })),
      leads: d.outdoors.leads.map((o) => ({ date: o.date, place: o.place, activity: o.activity, note: o.note })),
    },
    race: d.race
      ? {
          name: d.race.name,
          date: d.race.date,
          start: d.race.start,
          place: d.race.place,
          distance_km: d.race.distanceKm,
          distance_mi: d.race.distanceMi,
          time_s: d.race.timeS,
          pace_sec_per_mi: d.race.paceSecPerMi,
          splits: d.race.splits.map((s) => ({ label: s.label, distance_mi: s.distanceMi, time_s: s.timeS })),
          photo: d.race.photo,
          photo_credit: d.race.photoCredit,
        }
      : null,
  };
}
