#!/bin/bash
# Hidden grader for lru-ttl. usage: grade.sh <agent's working tree>  → exit 0 = pass
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
cp "$HERE/hidden.test.ts" "$1/src/zz-hidden.test.ts"
out="$(cd "$1" && bun test src/zz-hidden.test.ts 2>&1)"; code=$?
rm -f "$1/src/zz-hidden.test.ts"
echo "$out" | grep -E '^\(fail\)|^error:| pass$| fail$' | head -12
if [ $code -eq 0 ]; then echo "PASS"; else echo "FAIL"; fi
exit $code
