// Polish round: the motion system's DOM contracts.
//   - count-ups land on the exact formatted target and resolve (fake clock/raf)
//   - reduced motion lands the final text at once, nothing scheduled
//   - tile/list values parse and re-format byte-identically (359.2, 48 wk, 405 lbs)
//   - the chart carries one staged bar group per month
//   - the stylesheet animates transform/opacity only, never loops, and has a
//     reduced-motion block that disables every keyframe animation it declares
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TIMING, EASING, easeOut, parseCountable, formatCountable, countUp, settle, noteDuration } from "../src/motion.js";
import { monthlyChart } from "../src/chart.js";
import { motionHtml, closerHtml } from "../src/templates.js";
import { fmtInt, fmtKm } from "../src/engine/format.js";
import { loadFiles } from "../src/engine/loader.js";
import { computeStats } from "../src/engine/stats.js";
import { ROOT, sampleFile, fixtureFile, acceptance } from "./helpers.mjs";

// A fake frame loop: a virtual clock the test advances 16 ms per frame.
function fakeFrames() {
  let t = 0;
  const queue = [];
  const raf = (fn) => queue.push(fn);
  const clock = () => t;
  const run = async () => {
    while (queue.length) {
      t += 16;
      queue.splice(0).forEach((fn) => fn());
      await Promise.resolve();
    }
  };
  return { raf, clock, run, now: () => t };
}

test("timing system: finite durations, ~600–900 ms count-ups, 60–120 ms stagger, ease-out curve", () => {
  assert.ok(TIMING.count >= 600 && TIMING.count <= 900);
  assert.ok(TIMING.stagger >= 60 && TIMING.stagger <= 120);
  assert.ok(TIMING.press <= 100);
  for (const v of Object.values(TIMING)) assert.ok(Number.isFinite(v) && v > 0);
  assert.match(EASING.out, /^cubic-bezier\(/);
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.9, "most of the travel happens early");
  assert.ok(easeOut(0.25) < easeOut(0.5) && easeOut(0.5) < easeOut(0.75), "monotonic");
});

test("count-up lands on the exact formatted target and resolves; frames in between are monotonic", async () => {
  const f = fakeFrames();
  const node = { textContent: "", isConnected: true };
  const seen = [];
  const p = countUp(node, 1588882, (v) => { seen.push(v); return fmtInt(v); }, { raf: f.raf, clock: f.clock, reduced: false });
  assert.equal(node.textContent, "0", "starts at zero, no flash of the final value");
  await f.run();
  await p;
  assert.equal(node.textContent, "1,588,882");
  assert.equal(seen.at(-1), 1588882, "the final frame is format(target) itself");
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], "never counts down");
  assert.ok(f.now() >= TIMING.count && f.now() < TIMING.count + 100, `lands at ~${TIMING.count} ms, took ${f.now()}`);
});

test("count-up: a delayed start and a capped frame delta (a hidden tab resumes, never jumps)", async () => {
  const f = fakeFrames();
  const node = { textContent: "", isConnected: true };
  let big = false;
  const clock = () => (big ? f.clock() + 5000 : f.clock());
  const p = countUp(node, 1000, (v) => String(Math.round(v)), { raf: f.raf, clock, reduced: false, duration: 320, delay: 0 });
  // two frames, then the clock leaps 5 s (tab was hidden): progress advances by at most one capped step
  f.raf(() => { big = true; });
  await f.run();
  await p;
  assert.equal(node.textContent, "1000");
});

test("count-up: a detached node stops counting and still resolves; a zero target renders at once", async () => {
  const f = fakeFrames();
  const node = { textContent: "", isConnected: false };
  const p = countUp(node, 500, String, { raf: f.raf, clock: f.clock, reduced: false });
  await f.run();
  await p;
  assert.equal(node.textContent, "0", "no further frames after the node left the DOM");
  const z = { textContent: "x" };
  await countUp(z, 0, (v) => `n=${v}`, { reduced: false });
  assert.equal(z.textContent, "n=0");
});

test("reduced motion: the final text lands immediately and settle() resolves at once", async () => {
  const node = { textContent: "" };
  let frames = 0;
  await countUp(node, 224, fmtInt, { reduced: true, raf: () => frames++ });
  assert.equal(node.textContent, "224");
  assert.equal(frames, 0, "nothing scheduled");
  const t0 = Date.now();
  await settle();
  assert.ok(Date.now() - t0 < 200);
});

test("settle() waits for noted CSS durations before resolving", async () => {
  noteDuration(120);
  const t0 = Date.now();
  await settle();
  assert.ok(Date.now() - t0 >= 100, "waited for the noted animation");
});

test("tile and list values parse and re-format byte-identically; non-numbers are left alone", () => {
  const cases = ["1,588,882", "359.2", "223", "4,673", "48 wk", "55 min", "405 lbs", "1.62×", "2,996"];
  for (const text of cases) {
    const c = parseCountable(text);
    assert.ok(c, text);
    assert.equal(formatCountable(c, c.value), text, `round-trips ${text}`);
    assert.ok(c.value > 0);
  }
  assert.equal(parseCountable("1,588,882").value, 1588882);
  assert.equal(parseCountable("359.2").decimals, 1);
  assert.equal(parseCountable("48 wk").suffix, " wk");
  // intermediate frames keep the final string's shape
  const km = parseCountable(fmtKm(359.2).replace(" km", ""));
  assert.equal(formatCountable(km, 12.345), "12.3");
  const big = parseCountable("1,588,882");
  assert.equal(formatCountable(big, 748994.4), "748,994");
  assert.equal(formatCountable(parseCountable("405 lbs"), 7.6), "8 lbs");
  for (const text of ["–", "Dec 6", "1:45:39", "36:25", "", "0", "0.0", "Oct 11", "n/a"]) assert.equal(parseCountable(text), null, `not countable: ${text}`);
});

test("the monthly chart stages one bar group per month, in order, and keeps its markup contract", () => {
  const s = computeStats(loadFiles([sampleFile()]).data);
  const html = monthlyChart(s.work.monthly, { source: "strength sessions", year: 2026 });
  const groups = [...html.matchAll(/<g class="barg" style="--k:(\d+)">/g)].map((m) => Number(m[1]));
  assert.deepEqual(groups, [...Array(12).keys()], "twelve bar groups, left to right");
  assert.equal((html.match(/<rect class="bar/g) || []).length, 24, "two rects per bar (rounded top + square foot)");
  assert.ok(html.includes('<text class="val"'), "busiest-month label present");
  assert.ok(html.includes('<table class="sr-only">'), "accessible table kept");
  assert.equal(acceptance().hevy.sessions, s.work.monthly.reduce((a, m) => a + m.count, 0), "the bars still add up to the Hevy sessions");
});

// Every screen's hero number must carry data-count, or countScreen() skips it
// and that one headline sits still while the rest of the story counts up (the
// Outdoors screen shipped that way once). Walks the DOM-free templates as
// rendered for the sample and the fixtures, then every screen template in
// app.js at the source level (app.js binds the document on import).
test("every numeric .huge headline carries data-count; non-numeric hero text (a race time) does not", () => {
  const HEAD = /<h[1-6][^>]*\bclass="huge[^"]*"([^>]*)>([\s\S]*?)<\/h[1-6]>/g;
  const headings = (html) => [...html.matchAll(HEAD)].map(([, attrs, body]) => ({ attrs, body: body.trim(), count: /\bdata-count="([^"]*)"/.exec(attrs)?.[1] }));

  // 1. rendered output of the DOM-free screens, for the sample and every fixture that renders them
  const stats = [sampleFile(), fixtureFile("steps-only-mini.csv"), fixtureFile("hevy-mini.csv"), fixtureFile("hc-workouts-mini.json"), fixtureFile("hc-weekly-mini.json")]
    .map((f) => computeStats(loadFiles([f]).data));
  let rendered = 0;
  for (const s of stats) {
    for (const [name, html] of [["motion", motionHtml(s)], ["closer", closerHtml(s)]]) {
      for (const h of headings(html)) {
        rendered++;
        const numeric = /^\d{1,3}(,\d{3})*$/.test(h.body);
        if (numeric) {
          assert.ok(h.count != null, `${name}: numeric headline "${h.body}" lacks data-count`);
          assert.equal(fmtInt(Number(h.count)), h.body, `${name}: data-count formats to the headline text`);
        } else {
          assert.equal(h.count, undefined, `${name}: non-numeric headline "${h.body}" must not be counted`);
        }
      }
    }
  }
  assert.ok(rendered >= 2, `rendered hero headings checked: ${rendered}`);

  // 2. every screen template in the source: a headline rendered with fmtInt(X) must declare data-count="${X}"
  const src = ["src/app.js", "src/templates.js"].map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n");
  const templates = headings(src);
  const numeric = templates.filter((h) => /^\$\{fmtInt\(/.test(h.body));
  assert.equal(templates.length, 6, "hero headings: motion, peak, work, strength, outdoors, closer race time");
  assert.equal(numeric.length, 5, "five screens render a number as their hero");
  for (const h of numeric) {
    const expr = /^\$\{fmtInt\((.+)\)\}$/.exec(h.body)[1];
    assert.equal(h.count, `\${${expr}}`, `headline ${h.body} must carry data-count="\${${expr}}"`);
  }
  for (const h of templates.filter((x) => !numeric.includes(x))) assert.equal(h.count, undefined, `non-numeric hero ${h.body} must not be counted`);
});

test("stylesheet: keyframes animate transform/opacity only, nothing loops, and reduced motion disables every keyframe animation", () => {
  const css = readFileSync(join(ROOT, "src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const keyframes = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\}\s*\}/g)];
  assert.ok(keyframes.length >= 8, `found ${keyframes.length} keyframes`);
  for (const [, name, body] of keyframes) {
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    assert.ok(props.length > 0, name);
    for (const p of props) assert.ok(["transform", "opacity"].includes(p), `@keyframes ${name} animates ${p}`);
  }
  assert.ok(!/infinite/.test(css), "no looping animation");
  const rm = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css);
  assert.ok(rm, "reduced-motion block present");
  assert.match(rm[1], /animation:\s*none/);
  assert.match(rm[1], /transition:\s*none/);
  // every selector that declares an animation-name is covered by the reduced-motion block
  const animated = [...css.matchAll(/\n([^@{}\n][^{}]*?)\s*\{[^{}]*?animation(?:-name)?:\s*([\w-]+)/g)]
    .filter(([, , nm]) => nm !== "none")
    .map(([, sel]) => sel.trim());
  assert.ok(animated.length >= 8);
  const covered = rm[1].split("{")[0];
  for (const sel of animated) {
    const first = sel.split(",")[0].trim().replace(/::?[\w-]+$/, "");
    assert.ok(covered.includes(first), `reduced-motion block covers ${sel}`);
  }
  // the CSS tokens mirror the JS timing system
  assert.ok(css.includes(`--stagger: ${TIMING.stagger}ms`));
  assert.ok(css.includes(`--dur-reveal: ${TIMING.reveal}ms`));
  assert.ok(css.includes(`--dur-screen: ${TIMING.screen}ms`));
  assert.ok(css.includes(`--dur-press: ${TIMING.press}ms`));
  assert.ok(css.includes(`--ease-out: ${EASING.out}`));
});
