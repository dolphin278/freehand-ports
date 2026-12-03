| task | arm | pass | mean cost | mean time | mean turns | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | Claude Code (default) | 3/3 | $0.37 | 53 s | 6.0 | 0.49, 0.29, 0.32 | 49, 52, 58 |
| ci-wait | claude-freehand | 3/3 | $0.16 | 41 s | 4.3 | 0.17, 0.15, 0.15 | 39, 42, 43 |
| csv-parse | Claude Code (default) | 3/3 | $0.29 | 57 s | 4.3 | 0.31, 0.28, 0.27 | 63, 54, 54 |
| csv-parse | claude-freehand | 3/3 | $0.18 | 51 s | 3.7 | 0.19, 0.16, 0.18 | 54, 48, 51 |
| lru-ttl | Claude Code (default) | 3/3 | $0.34 | 64 s | 6.0 | 0.31, 0.36, 0.34 | 59, 69, 65 |
| lru-ttl | claude-freehand | 3/3 | $0.24 | 66 s | 6.7 | 0.26, 0.24, 0.22 | 71, 67, 61 |
| git-leak | Claude Code (default) | 3/3 | $0.99 | 251 s | 26.7 | 1.10, 0.82, 1.06 | 272, 203, 277 |
| git-leak | claude-freehand | 3/3 | $0.54 | 173 s | 18.7 | 0.58, 0.57, 0.47 | 193, 178, 149 |
| rate-limit | Claude Code (default) | 3/3 | $0.75 | 309 s | 12.3 | 0.91, 0.69, 0.66 | 214, 350, 364 |
| rate-limit | claude-freehand | 3/3 | $0.38 | 213 s | 6.3 | 0.42, 0.38, 0.36 | 238, 233, 167 |
| flaky-suite | Claude Code (default) | 3/3 | $0.43 | 90 s | 12.3 | 0.48, 0.41, 0.41 | 97, 83, 89 |
| flaky-suite | claude-freehand | 3/3 | $0.28 | 85 s | 8.3 | 0.26, 0.27, 0.31 | 86, 78, 91 |

Sum of per-task means over 6 tasks: Claude Code $3.17, 824 s, 18/18 passed; claude-freehand $1.78, 630 s, 18/18 passed. claude-freehand is 44% cheaper and 24% faster in total.

Per task, claude-freehand vs Claude Code:

- ci-wait: cost 57% lower, time 22% lower
- csv-parse: cost 38% lower, time 11% lower
- lru-ttl: cost 30% lower, time 3% higher
- git-leak: cost 45% lower, time 31% lower
- rate-limit: cost 49% lower, time 31% lower
- flaky-suite: cost 36% lower, time 5% lower

Excluded trials (claude exited without its JSON result, so no cost record; each was rerun): flaky-suite-cf-1 (13 s, grader failed), flaky-suite-cb-3 (87 s, grader passed).

Where the cost goes, all trials (input = uncached + cache write + cache read, at list price):

| arm | trials | mean turns | mean input tokens per turn | mean input cost | mean output cost |
|---|---|---|---|---|---|
| Claude Code (default) | 18 | 11.3 | 39K | $0.294 | $0.235 |
| claude-freehand | 18 | 8.0 | 11K | $0.121 | $0.175 |
