// File loader: sniffs the content of each dropped file, routes it to the right
// parser and merges everything into one YearData. Never throws on bad input:
// problems come back as `errors` / `warnings` so the UI can show a message.

import { emptyYearData, mergeYearData, dedupeYearData, isEmptyYearData, yearsPresent, sliceYear } from "./model.js";
import { parseCsv } from "./csv.js";
import { parseHevyCsv, looksLikeHevyCsv } from "./hevy.js";
import { parseHealthJson, parseStepsCsv, looksLikeStepsCsv, healthFromObject } from "./healthconnect.js";
import { parseSampleFormat, looksLikeSampleFormat } from "./sample-format.js";

export class LoadError extends Error {}

// Parse one file's text. Returns { data, kind, detail } or throws LoadError.
export function parseFileText(name, text) {
  const trimmed = (text || "").replace(/^﻿/, "").trim();
  if (!trimmed) throw new LoadError(`${name || "File"} is empty.`);

  if (trimmed[0] === "{" || trimmed[0] === "[") {
    let json;
    try {
      json = JSON.parse(trimmed);
    } catch (e) {
      throw new LoadError(`${name || "File"} looks like JSON but could not be parsed.`);
    }
    if (looksLikeSampleFormat(json)) {
      try {
        return { data: parseSampleFormat(json), kind: "year-in-strength", detail: "derived sample format" };
      } catch (e) {
        throw new LoadError(`${name || "File"}: ${e.message}`);
      }
    }
    const { data, counts } = healthFromObject(json);
    const total = counts.weeks + counts.days + counts.workouts;
    if (!total) throw new LoadError(`${name || "File"}: no step, distance or workout records recognised.`);
    return { data, kind: "health-json", detail: `${counts.weeks} weekly, ${counts.days} daily, ${counts.workouts} workout records` };
  }

  // CSV: look at the first few rows to decide.
  const head = parseCsv(trimmed.split(/\r?\n/).slice(0, 5).join("\n"));
  const hevyHeader = head.find((r) => looksLikeHevyCsv(r));
  if (hevyHeader) {
    try {
      const { data, rowCount, skipped } = parseHevyCsv(trimmed);
      if (!data.strength.sessions.length) throw new LoadError(`${name || "File"}: Hevy export has no workout rows.`);
      return { data, kind: "hevy-csv", detail: `${rowCount} set rows → ${data.strength.sessions.length} sessions${skipped ? `, ${skipped} rows skipped` : ""}` };
    } catch (e) {
      if (e instanceof LoadError) throw e;
      throw new LoadError(`${name || "File"}: ${e.message}`);
    }
  }
  if (head.some((r) => looksLikeStepsCsv(r))) {
    const { data, counts } = parseStepsCsv(trimmed);
    if (!counts.days) throw new LoadError(`${name || "File"}: steps CSV has no readable rows.`);
    return { data, kind: "steps-csv", detail: `${counts.days} days` };
  }
  throw new LoadError(`${name || "File"}: format not recognised. Drop a Hevy CSV, a Health Connect / Samsung Health export, or a year-in-strength JSON.`);
}

// Load many files. files = [{ name, text }]. Returns:
// { data, year, years, loaded: [{name, kind, detail}], errors: [string], empty: bool,
//   duplicates: { weeks, days, workouts, strength, spans, outings, total } }
// Files are merged, then records that appear in more than one file are
// collapsed (dedupeYearData) BEFORE the year is sliced and stats are computed,
// so overlapping exports never count a session or a week twice.
export function loadFiles(files, { year = null } = {}) {
  const merged = emptyYearData();
  const loaded = [];
  const errors = [];
  for (const f of files) {
    try {
      const r = parseFileText(f.name, f.text);
      mergeYearData(merged, r.data);
      loaded.push({ name: f.name, kind: r.kind, detail: r.detail });
    } catch (e) {
      errors.push(e instanceof LoadError ? e.message : `${f.name || "File"}: ${e.message}`);
    }
  }
  const duplicates = dedupeYearData(merged);
  const years = yearsPresent(merged);
  if (isEmptyYearData(merged) || !years.length) {
    return { data: merged, year: null, years, loaded, errors, empty: true, duplicates };
  }
  const chosen = year != null && years.includes(year) ? year : merged.meta.year != null && years.includes(merged.meta.year) ? merged.meta.year : years[years.length - 1];
  const sliced = sliceYear(merged, chosen);
  return { data: sliced, year: chosen, years, loaded, errors, empty: isEmptyYearData(sliced), duplicates };
}
