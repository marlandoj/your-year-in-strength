// Motion system: one timing/easing vocabulary shared by the CSS tokens in
// styles.css and the JS-driven count-ups. Everything here settles: every
// animation has a finite duration, every count-up lands on the exact formatted
// target, and settle() resolves once nothing is in flight (the headless smoke
// test reads the DOM only after it does). Reduced motion short-circuits all of
// it. The pure helpers (parse/format/ease/countUp with injected clocks) are
// unit-tested under Node; the DOM-bound ones are exercised by the selftest.

// Durations in ms. The CSS tokens (--dur-*, --stagger) mirror these.
export const TIMING = Object.freeze({
  stagger: 80, // between staged items on one screen
  reveal: 520, // one item's rise-and-fade
  screen: 480, // directed slide between screens
  count: 900, // count-up of a headline number
  press: 100, // button / drop-zone press feedback
  bar: 40, // between chart bars
  maxStage: 7, // stagger index cap: the last items land together, never late
});

// Easing. CSS uses the same curve as --ease-out; JS count-ups use easeOut().
export const EASING = Object.freeze({
  out: "cubic-bezier(.22, 1, .36, 1)",
  inOut: "cubic-bezier(.65, 0, .35, 1)",
});

// Quartic ease-out: fast start, long soft landing, so the final digits settle.
export function easeOut(p) {
  p = Math.min(1, Math.max(0, p));
  return 1 - Math.pow(1 - p, 4);
}

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// "1,588,882" | "359.2" | "48 wk" | "1.62×" | "405 lbs" → a countable number
// with its decimals, grouping and suffix preserved; null for text that is not
// a number ("–", "Dec 6", "1:45:39").
export function parseCountable(text) {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(.*)$/s.exec(String(text ?? "").trim());
  if (!m) return null;
  const [, intPart, dec = "", suffix = ""] = m;
  if (/^[:\d]/.test(suffix)) return null; // 1:45:39 and friends are times, not counts
  const value = Number(intPart.replace(/,/g, "") + (dec ? `.${dec}` : ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, decimals: dec.length, grouped: intPart.includes(",") || value >= 1000, suffix };
}

// Format an intermediate value the way the final string is formatted.
export function formatCountable(c, v) {
  const fixed = c.decimals ? v.toFixed(c.decimals) : String(Math.round(v));
  const [i, d] = fixed.split(".");
  const grouped = c.grouped ? i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : i;
  return `${grouped}${d != null ? `.${d}` : ""}${c.suffix}`;
}

// --------------------------------------------------------------- in-flight
const pending = new Set();
let deadline = 0;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

// Record that a CSS-driven animation will run for `ms` from now.
export function noteDuration(ms) {
  deadline = Math.max(deadline, now() + ms);
}

// Resolves once every count-up has landed and every noted CSS animation has
// had time to finish. Immediate under reduced motion (nothing is scheduled).
export function settle() {
  return Promise.all([...pending]).then(
    () => new Promise((r) => setTimeout(r, Math.max(0, deadline - now()) + 16))
  ).then(() => (pending.size ? settle() : undefined));
}

// One frame: requestAnimationFrame when the page is being painted, otherwise
// a short timer. A hidden tab, or a headless run under a virtual-time budget,
// paints rarely or never; the timer keeps the count moving so it always lands.
function nextFrame(fn) {
  let fired = false;
  const once = () => {
    if (fired) return;
    fired = true;
    clearTimeout(tm);
    cancelAnimationFrame(id);
    fn();
  };
  const id = requestAnimationFrame(once);
  const tm = setTimeout(once, 40);
}

// Count a number up inside an element. `format` renders each frame, so the
// final frame is exactly format(target). Frame deltas are capped, so a tab
// hidden mid-count resumes where it paused instead of jumping. Returns a
// promise that resolves when the final text is set (or the node is gone).
export function countUp(node, target, format, { duration = TIMING.count, delay = 0, raf, clock, reduced } = {}) {
  if (!node) return Promise.resolve();
  const isReduced = reduced ?? reducedMotion();
  if (isReduced || !Number.isFinite(target) || target <= 0) {
    node.textContent = format(target);
    return Promise.resolve();
  }
  const frame = raf || nextFrame;
  const time = clock || now;
  node.textContent = format(0);
  const p = new Promise((resolve) => {
    let elapsed = 0;
    let last = null;
    const finish = () => {
      node.textContent = format(target);
      resolve();
    };
    const step = () => {
      if (node.isConnected === false) return resolve();
      const t = time();
      if (last != null) elapsed += Math.min(64, Math.max(0, t - last));
      last = t;
      const q = Math.min(1, elapsed / duration);
      if (q >= 1) return finish();
      node.textContent = format(target * easeOut(q));
      frame(step);
    };
    const start = () => frame(step);
    delay > 0 ? setTimeout(start, delay) : start();
  });
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}

// ------------------------------------------------------------------ reveal
// Stage a screen's content: each top-level block gets a reveal index (--i),
// nested tiles/rows get a second index (--j), so CSS can stagger them. Pure
// DOM bookkeeping; the motion itself is CSS (transform + opacity only).
const NESTED = ".stats > .stat, ul.list > li, .splits > div";

export function stageReveal(section) {
  const blocks = section.classList.contains("photo")
    ? [section.querySelector(".photo-wrap"), ...section.querySelector(".body").children]
    : [...section.children];
  let i = 0;
  for (const b of blocks) {
    if (!b || b.classList.contains("spacer")) continue;
    b.classList.add("rv");
    // Tile grids and lists stage their children instead of rising as a block.
    if (b.matches(".stats, ul.list, .splits")) b.classList.add("host");
    b.style.setProperty("--i", String(Math.min(i++, TIMING.maxStage)));
  }
  section.querySelectorAll(NESTED).forEach((n) => {
    const j = Math.min([...n.parentElement.children].indexOf(n), 5);
    n.style.setProperty("--j", String(j));
  });
  if (!reducedMotion()) noteDuration(TIMING.maxStage * TIMING.stagger + TIMING.reveal + 5 * TIMING.stagger + 12 * TIMING.bar);
}

// Delay (ms) at which an element inside a staged screen becomes visible.
export function revealDelay(node) {
  const host = node.closest(".rv");
  if (!host) return 0;
  const i = Number(host.style.getPropertyValue("--i")) || 0;
  const nested = node.closest(NESTED);
  const j = nested ? Number(nested.style.getPropertyValue("--j")) || 0 : 0;
  return (i + j) * TIMING.stagger;
}

// Count up every number on the screen: the headline (data-count, formatted by
// the caller) and the tile/list values (parsed from their final text so the
// landing frame is byte-identical to the template output).
export function countScreen(section, fmtInt) {
  section.querySelectorAll("[data-count]").forEach((n) => countUp(n, Number(n.dataset.count), fmtInt, { delay: revealDelay(n) }));
  section.querySelectorAll(".stat .v, ul.list .val").forEach((n) => {
    const c = parseCountable(n.textContent);
    if (!c) return;
    const final = n.textContent;
    countUp(n, c.value, (v) => (v === c.value ? final : formatCountable(c, v)), { delay: revealDelay(n), duration: 700 });
  });
}
