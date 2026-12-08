// Tiny DOM helpers shared by the screens.

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// Shrink a single-line headline until it fits its container (nine-digit step
// counts must never wrap or clip on a narrow phone).
export function fitText(node, minPx = 36) {
  if (!node || !node.parentElement) return;
  let px = parseFloat(getComputedStyle(node).fontSize);
  if (!node.clientWidth) return;
  let guard = 40;
  // A block headline fills its content box: clientWidth is the room it has,
  // scrollWidth is what the text actually needs.
  while (node.scrollWidth > node.clientWidth + 1 && px > minPx && guard--) {
    px -= 3;
    node.style.fontSize = `${px}px`;
  }
}

// Count-ups, staged reveals and the settle() hook live in motion.js.
export { countUp, reducedMotion } from "./motion.js";
