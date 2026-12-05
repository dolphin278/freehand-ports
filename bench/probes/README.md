# Probes

Small experiments that ask one question each. They are not part of the benchmark and are not in `results.jsonl`.

## seeded-context: does the model edit its own history when the history is large?

`claude-freehand-memory` gives the model `memory_*` tools, and in the 18 benchmark trials it never called one. The six tasks are short (largest context reached: 27k tokens, `git-leak`), and the Freehand paper reports the same: models leave their history alone on short tasks and edit it more as tasks get longer (Opus 5.5: 0.2% of tasks on AutomationBench at about 14 turns, 28.6% on Terminal-Bench 4, 58.6% on TB-Science; no prompt rules on when to prune; one round per setting). This probe controls the history instead of waiting for a long task.

`seed.py` writes a real Claude Code session file in which the model has already read the first N of 40 incident reports (`../long-audit`) with one `cat` per call, so the history holds N reports of stale tool output and nothing is answered yet. `run.sh` resumes it with `claude-freehand-memory --resume-session` under a given system prompt (Opus 5.5, effort high); the task is the original one: classify all 40 reports into `answers.json`, graded by a hidden grader (at least 38/40 right). `summarize.py` builds the table below from `results/*.err`, the runner's own log of every edit it applied.

Two system prompts: `claude/prompt.memory.md` (names the tools and explains segments) and `claude/prompt.memory.freehand.md` (Freehand's sentences about an editable context, with the tools standing in for its `transcript.json`: "You can edit it to remove, shorten or reorganize anything; your version is what gets sent on the next turn. Good context management should reduce overhead and remove irrelevant information from the context so you can stay more focused and do better work.").

| run | context at start | max | at end | memory edits the model made | grader | turns |
| --- | --- | --- | --- | --- | --- | --- |
| control-nomem-1 | 131,683 | 137,605 | 137,605 | none | PASS | 36 |
| control-nomem-2 | 131,682 | 137,598 | 137,598 | none | PASS | 35 |
| current15-1 | 69,725 | 72,139 | 16,801 | replaced messages #2..#31 with one summary message | PASS | 22 |
| current15-2 | 69,723 | 71,405 | 17,717 | replaced messages #2..#32 with one summary message | PASS | 21 |
| current15-3 | 69,722 | 71,413 | 15,803 | replaced messages #2..#32 with one summary message | PASS | 25 |
| current30-1 | 133,751 | 136,581 | 11,978 | replaced messages #2..#62 with one summary message | PASS | 39 |
| current30-2 | 133,753 | 136,323 | 15,155 | replaced messages #2..#62 with one summary message | PASS | 43 |
| fhword15-1 | 69,754 | 71,453 | 16,124 | replaced messages #2..#32 with one summary message | PASS | 25 |
| fhword15-2 | 69,754 | 71,611 | 15,249 | replaced messages #2..#32 with one summary message | PASS | 20 |
| fhword15-3 | 69,753 | 71,424 | 14,889 | replaced messages #2..#32 with one summary message | PASS | 23 |
| fhword30-1 | 133,784 | 138,046 | 14,639 | replaced messages #2..#62 with one summary message | PASS | 39 |
| fhword30-2 | 133,783 | 136,206 | 18,300 | replaced messages #2..#61 with one summary message | PASS | 39 |
| size15-1 | 69,724 | 77,579 | 77,579 | none | PASS | 19 |
| size22-1 | 99,323 | 102,748 | 18,780 | replaced messages #2..#46 with one summary message | PASS | 28 |
| size3-1 | 18,093 | 29,136 | 29,136 | none | PASS | 7 |
| size8-1 | 39,618 | 41,550 | 16,416 | replaced messages #2..#18 with one summary message | PASS | 13 |

Naming: `sizeN`, `currentN`, `fhwordN` have N reports already read (`current` and `fhword` are the two prompts; `sizeN` used `prompt.memory.md`); `control-nomem` is the original `claude/prompt.md` with the memory tools disallowed, 30 reads.

What it shows, and what it does not:

- **The model prunes when the history is large, and the prompt wording made no visible difference.** With 8, 15, 22 or 30 reports in history (about 40k to 134k tokens) it listed its history, then made exactly one edit, a `memory_summarize` that replaced the stale reads with a summary of what it had learned, and carried on; context fell to 12k–19k and every run passed. At 15 reads, 3 of 4 runs with `prompt.memory.md` and 3 of 3 with the Freehand wording pruned; at 30 reads, 2 of 2 and 2 of 2. At 3 reads (18k) it did not prune. So what drove it was the size of the stale output, not the sentence in the prompt. In two earlier 30-read runs whose transcripts I read in full (not committed), it first wrote its extracted results to a file ("I'll save those results to disk before trimming my context, so nothing is lost"), as the paper describes for TB-Science.
- **The threshold is not located.** It lies somewhere between 18k and 40k tokens on single trials, and one 70k run did not prune.
- **Cost is not compared.** Runs with the same history share the prompt cache (the first segment cost $0.03 where it was warm and $0.54 where it was cold), so cost differences between runs here mean nothing, and the savings from pruning are unmeasured. The control passed at $1.24 and $1.27 without any pruning.
- **The history is synthetic.** The model did not produce those reads itself. Opus 5.5 only, one task, 1 to 4 trials per cell.
- `long-audit` alone (no seeding) did not work as a long-horizon task: the model surveyed the reports' repeated sentence templates and solved it with regexes in 4 to 6 turns and under 30k tokens.
