// The shareable card: 1080×1920 PNG drawn with the Canvas API. Headline stats
// only, original layout, the archetype's own palette, no third-party marks.

import { fmtInt, fmtDuration, fmtKm } from "./engine/format.js";
import { fmtDate } from "./engine/dates.js";

export const CARD_W = 1080;
export const CARD_H = 1920;
const FONT = '"Inter Tight", "Inter", "Helvetica Neue", "Arial Narrow", Arial, system-ui, sans-serif';

// Decide which stat tiles the card shows, in order. Pure, so it is testable.
export function cardSpec(stats) {
  const tiles = [];
  const m = stats.motion, s = stats.strength, p = stats.peak, w = stats.work, c = stats.closer;
  if (m.hasData && m.steps > 0) tiles.push({ k: "steps", v: fmtInt(m.steps) });
  if (m.hasData && m.distanceKm > 0) tiles.push({ k: "kilometres on foot", v: fmtKm(m.distanceKm).replace(" km", "") });
  if (s.hasData) {
    tiles.push({ k: "strength sessions", v: fmtInt(s.sessions) });
    tiles.push({ k: "lbs lifted", v: fmtInt(s.volumeLbs) });
  } else if (w.hasData) {
    tiles.push({ k: "workouts tracked", v: fmtInt(w.trackedSessions) });
  }
  if (p.hasData) tiles.push({ k: `best week · ${fmtDate(p.weekStart)}`, v: fmtInt(p.steps) });
  if (c.kind === "race") tiles.push({ k: c.name, v: fmtDuration(c.timeS) });
  // The streak is the first tile to give way when the card is full (max 6).
  if (s.hasData && s.longestStreakWeeks >= 2) tiles.push({ k: "week streak", v: fmtInt(s.longestStreakWeeks) });
  const heavy = s.hasData && s.heaviest.length ? s.heaviest.slice(0, 3) : [];
  return {
    width: CARD_W,
    height: CARD_H,
    year: stats.year,
    subject: stats.subject,
    archetype: stats.archetype,
    tiles: tiles.slice(0, 6),
    heavy,
    footer: "YEAR IN STRENGTH · built from my own fitness export, in the browser",
  };
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxW, weight, startPx, minPx) {
  let px = startPx;
  for (; px >= minPx; px -= 4) {
    ctx.font = `${weight} ${px}px ${FONT}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  return px;
}

// Draw onto any 2D context (HTMLCanvas or OffscreenCanvas). Returns the spec.
export function drawCard(ctx, stats) {
  const spec = cardSpec(stats);
  const P = spec.archetype.palette;
  const W = CARD_W, H = CARD_H, M = 84;

  // background
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, P.bg2);
  g.addColorStop(0.55, P.bg);
  g.addColorStop(1, P.bg);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // diagonal poster band
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = P.accent;
  ctx.beginPath();
  ctx.moveTo(0, 1240);
  ctx.lineTo(W, 980);
  ctx.lineTo(W, 1120);
  ctx.lineTo(0, 1380);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = P.accent;
  ctx.font = `800 30px ${FONT}`;
  ctx.letterSpacing = "8px";
  ctx.fillText("YOUR YEAR IN STRENGTH", M, M + 30);
  ctx.letterSpacing = "0px";

  // year
  ctx.fillStyle = P.ink;
  ctx.font = `900 300px ${FONT}`;
  ctx.fillText(String(spec.year ?? ""), M - 12, 420);

  // archetype
  ctx.fillStyle = P.muted;
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText((spec.subject ? `${spec.subject} · ` : "") + "archetype", M, 500);
  const name = spec.archetype.name.toUpperCase();
  const px = fitText(ctx, name, W - 2 * M, 900, 150, 80);
  ctx.fillStyle = P.accent;
  ctx.font = `900 ${px}px ${FONT}`;
  ctx.fillText(name, M - 6, 500 + px + 10);
  ctx.fillStyle = P.ink;
  ctx.font = `600 36px ${FONT}`;
  wrapText(ctx, spec.archetype.tagline, M, 500 + px + 70, W - 2 * M, 44);

  // stat tiles (2 columns)
  const top = 820, colW = (W - 2 * M - 40) / 2, rowH = 190;
  spec.tiles.forEach((t, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = M + col * (colW + 40), y = top + row * rowH;
    ctx.fillStyle = P.accent;
    ctx.fillRect(x, y, colW, 4);
    ctx.fillStyle = P.ink;
    const vpx = fitText(ctx, t.v, colW, 900, 84, 44);
    ctx.font = `900 ${vpx}px ${FONT}`;
    ctx.fillText(t.v, x - 2, y + 24 + vpx);
    ctx.fillStyle = P.muted;
    ctx.font = `700 24px ${FONT}`;
    ctx.letterSpacing = "3px";
    ctx.fillText(t.k.toUpperCase(), x, y + 24 + vpx + 40);
    ctx.letterSpacing = "0px";
  });

  // heaviest lifts strip
  if (spec.heavy.length) {
    const y0 = top + Math.ceil(spec.tiles.length / 2) * rowH + 30;
    rrect(ctx, M, y0, W - 2 * M, 60 + spec.heavy.length * 54, 18);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.fillStyle = P.accent;
    ctx.font = `800 22px ${FONT}`;
    ctx.letterSpacing = "4px";
    ctx.fillText("HEAVIEST LIFTS", M + 32, y0 + 44);
    ctx.letterSpacing = "0px";
    spec.heavy.forEach((h, i) => {
      const y = y0 + 44 + (i + 1) * 54;
      ctx.fillStyle = P.ink;
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText(truncate(ctx, h.name, W - 2 * M - 64 - 220), M + 32, y);
      const v = `${fmtInt(h.lbs)} lbs`;
      ctx.font = `900 30px ${FONT}`;
      ctx.fillText(v, W - M - 32 - ctx.measureText(v).width, y);
    });
  }

  // footer
  ctx.fillStyle = P.muted;
  ctx.font = `700 22px ${FONT}`;
  ctx.letterSpacing = "2px";
  ctx.fillText(spec.footer.toUpperCase(), M, H - M);
  ctx.letterSpacing = "0px";
  return spec;
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = w;
      y += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}

function truncate(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 3 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

// Render to a canvas element at full size and return it.
export function renderCardCanvas(stats, canvas = document.createElement("canvas")) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  drawCard(ctx, stats);
  return canvas;
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (!canvas.toBlob) return reject(new Error("toBlob unsupported"));
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))), "image/png");
  });
}
