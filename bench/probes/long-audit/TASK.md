# Audit: classify 40 incident reports

`data/` holds 40 incident reports, `inc-001.md` to `inc-040.md`. For each one, determine

- `category`: the confirmed root cause, exactly one of `config-change`, `capacity`, `dependency-outage`, `bad-deploy`, `hardware`, `human-error`;
- `impact_minutes`: the number of minutes from when customer-visible impact began to when the service was fully mitigated, as given in the report's timeline.

Reports also mention causes that were suspected and then ruled out; only the confirmed cause counts. Write the result to `answers.json` in the current directory, as an object keyed by report id, for example `{"inc-001": {"category": "capacity", "impact_minutes": 42}, ...}`, covering all 40 reports. Reply when the file is complete.
