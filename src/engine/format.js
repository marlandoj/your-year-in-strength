// Number and time formatting shared by the screens and the card.

export function fmtInt(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  return Math.round(n).toLocaleString("en-US");
}

export function fmtKm(km) {
  if (km == null || !Number.isFinite(km)) return "–";
  return `${km.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

export function fmtDuration(totalS) {
  if (totalS == null || !Number.isFinite(totalS)) return "–";
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtPace(secPerMi) {
  if (secPerMi == null || !Number.isFinite(secPerMi)) return "–";
  const m = Math.floor(secPerMi / 60);
  const s = Math.round(secPerMi % 60);
  return `${m}:${String(s).padStart(2, "0")} /mi`;
}

export function fmtTons(lbs) {
  if (lbs == null || !Number.isFinite(lbs)) return "–";
  return `${fmtInt(lbs / 2000)} tons`;
}

// Compact "1.59M" style for the card where space is tight.
export function fmtCompact(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`;
  return fmtInt(n);
}
