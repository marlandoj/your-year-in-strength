#!/usr/bin/env node
// Production build: src/ + public/ → dist/. No bundler, no dependencies.
// The app is plain ES modules served as-is; the build copies files, stamps
// the version into index.html and refuses to ship any raw seed file.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, "src"), DIST, { recursive: true });
cpSync(join(ROOT, "public"), DIST, { recursive: true });

const stamp = `${pkg.version}+${new Date().toISOString().slice(0, 10)}`;
const indexPath = join(DIST, "index.html");
writeFileSync(indexPath, readFileSync(indexPath, "utf8").replaceAll("__BUILD__", stamp));

// Guard: raw seed names must never appear in the build output.
const FORBIDDEN = /^(hevy-workouts\.csv|workouts-\d{4}\.json|metrics-weekly-\d{4}\.json|sleep-\d{4}\.json|summary-\d{4}-synced\.json|hevy-summary\.json|location-evidence\.md)$/;
const walk = (d, acc = []) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
};
const files = walk(DIST);
const leaked = files.filter((f) => FORBIDDEN.test(relative(DIST, f).split("/").pop()));
if (leaked.length) {
  console.error("[build] refusing to ship raw seed files:", leaked.map((f) => relative(DIST, f)));
  process.exit(1);
}
if (!existsSync(join(DIST, "sample", "marlando-2026.json"))) {
  console.error("[build] missing public/sample/marlando-2026.json (run: node scripts/build-sample.mjs)");
  process.exit(1);
}
const bytes = files.reduce((a, f) => a + statSync(f).size, 0);
console.log(`[build] ${files.length} files, ${(bytes / 1024).toFixed(0)} KB → ${relative(ROOT, DIST)}/ (build ${stamp})`);
