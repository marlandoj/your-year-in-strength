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

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Count a number up inside an element over ~900ms. Formatting is delegated so
// the final frame is exactly the formatted target.
export function countUp(node, target, format, duration = 900) {
  if (!node) return;
  if (reducedMotion() || !Number.isFinite(target) || target <= 0) {
    node.textContent = format(target);
    return;
  }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = format(Math.round(target * eased));
    if (p < 1) requestAnimationFrame(step);
    else node.textContent = format(target);
  };
  requestAnimationFrame(step);
}
