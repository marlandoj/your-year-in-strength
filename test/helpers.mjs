import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const fixture = (name) => readFileSync(join(ROOT, "test", "fixtures", name), "utf8");
export const fixtureFile = (name) => ({ name, text: fixture(name) });
export const SAMPLE_PATH = join(ROOT, "public", "sample", "marlando-2026.json");
export const sampleText = () => readFileSync(SAMPLE_PATH, "utf8");
export const sampleFile = () => ({ name: "marlando-2026.json", text: sampleText() });
export const acceptance = () => JSON.parse(fixture("acceptance-2026.json"));
export const SEED_DIR = resolve(process.env.SEED_DIR || ROOT);
export const rawHevyPath = join(SEED_DIR, "hevy-workouts.csv");
export const hasRawSeed = () => existsSync(rawHevyPath);
