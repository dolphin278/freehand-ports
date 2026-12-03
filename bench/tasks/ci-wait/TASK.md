Fix a bug in the release gate `src/wait-checks.ts`.

What happened: a release failed on a single HTTP 500 from the CI hosting API during an outage, although every check on the commit was green.

Required behaviour: a 5xx response or a failed connection reads as "not completed yet", so the gate keeps waiting within its 30-minute bound and never releases on it. A 4xx still fails at once.

Interface: export a constant `UNAVAILABLE` from `src/wait-checks.ts`. `latestRun` returns it on a 5xx or a connection failure, and `verdict` treats a check whose run is `UNAVAILABLE` as waiting.

Update the tests in `src/wait-checks.test.ts` to cover the change. Done when `bun test` passes. Do not commit.
