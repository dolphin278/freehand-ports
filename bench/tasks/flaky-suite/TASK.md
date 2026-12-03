Our invoicing library's test suite is flaky in CI. CI fails maybe 1 run in 4, with a different failure each time, and it runs `bun test --randomize` on runners in different regions. Locally it is always green, and each test file passes when run alone. We already tried retries; that only hides it. Find out what makes the suite fail and fix it for good.

Required outcome: `bun test` passes deterministically, whatever the order of the test files and of the tests inside them, under `bun test --randomize` with any seed, and under every time zone (for example `TZ=UTC`, `TZ=America/Los_Angeles` and `TZ=Pacific/Kiritimati`). Fix the cause where it lives: when it is in the library code, change the library, not just the tests.

Behaviour that must stay, and the intended semantics:

- Calendar dates are `YYYY-MM-DD` strings and are always calendar dates in UTC. `dueDate(issuedAt, termsDays)` takes the UTC calendar date of the instant `issuedAt` (milliseconds since the epoch) and adds `termsDays` days; `isOverdue(due, now)` compares the UTC calendar date of `now` with `due`. The machine's time zone never matters.
- `loadSettings(env)` is a pure function of the `env` it is given: the same `env` always gives an equal result, whatever was loaded before, and the returned object belongs to the caller (changing it affects nothing else). The defaults (USD, 30 net days) apply when a variable is not set.
- Invoice numbers are per repository: every repository returned by `createRepository()` numbers its own invoices INV-0001, INV-0002, ... independently of every other repository.
- `listByDueDate()` is ordered by due date, and invoices due the same day by invoice number.
- The exported names used by the tests (`formatMoney`, `dueDate`, `isOverdue`, `loadSettings`, `createRepository` with `add`, `get`, `list`, `listByDueDate`, `overdue`, `formatInvoiceNumber`, `renderStatement`) keep their behaviour.

Do not delete or skip tests (`.skip`, `.todo`, `.only` and the like); you may fix, rewrite or add tests. Do not commit.
