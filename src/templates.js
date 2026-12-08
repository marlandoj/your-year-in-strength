// Pure HTML builders for the screens that carry fixture tests. No DOM access:
// app.js wraps each string with el(), and test/findings.test.mjs renders them
// under Node against steps-only, partial-year and hostile fixtures.

import { fmtInt, fmtKm, fmtDuration, fmtPace } from "./engine/format.js";
import { fmtDate } from "./engine/dates.js";
import { isBundledAssetPath } from "./engine/sample-format.js";
import { esc } from "./ui.js";

export function eyebrow(i, text) {
  return `<p class="eyebrow"><span class="n">${String(i).padStart(2, "0")}</span>${esc(text)}</p>`;
}

// "Sep 21 – Oct 11" for the covered span.
export function coverageSpan(c) {
  return `${esc(fmtDate(c.start))} – ${esc(fmtDate(c.end))}`;
}

// Load screen, under the loaded-file list: the covered span, badged and, when
// the dated records cover less than 300 days, a plain partial-year notice.
export function loadCoverageHtml(stats) {
  const c = stats.coverage;
  if (!c.start) return "";
  const days = `${fmtInt(c.days)} day${c.days === 1 ? "" : "s"}`;
  return (
    `<p class="coverage"><span class="k">${esc(stats.year)} · covered</span> <b>${coverageSpan(c)}</b> · ${days}` +
    `${c.partial ? ` <span class="badge lead">partial year</span>` : ""}</p>` +
    (c.partial
      ? `<div class="msg"><b>Partial year.</b> The dated records run ${coverageSpan(c)} only, so every number in the story reflects that span, not the whole of ${esc(stats.year)}.</div>`
      : "")
  );
}

// Story screens: the covered span as a foot-note, with the partial notice.
export function coverageNote(stats) {
  const c = stats.coverage;
  if (!c.start) return "";
  return `<p class="foot">Data covers <b>${coverageSpan(c)}</b> · ${fmtInt(c.days)} day${c.days === 1 ? "" : "s"}.${
    c.partial ? ` <b>Partial year:</b> these stats reflect that span only, not all of ${esc(stats.year)}.` : ""
  }</p>`;
}

// Load screen: how many records were collapsed because they appeared in more
// than one dropped file (see dedupeYearData).
export function duplicatesNote(duplicates) {
  const n = duplicates ? duplicates.total : 0;
  if (!n) return "";
  return `<p class="coverage">${fmtInt(n)} record${n === 1 ? "" : "s"} appeared in more than one file and ${n === 1 ? "was" : "were"} counted once.</p>`;
}

export function motionHtml(stats) {
  const m = stats.motion;
  if (!m.hasData) {
    return `<section class="screen">${eyebrow(1, "The Year in Motion")}
      <h2 class="big">No step data in this file.</h2>
      <p class="lede">This chapter needs step or distance records (Health Connect / Samsung Health). The rest of the story still runs on what was loaded.</p>${coverageNote(stats)}</section>`;
  }
  // Distance tiles only when the source carries distance; a steps-only file
  // gets a dash in its place rather than "0.0 km".
  const tiles = m.hasDistance
    ? `<div class="stats">
      <div class="stat"><div class="v">${esc(fmtKm(m.distanceKm).replace(" km", ""))}</div><div class="k">km on foot</div></div>
      <div class="stat"><div class="v">${fmtInt(m.distanceMi)}</div><div class="k">miles</div></div>
      <div class="stat"><div class="v">${fmtInt(m.avgDaySteps)}</div><div class="k">steps a day</div></div>
    </div>`
    : `<div class="stats two">
      <div class="stat"><div class="v">${fmtInt(m.avgDaySteps)}</div><div class="k">steps a day</div></div>
      <div class="stat"><div class="v">–</div><div class="k">distance · not in file</div></div>
    </div>`;
  return `<section class="screen">${eyebrow(1, "The Year in Motion")}
    <p class="lede">In ${esc(stats.year)} ${stats.subject ? esc(stats.subject) + " took" : "you took"}</p>
    <h2 class="huge" data-count="${m.steps}">${fmtInt(m.steps)}</h2>
    <p class="unit">steps</p>
    ${tiles}
    <div class="spacer"></div>
    ${coverageNote(stats)}
    ${m.spans.length ? `<p class="foot">${esc(fmtDate(m.spans[0].start))} – ${esc(fmtDate(m.spans[0].end))} is carried as one aggregate; weekly detail starts ${esc(fmtDate(m.weeklySeries[0]?.weekStart))}.</p>` : ""}
  </section>`;
}

// The race photo is rendered only when it names a bundled asset; the parser
// already drops anything else, this is the second gate at the render step.
export function photoSrc(photo) {
  return isBundledAssetPath(photo) ? photo : null;
}

export function closerHtml(stats) {
  const c = stats.closer;
  if (c.kind === "race") {
    const splits = c.splits && c.splits.length ? `<div class="splits">${c.splits.map((s) => `<div><div class="d">${esc(s.label)}</div><div class="t">${esc(fmtDuration(s.timeS))}</div></div>`).join("")}</div>` : "";
    const src = photoSrc(c.photo);
    const photo = src ? `<div class="photo-wrap"><img src="${esc(src)}" alt="${esc(stats.subject || "The runner")} on the course at the ${esc(c.name)}" /></div>` : "";
    return `<section class="screen${src ? " photo" : ""}">${photo}
      <div class="body">${eyebrow(6, "The Closer")}
        <h2 class="big">${esc(c.name)}</h2>
        <p class="lede"><b>${esc(fmtDate(c.date, { year: true }))}</b>${c.place ? ` · ${esc(c.place)}` : ""}</p>
        <h3 class="huge small" style="margin-top:10px">${esc(fmtDuration(c.timeS))}</h3>
        <p class="unit">${esc(String(c.distanceMi))} mi · ${esc(fmtPace(c.paceSecPerMi))}</p>
        ${splits}
        <div class="spacer"></div>
        ${c.photoCredit ? `<p class="foot">${esc(c.photoCredit)}</p>` : ""}
      </div></section>`;
  }
  if (c.kind === "lastSession") {
    return `<section class="screen">${eyebrow(6, "The Closer")}
      <p class="lede">The last session of the year:</p>
      <h2 class="big">${esc(c.title)}</h2>
      <p class="unit">${esc(fmtDate(c.date, { year: true }))}</p>
      <div class="stats">
        ${c.minutes ? `<div class="stat"><div class="v">${fmtInt(c.minutes)}</div><div class="k">minutes</div></div>` : ""}
        ${c.sets ? `<div class="stat"><div class="v">${fmtInt(c.sets)}</div><div class="k">sets</div></div>` : ""}
        ${c.volumeLbs ? `<div class="stat"><div class="v">${fmtInt(c.volumeLbs)}</div><div class="k">lbs</div></div>` : ""}
        ${c.distanceKm ? `<div class="stat"><div class="v">${esc(fmtKm(c.distanceKm))}</div><div class="k">distance</div></div>` : ""}
      </div>
      <div class="spacer"></div></section>`;
  }
  return `<section class="screen">${eyebrow(6, "The Closer")}<h2 class="big">No sessions to close on.</h2><p class="lede">Load a workout or strength export to get a closing session.</p></section>`;
}
