// Monthly rhythm bar chart as inline SVG. One series, so: thin rounded bars,
// a 2px gap, a baseline, direct label on the busiest month only, hover tooltip
// via <title>. Text stays in ink/muted tokens; the bars carry the accent.
// Each bar sits in a <g class="barg" style="--k:i"> so the CSS can grow it
// from the baseline, left to right, when the screen enters (transform only).

import { esc } from "./ui.js";

export function monthlyChart(months, { source, year } = {}) {
  const W = 340, H = 150, padL = 4, padR = 4, padT = 22, padB = 22;
  const n = months.length;
  const gap = 2;
  const innerW = W - padL - padR;
  const slot = innerW / n;
  const barW = Math.max(4, slot - gap * 2);
  const max = Math.max(1, ...months.map((m) => m.count));
  const baseY = H - padB;
  const busiest = months.reduce((a, m) => (m.count > (a ? a.count : -1) ? m : a), null);
  const bars = months
    .map((m, i) => {
      const h = m.count ? Math.max(4, ((baseY - padT) * m.count) / max) : 3;
      const x = padL + i * slot + gap;
      const y = baseY - h;
      const r = Math.min(4, barW / 2);
      const label = m === busiest && m.count > 0 ? `<text class="val" x="${x + barW / 2}" y="${y - 6}" text-anchor="middle">${m.count}</text>` : "";
      return `<g><title>${esc(m.label)} ${year || ""}: ${m.count} session${m.count === 1 ? "" : "s"}</title>` +
        `<rect class="hit" x="${padL + i * slot}" y="${padT - 10}" width="${slot}" height="${baseY - padT + 10}"/>` +
        `<g class="barg" style="--k:${i}">` +
        `<rect class="bar ${m.count ? "" : "zero"}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="${r}" ry="${r}"/>` +
        `<rect class="bar ${m.count ? "" : "zero"}" x="${x.toFixed(1)}" y="${(baseY - Math.min(h, r)).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.min(h, r).toFixed(1)}"/>` +
        `</g>` +
        label +
        `<text class="lbl" x="${x + barW / 2}" y="${H - 6}" text-anchor="middle">${esc(m.label[0])}</text></g>`;
    })
    .join("");
  const title = `Sessions per month${source ? ` (${source})` : ""}`;
  return `<figure class="chart" aria-label="${esc(title)}">` +
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}"><line class="axis" x1="${padL}" x2="${W - padR}" y1="${baseY}" y2="${baseY}"/>${bars}</svg>` +
    `<table class="sr-only"><caption>${esc(title)}</caption><tbody>${months.map((m) => `<tr><th scope="row">${esc(m.label)}</th><td>${m.count}</td></tr>`).join("")}</tbody></table>` +
    `</figure>`;
}
