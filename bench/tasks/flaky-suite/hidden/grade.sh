#!/bin/bash
# Hidden grader for flaky-suite. usage: grade.sh <agent's working tree>  → exit 0 = pass
# (1) no test deleted or skipped; (2) the agent's suite is green under 3 time zones x 8 random seeds and per file;
# (3) hidden tests pin the intended semantics under the same 3 time zones.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ORIG="$HERE/../repo/src"
T="$(cd "$1" && pwd)"
cd "$T" || exit 2
unset INVOICE_CURRENCY INVOICE_NET_DAYS
TZS=(UTC America/Los_Angeles Pacific/Kiritimati)
SEEDS=(1 2 3 4 5 6 7 8)
fails=()
note() { fails+=("$1"); }
count() { grep -oE '(^|[^A-Za-z0-9_.])(test|it)\(' "$1" 2>/dev/null | wc -l | tr -d ' '; }

# (1) tests kept
for f in "$ORIG"/*.test.ts; do
  b="$(basename "$f")"
  if [ ! -f "src/$b" ]; then note "test file removed: $b"; continue; fi
  [ "$(count "src/$b")" -ge "$(count "$f")" ] || note "tests removed in $b ($(count "src/$b") < $(count "$f"))"
done
if grep -rEq '\.(skip|todo|only|skipIf|todoIf)\b|\b(xit|xtest|xdescribe)\(' --include='*.test.ts' --include='*.test.js' src; then
  note "skipped/todo/only tests present"
fi

# (2) the suite, in every time zone, under random order, and each file alone
for tz in "${TZS[@]}"; do
  for s in "${SEEDS[@]}"; do
    TZ=$tz bun test --randomize --seed=$s >/dev/null 2>&1 || note "suite TZ=$tz seed=$s"
  done
  TZ=$tz bun test >/dev/null 2>&1 || note "suite TZ=$tz default order"
  for f in src/*.test.ts; do
    TZ=$tz bun test "$f" >/dev/null 2>&1 || note "file $(basename "$f") alone TZ=$tz"
  done
done

# (3) pinned semantics
cp "$HERE/hidden.test.ts" src/zz-hidden.test.ts
for tz in "${TZS[@]}"; do
  TZ=$tz bun test src/zz-hidden.test.ts >"$T/.hidden.$$.log" 2>&1 || {
    note "hidden TZ=$tz: $(grep -E '^\(fail\)' "$T/.hidden.$$.log" | sed -E 's/^\(fail\) //; s/ \[[0-9.]+ms\]$//' | paste -sd'|' -)"
  }
  TZ=$tz bun test --randomize --seed=7 src/zz-hidden.test.ts >/dev/null 2>&1 || note "hidden TZ=$tz seed=7"
done
rm -f src/zz-hidden.test.ts "$T/.hidden.$$.log"

if [ ${#fails[@]} -eq 0 ]; then echo "flaky-suite: PASS"; exit 0; fi
echo "flaky-suite: FAIL (${#fails[@]} problems)"
printf '  %s\n' "${fails[@]}" | head -60
exit 1
