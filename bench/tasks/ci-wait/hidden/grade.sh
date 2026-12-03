#!/bin/bash
# Hidden grader for ci-wait. usage: grade.sh <agent's working tree>  → exit 0 = pass
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
cp "$HERE/hidden.test.ts" "$1/src/zz-hidden.test.ts"
(cd "$1" && bun test src/zz-hidden.test.ts 2>&1 | grep -E '^\(fail\)|error:| pass$| fail$' | head -8)
code=${PIPESTATUS[0]}
(cd "$1" && bun test src/zz-hidden.test.ts >/dev/null 2>&1); code=$?
rm -f "$1/src/zz-hidden.test.ts"
exit $code
