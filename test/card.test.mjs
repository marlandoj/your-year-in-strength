import { test } from "node:test";
import assert from "node:assert/strict";
import { cardSpec, drawCard, CARD_W, CARD_H } from "../src/card.js";
import { loadFiles } from "../src/engine/loader.js";
import { computeStats } from "../src/engine/stats.js";
import { emptyYearData } from "../src/engine/model.js";
import { sampleFile } from "./helpers.mjs";

// A recording 2D context: enough surface for drawCard to run under Node.
function fakeCtx() {
  const calls = [];
  const grad = { addColorStop() {} };
  const ctx = new Proxy(
    {
      measureText: (t) => ({ width: String(t).length * 20 }),
      createLinearGradient: () => grad,
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return (...args) => calls.push([prop, args]);
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    }
  );
  return { ctx, calls };
}

test("card is 1080×1920 and shows headline stats only", () => {
  const s = computeStats(loadFiles([sampleFile()]).data);
  const spec = cardSpec(s);
  assert.equal(spec.width, 1080);
  assert.equal(spec.height, 1920);
  assert.equal(CARD_W, 1080);
  assert.equal(CARD_H, 1920);
  assert.equal(spec.archetype.id, "relentless");
  assert.ok(spec.tiles.length >= 4 && spec.tiles.length <= 6);
  assert.deepEqual(spec.tiles.map((t) => t.v).slice(0, 4), ["1,588,882", "359.2", "155", "3,324,178"]);
  assert.ok(spec.tiles.some((t) => t.v === "1:45:39"));
  assert.equal(spec.heavy.length, 3);
  assert.ok(!JSON.stringify(spec).toLowerCase().includes("spotify"), "no third-party branding");
});

test("drawCard runs on a recording context and paints the full canvas", () => {
  const s = computeStats(loadFiles([sampleFile()]).data);
  const { ctx, calls } = fakeCtx();
  drawCard(ctx, s);
  const first = calls.find((c) => c[0] === "fillRect");
  assert.deepEqual(first[1], [0, 0, 1080, 1920]);
  assert.ok(calls.some((c) => c[0] === "fillText" && c[1][0] === "THE RELENTLESS"));
  assert.ok(calls.some((c) => c[0] === "fillText" && c[1][0] === "2026"));
});

test("card copes with sparse data (no strength, no race)", () => {
  const d = emptyYearData();
  d.meta.year = 2026;
  d.activity.weeks.push({ weekStart: "2026-02-02", steps: 42000, distanceM: 30000, kcal: 0 });
  const s = computeStats(d);
  const spec = cardSpec(s);
  assert.equal(spec.tiles.length, 3);
  const { ctx } = fakeCtx();
  assert.doesNotThrow(() => drawCard(ctx, s));
});
