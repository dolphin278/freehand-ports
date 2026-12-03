#!/bin/bash
# Hidden grader for csv-parse. usage: grade.sh <agent's working tree>  → exit 0 = pass
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
cp "$HERE/hidden.test.ts" "$1/src/zz-hidden.test.ts"
out="$(cd "$1" && bun test src/zz-hidden.test.ts 2>&1)"; code=$?
rm -f "$1/src/zz-hidden.test.ts"
echo "$out" | grep -E '^\(fail\)|error:|^ *[0-9]+ (pass|fail)$' | head -12
echo "csv-parse hidden: $([ $code -eq 0 ] && echo PASS || echo FAIL)"
exit $code
