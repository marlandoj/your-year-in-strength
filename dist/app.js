// Story controller: load screen → S1…S7, progress bar, tap/keyboard navigation,
// per-archetype palette, card export. Everything runs in the browser; the only
// network fetch is the bundled sample when the visitor asks for it.

import { loadFiles } from "./engine/loader.js";
import { computeStats } from "./engine/stats.js";
import { ARCHETYPES, THRESHOLDS } from "./engine/archetype.js";
import { fmtInt, fmtKm, fmtDuration, fmtPace, fmtTons } from "./engine/format.js";
import { fmtDate, monthLabel } from "./engine/dates.js";
import { monthlyChart } from "./chart.js";
import { esc, el, countUp, fitText } from "./ui.js";
import { renderCardCanvas, canvasToPngBlob, CARD_W, CARD_H } from "./card.js";

const SAMPLE_URL = "sample/marlando-2026.json";
const SAMPLE_NAME = "marlando-2026.json";

const state = {
  files: [], // [{name, text}]
  loaded: null, // result of loadFiles
  stats: null,
  screen: 0,
  year: null,
  dir: 1,
};

const $stage = document.getElementById("stage");
const $progress = document.getElementById("progress");
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ screens

const SCREENS = [
  { id: "load", title: "Load", render: renderLoad },
  { id: "motion", title: "The Year in Motion", render: renderMotion },
  { id: "peak", title: "The Peak", render: renderPeak },
  { id: "work", title: "The Work", render: renderWork },
  { id: "strength", title: "Strength", render: renderStrength },
  { id: "outdoors", title: "The Outdoors", render: renderOutdoors },
  { id: "closer", title: "The Closer", render: renderCloser },
  { id: "card", title: "Archetype", render: renderCard },
];

function eyebrow(i, text) {
  return `<p class="eyebrow"><span class="n">${String(i).padStart(2, "0")}</span>${esc(text)}</p>`;
}

function coverageNote(stats) {
  const c = stats.coverage;
  if (!c.start) return "";
  if (!c.partial) return "";
  return `<p class="foot">Partial year: data covers <b>${esc(fmtDate(c.start))} → ${esc(fmtDate(c.end))}</b>. The story only counts what the file holds.</p>`;
}

function renderLoad() {
  const r = state.loaded;
  const hasFiles = state.files.length > 0;
  const loadedList = r
    ? `<div class="loaded">${r.loaded.map((f) => `<div><span class="ok">✓</span> ${esc(f.name)} <span class="foot">${esc(f.kind)} · ${esc(f.detail)}</span></div>`).join("")}${r.errors.map((e) => `<div><span class="err">✕</span> ${esc(e)}</div>`).join("")}</div>`
    : "";
  const yearPick =
    r && r.years.length > 1
      ? `<label class="yearpick">Year <select id="yearsel">${r.years.map((y) => `<option value="${y}" ${y === r.year ? "selected" : ""}>${y}</option>`).join("")}</select></label>`
      : "";
  const emptyMsg =
    r && r.empty
      ? `<div class="msg"><b>No fitness data for ${r.year ?? "that year"} in ${hasFiles ? "those files" : "that file"}.</b> ${r.errors.length ? "" : "The file parsed, but it holds no steps, workouts or sets. "}Try a Hevy CSV export, a Health Connect / Samsung Health export, or run the sample.</div>`
      : "";
  const canStart = r && !r.empty;
  return el(`
    <section class="screen" data-screen="load">
      <p class="eyebrow">Hackyard Yard #8 · Wrapped</p>
      <h1 class="hero-title">Your Year<br>in <em>Strength</em></h1>
      <p class="lede">A year of your own fitness data, told as a tap-through story: steps, the peak week, the gym, the trails, the race, and the archetype it adds up to.</p>
      <label class="drop" id="drop">
        <input type="file" id="file" multiple accept=".csv,.json,text/csv,application/json" />
        <div class="t">Drop your export here</div>
        <div class="s">Hevy CSV · Health Connect / Samsung Health JSON or CSV · one or several files</div>
      </label>
      ${loadedList}${yearPick}${emptyMsg}
      <div class="btnrow">
        ${canStart ? `<button class="btn" id="start">Start the story →</button>` : ""}
        <button class="btn ${canStart ? "ghost" : ""}" id="sample">${canStart ? "Or run the sample (Marlando's 2026)" : "Run the sample: Marlando's 2026"}</button>
      </div>
      <p class="privacy"><b>Nothing leaves your browser.</b> Your file is read and summarised on this device. There is no upload, no account, no analytics and no network call except fetching this page and, if you ask for it, the bundled sample.</p>
      <details class="formats"><summary>Which files work?</summary>
        <ul>
          <li><b>Hevy</b> → Settings → Export data (CSV, one row per set).</li>
          <li><b>Health Connect</b> style JSON: records with <code>week_start</code>/<code>step_count</code>, daily <code>date</code>/<code>steps</code>, or workouts with <code>start_datetime</code>/<code>workout_type</code>.</li>
          <li><b>Samsung Health</b> step_daily_trend CSV (<code>day_time</code>, <code>count</code>) or any CSV with <code>date,steps</code> columns.</li>
          <li>A <code>year-in-strength/1</code> JSON like the bundled sample.</li>
        </ul>
      </details>
      <div class="spacer"></div>
      <p class="foot">Tap the right third of the screen (or press →) to move forward, left third (←) to go back.</p>
    </section>`);
}

function renderMotion(stats) {
  const m = stats.motion;
  if (!m.hasData) {
    return el(`<section class="screen">${eyebrow(1, "The Year in Motion")}
      <h2 class="big">No step data in this file.</h2>
      <p class="lede">This chapter needs step or distance records (Health Connect / Samsung Health). The rest of the story still runs on what was loaded.</p>${coverageNote(stats)}</section>`);
  }
  return el(`<section class="screen">${eyebrow(1, "The Year in Motion")}
    <p class="lede">In ${esc(stats.year)} ${stats.subject ? esc(stats.subject) + " took" : "you took"}</p>
    <h2 class="huge" data-count="${m.steps}">${fmtInt(m.steps)}</h2>
    <p class="unit">steps</p>
    <div class="stats">
      <div class="stat"><div class="v">${esc(fmtKm(m.distanceKm).replace(" km", ""))}</div><div class="k">km on foot</div></div>
      <div class="stat"><div class="v">${fmtInt(m.distanceMi)}</div><div class="k">miles</div></div>
      <div class="stat"><div class="v">${fmtInt(m.avgDaySteps)}</div><div class="k">steps a day</div></div>
    </div>
    <div class="spacer"></div>
    ${coverageNote(stats)}
    ${m.spans.length ? `<p class="foot">${esc(fmtDate(m.spans[0].start))} – ${esc(fmtDate(m.spans[0].end))} is carried as one aggregate; weekly detail starts ${esc(fmtDate(m.weeklySeries[0]?.weekStart))}.</p>` : ""}
  </section>`);
}

function renderPeak(stats) {
  const p = stats.peak;
  if (!p.hasData) {
    return el(`<section class="screen">${eyebrow(2, "The Peak")}
      <h2 class="big">No weekly step series to rank.</h2>
      <p class="lede">A best week needs weekly or daily step records. ${stats.motion.hasData ? "Only year totals were found." : ""}</p></section>`);
  }
  const ratio = p.ratioToMedian != null && p.weeksRanked >= 3 ? `<div class="stat"><div class="v">${p.ratioToMedian}×</div><div class="k">the median week</div></div>` : "";
  return el(`<section class="screen">${eyebrow(2, "The Peak")}
    <p class="lede">Best week on foot: <b>${esc(fmtDate(p.weekStart))} – ${esc(fmtDate(p.weekEnd))}</b></p>
    <h2 class="huge" data-count="${p.steps}">${fmtInt(p.steps)}</h2>
    <p class="unit">steps in seven days</p>
    <div class="stats">
      ${p.distanceKm ? `<div class="stat"><div class="v">${esc(fmtKm(p.distanceKm).replace(" km", ""))}</div><div class="k">km that week</div></div>` : ""}
      ${ratio}
      ${p.runnerUp ? `<div class="stat"><div class="v">${fmtInt(p.runnerUp.steps)}</div><div class="k">runner-up · ${esc(fmtDate(p.runnerUp.weekStart))}</div></div>` : ""}
    </div>
    <div class="spacer"></div>
    <p class="foot">Ranked across ${p.weeksRanked} week${p.weeksRanked === 1 ? "" : "s"} with weekly detail. Weeks run Monday to Sunday.</p>
  </section>`);
}

function renderWork(stats) {
  const w = stats.work;
  if (!w.hasData) {
    return el(`<section class="screen">${eyebrow(3, "The Work")}
      <h2 class="big">No workouts logged.</h2><p class="lede">This chapter needs workout sessions (Health Connect) or a Hevy export.</p></section>`);
  }
  const headline = w.trackedSessions > 0 ? w.trackedSessions : w.strengthSessions;
  const label = w.trackedSessions > 0 ? "workouts tracked" : "strength sessions";
  const chartSrc = w.monthlySource === "strength" ? "strength sessions" : "tracked workouts";
  return el(`<section class="screen">${eyebrow(3, "The Work")}
    <h2 class="huge small" data-count="${headline}">${fmtInt(headline)}</h2>
    <p class="unit">${esc(label)}</p>
    <p class="lede">${w.firstDate ? `${esc(fmtDate(w.firstDate))} → ${esc(fmtDate(w.lastDate))}. ` : ""}${w.trackedSessions > 0 && w.strengthSessions > 0 ? `<b>${fmtInt(w.strengthSessions)}</b> of them logged set by set.` : ""}</p>
    ${monthlyChart(w.monthly, { source: chartSrc, year: stats.year })}
    <p class="foot">Monthly rhythm · ${esc(chartSrc)}${w.busiestMonth ? ` · busiest: <b>${esc(monthLabel(w.busiestMonth.month))}</b> (${w.busiestMonth.count})` : ""}</p>
    <div class="spacer"></div>
    ${w.spanSessions ? `<p class="foot">${fmtInt(w.listedSessions)} sessions carry detail; ${fmtInt(w.spanSessions)} earlier ones are counted from the verified yearly total.</p>` : ""}
  </section>`);
}

function renderStrength(stats) {
  const s = stats.strength;
  if (!s.hasData) {
    return el(`<section class="screen">${eyebrow(4, "Strength")}
      <h2 class="big">No strength log in this file.</h2>
      <p class="lede">Drop a Hevy CSV alongside your other export and this chapter fills in: sessions, sets, total volume and your heaviest lifts.</p></section>`);
  }
  return el(`<section class="screen">${eyebrow(4, "Strength")}
    <h2 class="huge small" data-count="${s.volumeLbs}">${fmtInt(s.volumeLbs)}</h2>
    <p class="unit">lbs lifted · ${esc(fmtTons(s.volumeLbs))}</p>
    <div class="stats">
      <div class="stat"><div class="v">${fmtInt(s.sessions)}</div><div class="k">sessions</div></div>
      <div class="stat"><div class="v">${fmtInt(s.sets)}</div><div class="k">sets</div></div>
      <div class="stat"><div class="v">${fmtInt(s.reps)}</div><div class="k">reps</div></div>
    </div>
    <div class="stats two">
      <div class="stat"><div class="v">${fmtInt(s.longestStreakWeeks)} wk</div><div class="k">longest weekly streak</div></div>
      <div class="stat"><div class="v">${s.avgSessionMin != null ? fmtInt(s.avgSessionMin) + " min" : "–"}</div><div class="k">average session</div></div>
    </div>
    ${s.heaviest.length ? `<ul class="list">${s.heaviest.slice(0, 4).map((h) => `<li><span class="name">${esc(h.name)}</span><span class="val">${fmtInt(h.lbs)} lbs</span></li>`).join("")}</ul>` : ""}
    <div class="spacer"></div>
    <p class="foot">${esc(fmtDate(s.firstDate))} → ${esc(fmtDate(s.lastDate))} · ${s.activeWeeks} active weeks · source: ${esc(s.source || "export")}</p>
  </section>`);
}

function renderOutdoors(stats) {
  const o = stats.outdoors;
  if (!o.hasData) {
    return el(`<section class="screen">${eyebrow(5, "The Outdoors")}
      <h2 class="big">No outdoor chapter in this file.</h2>
      <p class="lede">Hikes, rides, runs and paddles show up here when the export carries outdoor workout types or an outdoors section.</p></section>`);
  }
  const items = [
    ...o.confirmed.map((c) => `<li><span class="name"><span class="badge fact">Confirmed</span>${esc(c.place)}</span><span class="val">${esc(fmtDate(c.date))}</span>
        <span class="sub">${esc(c.activity)}${c.tracked ? ` · tracked on foot that day: ${esc(fmtKm(c.tracked.distanceKm))}, ${c.tracked.minutes} min${c.tracked.hrMax ? `, peak HR ${c.tracked.hrMax}` : ""}` : ""}${c.note ? ` · ${esc(c.note)}` : ""}</span></li>`),
    ...o.leads.map((l) => `<li><span class="name"><span class="badge lead">Lead</span>${esc(l.place)}</span><span class="val">${esc(fmtDate(l.date))}</span><span class="sub">${esc(l.activity)} · ${esc(l.note)}</span></li>`),
    ...(!o.confirmed.length && !o.leads.length
      ? o.outdoorWorkouts.slice(0, 8).map((x) => `<li><span class="name"><span class="badge fact">Tracked</span>${esc(x.type)}</span><span class="val">${esc(fmtDate(x.date))}</span><span class="sub">${esc(fmtKm(x.distanceKm))} · ${x.minutes} min</span></li>`)
      : []),
  ];
  const headline = o.confirmed.length || o.outdoorWorkouts.length;
  const unit = o.confirmed.length ? `confirmed outing${o.confirmed.length === 1 ? "" : "s"}` : `outdoor workout${o.outdoorWorkouts.length === 1 ? "" : "s"}`;
  return el(`<section class="screen">${eyebrow(5, "The Outdoors")}
    <h2 class="huge small">${fmtInt(headline)}</h2>
    <p class="unit">${esc(unit)}${o.leads.length ? ` · ${o.leads.length} lead${o.leads.length === 1 ? "" : "s"}` : ""}</p>
    <p class="lede">${o.confirmed.length ? "Arizona, on foot and on the water. Confirmed outings are stated as fact; leads are only what the record supports." : "Outdoor sessions found in the workout log."}</p>
    <ul class="list">${items.join("")}</ul>
    <div class="spacer"></div>
    <p class="foot">No outing is dated beyond its evidence.</p>
  </section>`);
}

function renderCloser(stats) {
  const c = stats.closer;
  if (c.kind === "race") {
    const splits = c.splits && c.splits.length ? `<div class="splits">${c.splits.map((s) => `<div><div class="d">${esc(s.label)}</div><div class="t">${esc(fmtDuration(s.timeS))}</div></div>`).join("")}</div>` : "";
    const photo = c.photo ? `<div class="photo-wrap"><img src="${esc(c.photo)}" alt="${esc(stats.subject || "The runner")} on the course at the ${esc(c.name)}" /></div>` : "";
    return el(`<section class="screen photo">${photo}
      <div class="body">${eyebrow(6, "The Closer")}
        <h2 class="big">${esc(c.name)}</h2>
        <p class="lede"><b>${esc(fmtDate(c.date, { year: true }))}</b>${c.place ? ` · ${esc(c.place)}` : ""}</p>
        <h3 class="huge small" style="margin-top:10px">${esc(fmtDuration(c.timeS))}</h3>
        <p class="unit">${esc(String(c.distanceMi))} mi · ${esc(fmtPace(c.paceSecPerMi))}</p>
        ${splits}
        <div class="spacer"></div>
        ${c.photoCredit ? `<p class="foot">${esc(c.photoCredit)}</p>` : ""}
      </div></section>`);
  }
  if (c.kind === "lastSession") {
    return el(`<section class="screen">${eyebrow(6, "The Closer")}
      <p class="lede">The last session of the year:</p>
      <h2 class="big">${esc(c.title)}</h2>
      <p class="unit">${esc(fmtDate(c.date, { year: true }))}</p>
      <div class="stats">
        ${c.minutes ? `<div class="stat"><div class="v">${fmtInt(c.minutes)}</div><div class="k">minutes</div></div>` : ""}
        ${c.sets ? `<div class="stat"><div class="v">${fmtInt(c.sets)}</div><div class="k">sets</div></div>` : ""}
        ${c.volumeLbs ? `<div class="stat"><div class="v">${fmtInt(c.volumeLbs)}</div><div class="k">lbs</div></div>` : ""}
        ${c.distanceKm ? `<div class="stat"><div class="v">${esc(fmtKm(c.distanceKm))}</div><div class="k">distance</div></div>` : ""}
      </div>
      <div class="spacer"></div></section>`);
  }
  return el(`<section class="screen">${eyebrow(6, "The Closer")}<h2 class="big">No sessions to close on.</h2><p class="lede">Load a workout or strength export to get a closing session.</p></section>`);
}

function renderCard(stats) {
  const a = stats.archetype;
  const T = THRESHOLDS;
  const rule = {
    relentless: `≥ ${T.relentlessSessions} strength sessions and a ≥ ${T.relentlessStreakWeeks}-week streak`,
    longhauler: `≥ ${fmtInt(T.longHaulKm)} km or ≥ ${fmtInt(T.longHaulSteps)} steps`,
    builder: `≥ ${fmtInt(T.builderVolumeLbs)} lbs lifted`,
    surger: `best week ≥ ${T.surgerRatio}× the median week`,
    regular: `≥ ${T.regularSessions} sessions in the year`,
    starter: "data loaded; the bigger thresholds still ahead",
    none: "no data",
  }[a.id];
  return el(`<section class="screen">${eyebrow(7, "Archetype")}
    <p class="lede">${stats.subject ? esc(stats.subject) + "'s" : "Your"} ${esc(stats.year)} reads as</p>
    <h2 class="arche">${esc(a.name)}</h2>
    <p class="lede"><b>${esc(a.tagline)}</b><br>${esc(a.reason)}. Rule: ${esc(rule)}.</p>
    <div class="card-wrap"><canvas id="card" width="${CARD_W}" height="${CARD_H}" aria-label="Shareable card preview"></canvas></div>
    <div class="btnrow">
      <button class="btn" id="save">Save card · PNG 1080×1920</button>
      <button class="btn ghost" id="restart">Start over</button>
    </div>
    <div class="spacer"></div>
    <p class="foot">Headline stats only. Original design, your own data, nothing uploaded.</p>
  </section>`);
}

// -------------------------------------------------------------- navigation

function applyPalette(archetype) {
  const p = (archetype || ARCHETYPES.relentless).palette;
  const r = document.documentElement.style;
  r.setProperty("--bg", p.bg);
  r.setProperty("--bg2", p.bg2);
  r.setProperty("--ink", p.ink);
  r.setProperty("--accent", p.accent);
  r.setProperty("--muted", p.muted);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.bg);
}

function renderProgress() {
  $progress.innerHTML = SCREENS.map((s, i) => `<div class="seg ${i < state.screen ? "done" : i === state.screen ? "cur" : ""}" title="${esc(s.title)}"></div>`).join("");
}

function show(i, dir = 1) {
  i = Math.max(0, Math.min(SCREENS.length - 1, i));
  if (i > 0 && !state.stats) i = 0;
  state.screen = i;
  state.dir = dir;
  document.body.classList.toggle("story", i > 0);
  $stage.innerHTML = "";
  const node = SCREENS[i].render(state.stats);
  if (dir < 0) node.classList.add("back");
  $stage.appendChild(node);
  renderProgress();
  document.querySelector('[data-nav="prev"]').disabled = i === 0;
  document.querySelector('.navbtns [data-nav="next"]').disabled = i === SCREENS.length - 1;
  // Fit the final (largest) text before any count-up starts.
  node.querySelectorAll(".huge, .arche, .hero-title").forEach((n) => fitText(n));
  node.querySelectorAll("[data-count]").forEach((n) => countUp(n, Number(n.dataset.count), fmtInt));
  if (SCREENS[i].id === "load") wireLoad(node);
  if (SCREENS[i].id === "card") wireCard(node);
  $stage.scrollTop = 0;
  history.replaceState(null, "", i === 0 ? location.pathname : `${location.pathname}?screen=${i}${state.loaded?.sampleRun ? "&sample=1" : ""}`);
}

function next() {
  if (state.screen < SCREENS.length - 1) show(state.screen + 1, 1);
}
function prev() {
  if (state.screen > 0) show(state.screen - 1, -1);
}

document.addEventListener("click", (e) => {
  const nav = e.target.closest("[data-nav]");
  if (!nav) return;
  if (!state.stats) return;
  e.preventDefault();
  nav.dataset.nav === "next" ? next() : prev();
});
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, select, textarea")) return;
  if (!state.stats) return;
  if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter" || e.key === "PageDown") {
    if (e.key === "Enter" && e.target.matches("button, a, summary")) return;
    e.preventDefault();
    next();
  } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
    e.preventDefault();
    prev();
  } else if (e.key === "Home") show(0, -1);
});

// --------------------------------------------------------------- loading

async function readFileList(fileList) {
  const files = [];
  for (const f of fileList) files.push({ name: f.name, text: await f.text() });
  return files;
}

function runLoad({ year = null, sampleRun = false } = {}) {
  const r = loadFiles(state.files, { year });
  r.sampleRun = sampleRun;
  state.loaded = r;
  state.year = r.year;
  state.stats = r.empty ? null : computeStats(r.data);
  applyPalette(state.stats ? state.stats.archetype : null);
  return r;
}

function wireLoad(node) {
  const input = node.querySelector("#file");
  const drop = node.querySelector("#drop");
  const onFiles = async (fl) => {
    if (!fl || !fl.length) return;
    try {
      state.files = await readFileList(fl);
    } catch (e) {
      state.files = [];
      state.loaded = { loaded: [], errors: [`Could not read the file: ${e.message}`], years: [], year: null, empty: true };
      state.stats = null;
      show(0);
      return;
    }
    runLoad();
    show(0);
  };
  input.addEventListener("change", () => onFiles(input.files));
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => onFiles(e.dataTransfer?.files));
  node.querySelector("#sample").addEventListener("click", () => loadSample());
  node.querySelector("#start")?.addEventListener("click", () => show(1));
  node.querySelector("#yearsel")?.addEventListener("change", (e) => {
    runLoad({ year: Number(e.target.value), sampleRun: state.loaded?.sampleRun });
    show(0);
  });
}

async function loadSample() {
  const btn = document.getElementById("sample");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Loading sample…";
  }
  try {
    const res = await fetch(SAMPLE_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    state.files = [{ name: SAMPLE_NAME, text }];
    const r = runLoad({ sampleRun: true });
    if (r.empty) {
      show(0);
      return null;
    }
    show(1);
    return r;
  } catch (e) {
    state.loaded = { loaded: [], errors: [`The sample could not be loaded (${e.message}). Serve the built site over HTTP rather than file://.`], years: [], year: null, empty: true };
    state.stats = null;
    show(0);
    return null;
  }
}

// ------------------------------------------------------------------ card

function wireCard(node) {
  const canvas = node.querySelector("#card");
  renderCardCanvas(state.stats, canvas);
  node.querySelector("#save").addEventListener("click", async () => {
    const btn = node.querySelector("#save");
    btn.disabled = true;
    try {
      const blob = await canvasToPngBlob(canvas);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `year-in-strength-${state.stats.year}-${state.stats.archetype.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      btn.textContent = "Saved · PNG 1080×1920";
    } catch (e) {
      btn.textContent = `Could not export: ${e.message}`;
    } finally {
      setTimeout(() => { btn.disabled = false; }, 1200);
    }
  });
  node.querySelector("#restart").addEventListener("click", () => {
    state.files = [];
    state.loaded = null;
    state.stats = null;
    applyPalette(null);
    show(0, -1);
  });
}

// --------------------------------------------------------------- selftest
// ?selftest=1 : load the sample, compute stats, render the card and publish a
// JSON summary into <pre id="selftest"> so a headless browser can read it.

async function selftest() {
  const out = document.createElement("pre");
  out.id = "selftest";
  document.body.appendChild(out);
  try {
    const r = await loadSample();
    if (!r || !state.stats) throw new Error("sample did not load");
    const s = state.stats;
    const canvas = renderCardCanvas(s);
    const blob = await canvasToPngBlob(canvas);
    // Walk every screen to make sure each renders without throwing.
    for (let i = 1; i < SCREENS.length; i++) show(i);
    out.textContent = JSON.stringify({
      ok: true,
      steps: s.motion.steps,
      distanceKm: s.motion.distanceKm,
      bestWeek: s.peak.weekStart,
      bestWeekSteps: s.peak.steps,
      hevySessions: s.strength.sessions,
      hevySets: s.strength.sets,
      hevyVolumeLbs: s.strength.volumeLbs,
      archetype: s.archetype.id,
      card: { width: canvas.width, height: canvas.height, pngBytes: blob.size, type: blob.type },
      screens: SCREENS.length,
    });
  } catch (e) {
    out.textContent = JSON.stringify({ ok: false, error: String(e && e.stack || e) });
  }
}

// ------------------------------------------------------------------ boot

applyPalette(null);
if (params.has("selftest")) {
  selftest();
} else if (params.has("sample")) {
  loadSample().then((r) => {
    const n = Number(params.get("screen"));
    if (r && n > 0) show(n);
  });
} else {
  show(0);
}
