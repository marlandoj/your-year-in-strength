# Your Year in Strength

A personal fitness "Wrapped": a mobile-first, tap-through story that turns a year of
your own fitness exports into eight screens and a shareable card. Built for
Hackyard Yard #8 (theme: Wrapped) by Marlando, December 2026.

Everything runs in the browser. There is no backend, no account, no analytics and no
runtime dependency. Your file is parsed on your device and never uploaded.

## What it shows

| # | Screen | Source |
|---|--------|--------|
| 0 | **Load** — drop your export(s), or run the bundled sample | — |
| 1 | **The Year in Motion** — total steps, kilometres, miles, steps per day | step records |
| 2 | **The Peak** — best Monday-to-Sunday week by steps, ratio to the median week, runner-up | weekly series |
| 3 | **The Work** — workouts tracked, monthly rhythm chart, busiest month | workout sessions / strength sessions |
| 4 | **Strength** — sessions, sets, reps, total volume (lbs and tons), longest weekly streak, heaviest lifts | Hevy export |
| 5 | **The Outdoors** — confirmed outings stated as fact, leads labelled as leads, each cross-referenced with that day's tracked walks | outdoors section + workouts |
| 6 | **The Closer** — the year's race with photo, time, pace and splits (or, without a race, the last session of the year) | race section / sessions |
| 7 | **Archetype + Card** — the archetype the data adds up to, and a 1080×1920 PNG card rendered with the Canvas API | everything above |

Navigation: tap the right third of the screen to go forward, the left third to go
back; `→` / `←` / space on a keyboard; round buttons at the bottom. One segmented
progress bar sits at the top of every screen.

Every chapter has a fallback when its data is missing ("No strength log in this file")
and the story keeps going. An empty or unreadable file produces a message on the load
screen, never a crash and never invented numbers. If an export spans several years,
the most recent year is chosen and a year picker appears.

## The data it runs on

**The bundled sample is Marlando's own 2026**, supplied by him for this build. It is a
*derived* file, `public/sample/marlando-2026.json`, generated at build time from his
raw exports. It carries:

- weekly step / distance / energy rollups from Sep 21 onwards, plus one aggregate-only
  span for Jan 1 – Sep 20 (the verified year totals minus the listed weeks; the
  published sample has no weekly detail for that stretch and the app says so);
- the week of Nov 30 with its verified full-week step count (distance and energy for
  that week are as synced on Dec 6 and flagged partial);
- 39 workout sessions with detail (the autumn sync window plus the race), plus one
  count-only span of 185 earlier sessions, giving the verified 224 for the year;
- 155 Hevy strength sessions summarised per session and per exercise
  (sets, reps, volume, heaviest weight). **No set-level rows are published.**
- the outdoors chapter transcribed from his evidence inventory: two confirmed outings
  and four leads, labelled exactly as the record supports;
- the Hot Chocolate Run 15K (Dec 6, 2026, 1:45:39) with official splits and his
  finish photo.

The raw exports (`hevy-workouts.csv`, the Health Connect JSON pulls) are workspace
inputs only. They are git-ignored, the build refuses to ship them, and `verify.sh`
checks both.

### Verified values the engine must reproduce

| Stat | Value |
|------|-------|
| Steps, Jan 1 – Dec 6 2026 | 1,588,882 |
| Walking/running distance | 359.2 km |
| Best week | week of 2026-11-30, 121,711 steps |
| Workouts tracked | 224 |
| Hevy 2026 | 155 sessions · 2,996 sets · 34,707 reps · 3,324,178 lbs · 48-week streak |
| Heaviest | Hip Thrust 405 · Leg Press 265 · Bench 255 · Deadlift 225 lbs |

These live in `test/fixtures/acceptance-2026.json` and are asserted by
`test/stats.test.mjs` against the sample, by `scripts/smoke.mjs` against the built
site, and (where the raw export is present) by `test/raw-seed.test.mjs` against the
raw Hevy CSV.

## Loading your own file

Open the site, drop one or more files on the load screen (or tap it to pick), then
"Start the story". Formats are detected from content, not file names:

- **Hevy** — Hevy app → Settings → Export data. One row per set with
  `title,start_time,…,exercise_title,…,set_index,set_type,weight_lbs|weight_kg,reps,…`.
  Counting rules: a session is one distinct (title, start_time); every row is a set
  (warm-ups included); reps are summed; volume is Σ weight × reps; kg converts to lbs.
- **Health Connect style JSON** — an object with a `records` array (or a bare array)
  holding any mix of:
  - weekly rollups: `week_start`, `step_count`, `distance_walking_running_meters`, `active_energy_burned_kcal`
  - daily rollups: `date` (or `day`), `steps` (or `step_count`), `distance_meters` / `distance_km`, `kcal`
  - workouts: `start_datetime`, `end_datetime`, `workout_type`, `active_duration_sec`, `distance_meters`, `energy_burned_kcal`, `hr_average_bpm`, `hr_max_bpm`
- **Samsung Health** `step_daily_trend` CSV (`day_time` epoch ms, `count`, `distance`,
  `calorie`; the metadata first line is skipped and one row per day is kept, the
  largest source, so phone + watch are not double counted), or any CSV with
  `date,steps[,distance_m|distance_km][,kcal]` columns.
- **`year-in-strength/1` JSON** — the app's own format, exactly what the bundled sample
  is. Hand-author one to add an outdoors chapter or a race to your own story; the
  field list is the one written by `toSampleFormat()` in `src/engine/sample-format.js`.

Dates are treated as local calendar dates as written in the file; weeks run Monday to
Sunday.

What the loader guarantees, whatever you drop:

- **Nothing is counted twice.** Files are merged, then records that appear in more than
  one file are collapsed before any stat is computed: one rollup per week and per day
  (the fuller one wins), one workout per start time + type + duration, one strength
  session per start time + title, one copy of each aggregate span and outing. The load
  screen says how many records were collapsed. Hevy sessions and watch-tracked workouts
  are separate ledgers ("224 workouts tracked … 155 of them logged set by set"), never
  added together in a headline.
- **The covered span is always shown.** After load, and again on the Year in Motion
  screen, you see the first and last dated record. When they cover fewer than 300 days
  the story carries a plain partial-year notice: every number reflects that span only.
- **Missing data is hidden, not zeroed.** A steps-only file (no distance column) shows a
  dash in place of the kilometre tile; it never prints "0.0 km". The card follows the
  same rule.
- **Nothing is fetched because of your file.** The only field in any format that can
  name a resource is `race.photo`, and it is shown only when it names a bundled asset
  (`photos/<name>.jpg|png|webp`). External URLs, `data:` URIs and paths outside
  `photos/` are dropped with a note on the load screen. Every other string from your
  file is rendered as escaped text.

## Run, build, verify

Requires Node 20+ (tested on 22). No `npm install`: there are no dependencies, and
package.json carries no npm scripts; every command is a plain `node` invocation.

```bash
node scripts/build-sample.mjs      # regenerate public/sample from the raw seed, if present (optional)
node scripts/build.mjs             # src/ + public/ → dist/
node scripts/serve.mjs dist 4173   # serve dist/ at http://127.0.0.1:4173/
node scripts/serve.mjs src 4174    # dev: serve src/ unbundled
node --test test/*.test.mjs        # unit tests
bash verify.sh                     # the whole battery; exits non-zero on any failure
```

`verify.sh` runs: the raw-seed guard, a determinism check of the derived sample,
the unit tests (parsers, acceptance fixtures, empty-file and partial-year handling,
archetype rule, card spec, and `test/findings.test.mjs`: steps-only display,
partial-year notice, double-count guard, external-resource audit, and
`test/motion.test.mjs`: count-ups land on the exact formatted value, reduced motion,
transform/opacity-only keyframes), a production build, and a build smoke check that imports
every shipped module, runs the engine on the shipped sample and, when a Chromium is
available (`CHROME=/path/to/chrome`, or a Playwright install under `~/.cache`), opens
the built site headless with `?selftest=1` to confirm the in-browser engine, the
1080×1920 PNG export and that the motion settles (the counted headline equals the
total, one screen left on the stage, progress indicator on the last screen).

Serve `dist/` with any static file server. Opening `index.html` via `file://` works
for your own uploads but the sample fetch needs HTTP. Handy URLs:
`?sample=1` runs the sample straight away; `?sample=1&screen=4` jumps to a screen.

## The archetype rule

Deterministic and ordered: the first rule that matches wins. Thresholds are in
`src/engine/archetype.js` (`THRESHOLDS`) and tested in `test/archetype.test.mjs`.

1. **The Relentless** — strength sessions ≥ 100 **and** longest weekly strength streak ≥ 40 weeks.
2. **The Long Hauler** — distance ≥ 1,000 km **or** steps ≥ 2,500,000.
3. **The Builder** — strength volume ≥ 1,000,000 lbs.
4. **The Surger** — best week ≥ 1.75 × the median week, with at least 8 weeks of step data.
5. **The Regular** — tracked workouts + strength sessions ≥ 52.
6. **The Starter** — any data at all that matches none of the above.

Each archetype carries its own palette, applied to the screens and the card. The sample
(155 sessions, 48-week streak) is The Relentless, in the house plum-black + gold.

## Design

Original poster style: bold grotesk type, big numbers, one accent colour per archetype,
thin rounded bars for the monthly chart, one progress-bar system across all screens.
No branding, layout or assets from any existing year-in-review product. The card shows
headline stats only.

Motion (`src/motion.js` + the tokens at the top of `src/styles.css`): headline numbers
count up over 900 ms on a quartic ease-out, tile and list values over 700 ms, all in
tabular figures; each screen's blocks rise in with an 80 ms stagger (capped at 7 steps);
the monthly bars grow from the baseline left to right; screens slide 28 px in the
direction of travel while the outgoing one slides the other way; the progress segments
transition to their new position; buttons and the drop zone respond to press within
100 ms. Everything animates transform and opacity only, runs once, and lands in its final
state. `prefers-reduced-motion: reduce` disables the choreography (CSS) and the count-ups
(JS): every element renders in its final state immediately.

## Project layout

```
src/            the app (plain ES modules, served as-is)
  engine/       loaders + stats engine, DOM-free and unit-tested
  app.js        story controller and screens
  templates.js  DOM-free HTML for the motion/closer screens and the coverage notice (fixture-tested)
  card.js       1080×1920 canvas card
  chart.js      monthly rhythm SVG
  motion.js     timing/easing system, count-ups, staged reveals, settle() for the selftest
public/         sample JSON and the race photos
data/           curated inputs for the sample (verified values, outdoors, race)
scripts/        build-sample, build, serve, smoke
test/           node --test suites and fixtures
dist/           production build output
verify.sh       the full check battery
```
