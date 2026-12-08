// Timezone-free date helpers. The engine works on local calendar dates as
// strings ("YYYY-MM-DD") and local date-times ("YYYY-MM-DDTHH:MM:SS") so that a
// workout logged at 17:22 in Phoenix stays on its own day no matter where the
// visitor's browser is. All arithmetic uses Date.UTC on the calendar fields.

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad2 = (n) => String(n).padStart(2, "0");

export function makeDate(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function makeDateTime(y, m, d, hh = 0, mm = 0, ss = 0) {
  return `${makeDate(y, m, d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
}

// "2026-12-03" or "2026-12-03T17:22:00" or "2026-12-03 17:22:00" (+ optional zone, ignored) → "2026-12-03"
export function dateOf(s) {
  if (typeof s !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function isValidDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function yearOf(s) {
  const d = dateOf(s);
  return d ? +d.slice(0, 4) : null;
}

export function monthKey(s) {
  const d = dateOf(s);
  return d ? d.slice(0, 7) : null;
}

// Hevy export format: "3 Dec 2026, 17:22" (also tolerates "03 Dec 2026, 5:02pm"-style fallbacks)
export function parseHevyDateTime(s) {
  if (!s) return null;
  const m = /^\s*(\d{1,2})\s+([A-Za-z]{3,4})\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\s*$/.exec(s);
  if (!m) return parseLooseDateTime(s);
  const d = +m[1];
  const mo = MONTHS[m[2].toLowerCase()];
  const y = +m[3];
  let hh = +m[4];
  const mm = +m[5];
  const ss = m[6] ? +m[6] : 0;
  if (m[7]) {
    const pm = m[7].toLowerCase() === "pm";
    if (pm && hh < 12) hh += 12;
    if (!pm && hh === 12) hh = 0;
  }
  if (!mo || !isValidDate(makeDate(y, mo, d))) return null;
  return makeDateTime(y, mo, d, hh, mm, ss);
}

// Accepts ISO-ish "YYYY-MM-DD[ T]HH:MM[:SS][.fff][Z|±HH:MM]" and returns the local
// calendar fields as written (offset ignored on purpose, see header comment).
export function parseLooseDateTime(s) {
  if (typeof s !== "string") return null;
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?\s*$/.exec(s);
  if (!m) return null;
  const date = makeDate(+m[1], +m[2], +m[3]);
  if (!isValidDate(date)) return null;
  return makeDateTime(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}

// Epoch milliseconds → local-ish date (UTC calendar; used for Samsung day_time
// which is already a local-midnight stamp expressed in ms).
export function dateFromEpochMs(ms, offsetMs = 0) {
  const t = new Date(ms + offsetMs);
  if (Number.isNaN(t.getTime())) return null;
  return makeDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function toUtc(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms) {
  const t = new Date(ms);
  return makeDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function addDays(dateStr, n) {
  return fromUtc(toUtc(dateStr) + n * 86400000);
}

// Monday-start week containing the date.
export function weekStartOf(s) {
  const d = dateOf(s);
  if (!d) return null;
  const ms = toUtc(d);
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7; // days since Monday
  return fromUtc(ms - back * 86400000);
}

export function daysBetween(a, b) {
  // inclusive day count from a to b (both "YYYY-MM-DD"); 0 if b < a
  const diff = Math.round((toUtc(b) - toUtc(a)) / 86400000);
  return diff < 0 ? 0 : diff + 1;
}

export function minutesBetween(startDt, endDt) {
  const a = parseLooseDateTime(startDt);
  const b = parseLooseDateTime(endDt);
  if (!a || !b) return null;
  const toMs = (dt) => {
    const [date, time] = dt.split("T");
    const [hh, mm, ss] = time.split(":").map(Number);
    return toUtc(date) + ((hh * 60 + mm) * 60 + ss) * 1000;
  };
  const m = (toMs(b) - toMs(a)) / 60000;
  return m < 0 ? null : m;
}

export function compareDates(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// "2026-11-30" → "Nov 30"; with year → "Nov 30, 2026"
export function fmtDate(s, { year = false } = {}) {
  const d = dateOf(s);
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return `${MONTH_LABELS[m - 1]} ${day}${year ? ", " + y : ""}`;
}

export function monthLabel(key) {
  const m = +key.slice(5, 7);
  return MONTH_LABELS[m - 1] || key;
}
