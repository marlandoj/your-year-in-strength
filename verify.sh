#!/usr/bin/env bash
# Full verification battery for "Your Year in Strength".
#   bash verify.sh
# Exits non-zero on any failure. Runs with no network and no npm install.
set -euo pipefail
cd "$(dirname "$0")"

step() { printf '\n==> %s\n' "$1"; }

step "node version"
node --version
case "$(node --version)" in
  v1[0-9].*) echo "Node 20+ required"; exit 1 ;;
esac

step "guard: raw seed files must be git-ignored"
for f in hevy-workouts.csv workouts-2026.json metrics-weekly-2026.json sleep-2026.json summary-2026-synced.json hevy-summary.json location-evidence.md; do
  if [ -e "$f" ]; then
    git check-ignore -q "$f" || { echo "FAIL: $f exists but is not ignored"; exit 1; }
  fi
done
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git ls-files --error-unmatch hevy-workouts.csv >/dev/null 2>&1; then echo "FAIL: raw CSV is tracked"; exit 1; fi
  tracked_raw="$(git ls-files | grep -E '^(hevy-workouts\.csv|workouts-2026\.json|metrics-weekly-2026\.json|sleep-2026\.json|summary-2026-synced\.json|hevy-summary\.json|location-evidence\.md)$' || true)"
  [ -z "$tracked_raw" ] || { echo "FAIL: raw seed tracked: $tracked_raw"; exit 1; }
fi
echo "ok"

step "derived sample: regenerate from raw seed if present and compare to the committed file"
node scripts/build-sample.mjs --check

step "unit tests (parsers, stats vs acceptance fixtures, empty/partial handling, archetype, card)"
node --test test/*.test.mjs

step "production build"
node scripts/build.mjs

step "build smoke check (dist integrity, engine on shipped sample, headless browser if available)"
node scripts/smoke.mjs

printf '\nverify.sh: ALL CHECKS PASSED\n'
