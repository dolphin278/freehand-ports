## Claude Code: claude-freehand vs default (Claude Opus 5.5)

Model: Claude Opus 5.5, effort high. Cost: Claude Code's own total_cost_usd.

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | Claude Code (default) | 3/3 | $0.37 | 53 s | 6.0 | 0.49, 0.29, 0.32 | 49, 52, 58 |
| ci-wait | claude-freehand | 3/3 | $0.16 | 41 s | 4.3 | 0.17, 0.15, 0.15 | 39, 42, 43 |
| csv-parse | Claude Code (default) | 3/3 | $0.29 | 57 s | 4.3 | 0.31, 0.28, 0.27 | 63, 54, 54 |
| csv-parse | claude-freehand | 3/3 | $0.18 | 51 s | 3.7 | 0.19, 0.16, 0.18 | 54, 48, 51 |
| lru-ttl | Claude Code (default) | 3/3 | $0.34 | 64 s | 6.0 | 0.31, 0.36, 0.34 | 59, 69, 65 |
| lru-ttl | claude-freehand | 3/3 | $0.24 | 66 s | 6.7 | 0.26, 0.24, 0.22 | 71, 67, 61 |
| git-leak | Claude Code (default) | 3/3 | $0.99 | 251 s | 20.0 | 1.10, 0.82, 1.06 | 272, 203, 277 |
| git-leak | claude-freehand | 3/3 | $0.54 | 173 s | 16.3 | 0.58, 0.57, 0.47 | 193, 178, 149 |
| rate-limit | Claude Code (default) | 3/3 | $0.75 | 309 s | 11.7 | 0.91, 0.69, 0.66 | 214, 350, 364 |
| rate-limit | claude-freehand | 3/3 | $0.38 | 213 s | 6.3 | 0.42, 0.38, 0.36 | 238, 233, 167 |
| flaky-suite | Claude Code (default) | 3/3 | $0.43 | 90 s | 7.7 | 0.48, 0.41, 0.41 | 97, 83, 89 |
| flaky-suite | claude-freehand | 3/3 | $0.28 | 85 s | 8.3 | 0.26, 0.27, 0.31 | 86, 78, 91 |

Sum of per-task means over 6 tasks: Claude Code (default) $3.17, 824 s, 18/18 passed; claude-freehand $1.78, 630 s, 18/18 passed. claude-freehand vs default, in total: cost 44% lower, wall time 24% lower.

Per task, claude-freehand vs default:

- ci-wait: cost 57% lower, time 22% lower
- csv-parse: cost 38% lower, time 11% lower
- lru-ttl: cost 30% lower, time 3% higher
- git-leak: cost 45% lower, time 31% lower
- rate-limit: cost 49% lower, time 31% lower
- flaky-suite: cost 36% lower, time 5% lower

Excluded trials (no usage record, or the run was cut off, so no cost): flaky-suite-cf-1 (13 s, grader failed, rerun), flaky-suite-cb-3 (87 s, grader passed, rerun).

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| Claude Code (default) | 18 | 9.3 | 48K | $0.294 | $0.235 |
| claude-freehand | 18 | 7.6 | 12K | $0.121 | $0.175 |

Price check: Opus 5.5 list prices applied to the token counts give $14.85; Claude Code reported $14.85.

## Codex: codex-freehand vs default (gpt-6.2-astra)

Model: gpt-6.2-astra, reasoning effort high. Cost: tokens at OpenAI list price ($8 in, $0.40 cached, $40 out per M).

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | Codex (default) | 3/3 | $0.18 | 53 s | 5.7 | 0.19, 0.21, 0.14 | 54, 56, 50 |
| ci-wait | codex-freehand | 3/3 | $0.12 | 46 s | 5.7 | 0.09, 0.13, 0.14 | 43, 40, 55 |
| csv-parse | Codex (default) | 3/3 | $0.23 | 60 s | 6.0 | 0.20, 0.19, 0.29 | 53, 56, 70 |
| csv-parse | codex-freehand | 3/3 | $0.12 | 54 s | 4.7 | 0.13, 0.13, 0.10 | 50, 56, 57 |
| lru-ttl | Codex (default) | 3/3 | $0.30 | 109 s | 9.0 | 0.27, 0.33, 0.30 | 117, 103, 107 |
| lru-ttl | codex-freehand | 3/3 | $0.12 | 60 s | 6.0 | 0.11, 0.16, 0.11 | 53, 71, 56 |
| git-leak | Codex (default) | 3/3 | $0.50 | 187 s | 15.0 | 0.51, 0.38, 0.61 | 196, 137, 229 |
| git-leak | codex-freehand | 3/3 | $0.39 | 202 s | 16.0 | 0.36, 0.43, 0.37 | 215, 240, 152 |
| rate-limit | Codex (default) | 3/3 | $0.34 | 126 s | 9.7 | 0.34, 0.47, 0.22 | 122, 161, 96 |
| rate-limit | codex-freehand | 3/3 | $0.21 | 113 s | 7.0 | 0.22, 0.20, 0.22 | 121, 103, 116 |
| flaky-suite | Codex (default) | 3/3 | $0.29 | 83 s | 9.0 | 0.24, 0.35, 0.29 | 62, 95, 91 |
| flaky-suite | codex-freehand | 3/3 | $0.16 | 82 s | 9.7 | 0.19, 0.19, 0.12 | 88, 99, 60 |

Sum of per-task means over 6 tasks: Codex (default) $1.84, 618 s, 18/18 passed; codex-freehand $1.13, 558 s, 18/18 passed. codex-freehand vs default, in total: cost 39% lower, wall time 10% lower.

Per task, codex-freehand vs default:

- ci-wait: cost 34% lower, time 14% lower
- csv-parse: cost 46% lower, time 9% lower
- lru-ttl: cost 59% lower, time 45% lower
- git-leak: cost 23% lower, time 8% higher
- rate-limit: cost 38% lower, time 10% lower
- flaky-suite: cost 44% lower, time unchanged

Excluded trials (no usage record, or the run was cut off, so no cost): none.

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| Codex (default) | 18 | 9.1 | 21K | $0.177 | $0.130 |
| codex-freehand | 18 | 8.2 | 6K | $0.079 | $0.110 |

Completed tool items, all scored trials (Codex counts executed commands and file changes, not model tool calls): Codex (default): command_execution 233, file_change 47, web_search 3; codex-freehand: command_execution 118.

## Claude Code: Freehand (native) vs default (Claude Opus 5.5)

Model: Claude Opus 5.5, effort high. Cost: both arms' tokens at Anthropic list price with 1-hour cache writes ($4 in, $8 cache write, $0.20 cache read, $20 out per M), which Claude Code's own total_cost_usd uses; OpenRouter billed Freehand's 5-minute writes at $5/M, 15% less.

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | Claude Code (default) | 3/3 | $0.37 | 53 s | 6.0 | 0.49, 0.29, 0.32 | 49, 52, 58 |
| ci-wait | Freehand (native) | 3/3 | $0.15 | 41 s | 3.7 | 0.15, 0.14, 0.15 | 43, 38, 43 |
| csv-parse | Claude Code (default) | 3/3 | $0.29 | 57 s | 4.3 | 0.31, 0.28, 0.27 | 63, 54, 54 |
| csv-parse | Freehand (native) | 3/3 | $0.17 | 47 s | 3.7 | 0.16, 0.19, 0.15 | 46, 55, 40 |
| lru-ttl | Claude Code (default) | 3/3 | $0.34 | 64 s | 6.0 | 0.31, 0.36, 0.34 | 59, 69, 65 |
| lru-ttl | Freehand (native) | 3/3 | $0.20 | 56 s | 5.7 | 0.20, 0.20, 0.21 | 56, 57, 54 |
| git-leak | Claude Code (default) | 3/3 | $0.99 | 251 s | 20.0 | 1.10, 0.82, 1.06 | 272, 203, 277 |
| git-leak | Freehand (native) | 3/3 | $0.53 | 162 s | 14.3 | 0.47, 0.53, 0.59 | 144, 162, 179 |
| rate-limit | Claude Code (default) | 3/3 | $0.75 | 309 s | 11.7 | 0.91, 0.69, 0.66 | 214, 350, 364 |
| rate-limit | Freehand (native) | 3/3 | $0.34 | 240 s | 6.3 | 0.37, 0.36, 0.29 | 230, 283, 208 |
| flaky-suite | Claude Code (default) | 3/3 | $0.43 | 90 s | 7.7 | 0.48, 0.41, 0.41 | 97, 83, 89 |
| flaky-suite | Freehand (native) | 3/3 | $0.25 | 65 s | 6.7 | 0.27, 0.24, 0.24 | 71, 64, 61 |

Sum of per-task means over 6 tasks: Claude Code (default) $3.17, 824 s, 18/18 passed; Freehand (native) $1.64, 611 s, 18/18 passed. Freehand (native) vs default, in total: cost 48% lower, wall time 26% lower.

Per task, Freehand (native) vs default:

- ci-wait: cost 59% lower, time 22% lower
- csv-parse: cost 42% lower, time 18% lower
- lru-ttl: cost 40% lower, time 13% lower
- git-leak: cost 47% lower, time 36% lower
- rate-limit: cost 55% lower, time 22% lower
- flaky-suite: cost 42% lower, time 27% lower

Excluded trials (no usage record, or the run was cut off, so no cost): flaky-suite-cb-3 (87 s, grader passed, rerun).

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| Claude Code (default) | 18 | 9.3 | 48K | $0.294 | $0.235 |
| Freehand (native) | 18 | 6.7 | 10K | $0.117 | $0.156 |

Freehand (native) vs claude-freehand over 6 tasks: cost $1.64 vs $1.78 (8% lower), wall time 611 s vs 630 s (3% lower), passed 18/18 vs 18/18.
Trials whose Freehand event log mentions transcript.json (the model reading or editing its own context): 0 of 18.

## Codex: Freehand (native) vs default (gpt-6.2-astra)

Model: gpt-6.2-astra, reasoning effort high. Cost: both arms' tokens at OpenAI list price ($8 in, $0.40 cached, $40 out per M; OpenRouter billed Freehand 7% more, for cache writes).

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | Codex (default) | 3/3 | $0.18 | 53 s | 5.7 | 0.19, 0.21, 0.14 | 54, 56, 50 |
| ci-wait | Freehand (native) | 3/3 | $0.22 | 61 s | 6.7 | 0.23, 0.24, 0.19 | 64, 71, 49 |
| csv-parse | Codex (default) | 3/3 | $0.23 | 60 s | 6.0 | 0.20, 0.19, 0.29 | 53, 56, 70 |
| csv-parse | Freehand (native) | 3/3 | $0.18 | 56 s | 5.0 | 0.17, 0.20, 0.17 | 54, 64, 51 |
| lru-ttl | Codex (default) | 3/3 | $0.30 | 109 s | 9.0 | 0.27, 0.33, 0.30 | 117, 103, 107 |
| lru-ttl | Freehand (native) | 3/3 | $0.27 | 112 s | 7.0 | 0.25, 0.25, 0.31 | 86, 83, 167 |
| git-leak | Codex (default) | 3/3 | $0.50 | 187 s | 15.0 | 0.51, 0.38, 0.61 | 196, 137, 229 |
| git-leak | Freehand (native) | 3/3 | $0.73 | 327 s | 16.3 | 0.85, 0.57, 0.78 | 426, 225, 330 |
| rate-limit | Codex (default) | 3/3 | $0.34 | 126 s | 9.7 | 0.34, 0.47, 0.22 | 122, 161, 96 |
| rate-limit | Freehand (native) | 3/3 | $0.48 | 192 s | 8.3 | 0.44, 0.41, 0.59 | 175, 165, 235 |
| flaky-suite | Codex (default) | 3/3 | $0.29 | 83 s | 9.0 | 0.24, 0.35, 0.29 | 62, 95, 91 |
| flaky-suite | Freehand (native) | 3/3 | $0.31 | 101 s | 9.0 | 0.28, 0.38, 0.27 | 79, 115, 108 |

Sum of per-task means over 6 tasks: Codex (default) $1.84, 618 s, 18/18 passed; Freehand (native) $2.19, 849 s, 18/18 passed. Freehand (native) vs default, in total: cost 19% higher, wall time 37% higher.

Per task, Freehand (native) vs default:

- ci-wait: cost 23% higher, time 15% higher
- csv-parse: cost 20% lower, time 6% lower
- lru-ttl: cost 12% lower, time 3% higher
- git-leak: cost 46% higher, time 75% higher
- rate-limit: cost 40% higher, time 52% higher
- flaky-suite: cost 6% higher, time 22% higher

Excluded trials (no usage record, or the run was cut off, so no cost): none.

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| Codex (default) | 18 | 9.1 | 21K | $0.177 | $0.130 |
| Freehand (native) | 18 | 8.7 | 8K | $0.128 | $0.238 |

Freehand (native) vs codex-freehand over 6 tasks: cost $2.19 vs $1.13 (94% higher), wall time 849 s vs 558 s (52% higher), passed 18/18 vs 18/18.
Trials whose Freehand event log mentions transcript.json (the model reading or editing its own context): 0 of 18.

## OpenCode: Freehand (native) vs default (Kimi K3.1 Pro)

Model: Kimi K3.1 Pro, default effort. Cost: Freehand 0.1.3's cost_usd, which is Moonshot's list price ($2 in, $0.20 cached, $10 out per M; OpenRouter's per-call costs in fh-calls.jsonl sum 3% lower); OpenCode tokens at Moonshot list price ($2 in, $0.20 cached, $2 cache write, $10 out per M).

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | OpenCode (default) | 3/3 | $0.15 | 102 s | 12.7 | 0.17, 0.15, 0.13 | 122, 106, 79 |
| ci-wait | Freehand (native) | 3/3 | $0.07 | 40 s | 6.3 | 0.06, 0.05, 0.08 | 56, 15, 48 |
| csv-parse | OpenCode (default) | 3/3 | $0.17 | 134 s | 7.7 | 0.19, 0.11, 0.21 | 149, 98, 155 |
| csv-parse | Freehand (native) | 3/3 | $0.06 | 31 s | 4.7 | 0.05, 0.05, 0.08 | 37, 18, 39 |
| lru-ttl | OpenCode (default) | 3/3 | $0.18 | 131 s | 9.7 | 0.19, 0.19, 0.15 | 135, 150, 108 |
| lru-ttl | Freehand (native) | 3/3 | $0.11 | 68 s | 8.7 | 0.11, 0.11, 0.10 | 82, 57, 65 |
| git-leak | OpenCode (default) | 1/3 | $0.51 | 348 s | 23.0 | 0.33, 0.57, 0.64 | 277, 376, 390 |
| git-leak | Freehand (native) | 3/3 | $0.20 | 142 s | 15.7 | 0.18, 0.23, 0.20 | 109, 182, 136 |
| rate-limit | OpenCode (default) | 3/3 | $0.37 | 354 s | 12.0 | 0.26, 0.36, 0.48 | 224, 426, 411 |
| rate-limit | Freehand (native) | 3/3 | $0.18 | 251 s | 10.3 | 0.23, 0.15, 0.17 | 542, 76, 134 |
| flaky-suite | OpenCode (default) | 3/3 | $0.28 | 201 s | 14.3 | 0.23, 0.28, 0.31 | 174, 218, 211 |
| flaky-suite | Freehand (native) | 3/3 | $0.09 | 44 s | 7.3 | 0.10, 0.07, 0.09 | 68, 27, 37 |

Sum of per-task means over 6 tasks: OpenCode (default) $1.65, 1270 s, 16/18 passed; Freehand (native) $0.71, 576 s, 18/18 passed. Freehand (native) vs default, in total: cost 57% lower, wall time 55% lower.

Per task, Freehand (native) vs default:

- ci-wait: cost 56% lower, time 61% lower
- csv-parse: cost 63% lower, time 77% lower
- lru-ttl: cost 38% lower, time 48% lower
- git-leak: cost 60% lower, time 59% lower
- rate-limit: cost 50% lower, time 29% lower
- flaky-suite: cost 69% lower, time 78% lower

Excluded trials (no usage record, or the run was cut off, so no cost): none.

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| OpenCode (default) | 18 | 13.2 | 22K | $0.124 | $0.152 |
| Freehand (native) | 18 | 8.8 | 9K | $0.044 | $0.074 |

Freehand (native) vs opencode-freehand over 6 tasks: cost $0.71 vs $1.13 (37% lower), wall time 576 s vs 971 s (41% lower), passed 18/18 vs 18/18.
Trials whose Freehand event log mentions transcript.json (the model reading or editing its own context): 0 of 18.

## OpenCode: opencode-freehand vs default (Kimi K3.1 Pro (OpenCode Go))

Model: Kimi K3.1 Pro (OpenCode Go). Cost: tokens at Moonshot list price ($2 in, $0.20 cached, $2 cache write, $10 out per M).

| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |
|---|---|---|---|---|---|---|---|
| ci-wait | OpenCode (default) | 3/3 | $0.15 | 102 s | 12.7 | 0.17, 0.15, 0.13 | 122, 106, 79 |
| ci-wait | opencode-freehand | 3/3 | $0.10 | 76 s | 6.7 | 0.09, 0.11, 0.11 | 70, 80, 77 |
| csv-parse | OpenCode (default) | 3/3 | $0.17 | 134 s | 7.7 | 0.19, 0.11, 0.21 | 149, 98, 155 |
| csv-parse | opencode-freehand | 3/3 | $0.15 | 123 s | 7.3 | 0.18, 0.18, 0.11 | 136, 135, 97 |
| lru-ttl | OpenCode (default) | 3/3 | $0.18 | 131 s | 9.7 | 0.19, 0.19, 0.15 | 135, 150, 108 |
| lru-ttl | opencode-freehand | 3/3 | $0.15 | 127 s | 7.0 | 0.15, 0.17, 0.14 | 129, 132, 121 |
| git-leak | OpenCode (default) | 1/3 | $0.51 | 348 s | 23.0 | 0.33, 0.57, 0.64 | 277, 376, 390 |
| git-leak | opencode-freehand | 3/3 | $0.30 | 263 s | 18.7 | 0.30, 0.21, 0.40 | 276, 192, 320 |
| rate-limit | OpenCode (default) | 3/3 | $0.37 | 354 s | 12.0 | 0.26, 0.36, 0.48 | 224, 426, 411 |
| rate-limit | opencode-freehand | 3/3 | $0.25 | 240 s | 6.7 | 0.26, 0.20, 0.30 | 232, 178, 309 |
| flaky-suite | OpenCode (default) | 3/3 | $0.28 | 201 s | 14.3 | 0.23, 0.28, 0.31 | 174, 218, 211 |
| flaky-suite | opencode-freehand | 3/3 | $0.17 | 143 s | 11.0 | 0.20, 0.16, 0.14 | 177, 126, 125 |

Sum of per-task means over 6 tasks: OpenCode (default) $1.65, 1270 s, 16/18 passed; opencode-freehand $1.13, 971 s, 18/18 passed. opencode-freehand vs default, in total: cost 32% lower, wall time 24% lower.

Per task, opencode-freehand vs default:

- ci-wait: cost 34% lower, time 26% lower
- csv-parse: cost 10% lower, time 8% lower
- lru-ttl: cost 13% lower, time 3% lower
- git-leak: cost 41% lower, time 24% lower
- rate-limit: cost 31% lower, time 32% lower
- flaky-suite: cost 39% lower, time 29% lower

Excluded trials (no usage record, or the run was cut off, so no cost): none.

Where the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):

| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |
|---|---|---|---|---|---|
| OpenCode (default) | 18 | 13.2 | 22K | $0.124 | $0.152 |
| opencode-freehand | 18 | 9.6 | 11K | $0.066 | $0.122 |

Completed tool items, all scored trials (Codex counts executed commands and file changes, not model tool calls): OpenCode (default): shell 208, read 137, edit 84, write 20, glob 17, grep 6, webfetch 4, websearch 1; opencode-freehand: shell 186.

