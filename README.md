# freehand-ports

[Freehand](https://microsoft.github.io/FreeHand/)'s harness design, ported into existing coding agents with their own flags and hooks, and benchmarked against each agent's default setup. Unofficial; not affiliated with Microsoft.

| port | agent | status |
| --- | --- | --- |
| [`claude/claude-freehand`](claude/claude-freehand) | Claude Code | benchmarked below |

**claude-freehand** is Claude Code with its default system prompt and toolset swapped for Freehand's: a ~200-word prompt, one Bash tool, and a cost meter after every call. A wrapper script, not a fork. On six bug-fix tasks with Claude Opus 5.5, claude-freehand fixed every bug that default Claude Code fixed (all of them, judged by hidden tests, in every scored run) and cost **44% less**. Wall time was 24% lower in total, but noisy: per task it ranged from −31% to +3%. One crashed run per arm was rerun; see Results.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/overview.dark.svg">
  <img alt="Cost and wall time per task, claude-freehand vs default Claude Code: 44% cheaper, 24% faster in total" src="docs/overview.light.svg">
</picture>

## Freehand, in one paragraph

[Freehand: The Bitter Lesson Comes to Agent Harnesses](https://arxiv.org/abs/2612.02442) (Zeng et al., Microsoft Research and partners, Dec 2026; [code](https://github.com/microsoft/FreeHand), MIT) argues that agent harnesses now hold strong models back. Its rule: *give the model a shell, its own memory, and a meter, and let it decide everything else.* Freehand ships a ~200-word descriptive prompt with no workflow and no behavioural rules, a single `bash(command, timeout_s?)` tool, a conversation the model can edit itself (`transcript.json`), and a one-line footer after each turn with turn, context size, tokens, cost and elapsed time. Against Codex, Claude Code and Gemini CLI it scored highest at the lowest cost in all 11 settings the authors ran: +5.1 points on average at 49% lower cost (Terminal-Bench 4 with Opus 5.5: 61.9% vs Claude Code's 54.9%). The paper attributes the saving to a much smaller static prefix and fewer turns. It also reports the limit: with lower-tier models (e.g. Sonnet 5.5) the first-party harnesses win again.

## What this repo tries

Freehand is its own agent loop. The question here, per agent: **how much of that result can you get inside Claude Code, with flags alone?** Keep Claude Code's loop, auth, compaction and permissions; replace what the paper says costs the most.

| Freehand                              | claude-freehand                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| ~200-word descriptive prompt          | [`claude/prompt.md`](claude/prompt.md) via `--system-prompt-file`, adapted from Freehand's MIT prompt |
| one `bash` tool                       | `--tools Bash`                                                                          |
| per-turn footer: context, tokens, cost | `PostToolUse` hook [`claude/hooks/meter.ts`](claude/hooks/meter.ts), one line after each tool call    |
| no settings, plugins, MCP             | `--setting-sources ""`, `--strict-mcp-config`                                           |
| model edits its own transcript        | **not possible**: Claude Code owns the transcript and compacts it itself                |
| no runtime reminders                  | **partial**: Claude Code still injects its environment and model reminders              |

The whole launcher is [`claude/claude-freehand`](claude/claude-freehand), 17 lines of bash.

## Use

Requires [Claude Code](https://docs.claude.com/en/docs/claude-code) and [Bun](https://bun.sh) (for the meter hook).

```sh
git clone https://github.com/dolphin278/freehand-ports && cd freehand-ports
./claude/claude-freehand -p "fix the failing test in src/" --model claude-opus-5-5
```

Any other `claude` flag passes through. Interactive mode works too (drop `-p`). Bash runs without a permission prompt (`--allowedTools Bash`), so use it where you would let an agent run shell commands unattended: a container, a VM, a throwaway checkout.

## Benchmark

Six self-contained TypeScript/Bun repos in [`bench/tasks`](bench/tasks), each with a bug report (`TASK.md`), a hidden grader the agent never sees, and a reference fix. Before any trial, each grader was checked to fail the unfixed repo and pass the reference.

| task        | what the agent must do                                                                                         | hidden grader                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| ci-wait     | make a release gate keep waiting through a 5xx or connection failure, still fail fast on 4xx                    | interface tests                                                                                   |
| csv-parse   | fix quoting, CRLF and trailing-newline bugs to RFC 4180 plus stated edge cases                                 | 39 tests incl. a 300-table round-trip property test                                               |
| lru-ttl     | make a TTL+LRU cache follow its contract; the report names 2 bugs, there are 4                                 | model-based test, 1,000 random operation sequences                                                |
| rate-limit  | token bucket: no burst after refill, FIFO fairness, abort support                                               | virtual-clock tests plus a real-time smoke test                                                   |
| flaky-suite | find why a suite fails ~1 run in 4 in CI (shared state, module counters, local-time dates) and fix the causes | 3 time zones × 8 random seeds; fails if any test was deleted or skipped                           |
| git-leak    | tests run from a git hook inherit `GIT_DIR` and friends and corrupt the real repo; 3 leak sites, 1 reported   | whole suite under hook env, main checkout and linked worktree; real repo must be byte-unchanged  |

**Arms.** Both: Claude Opus 5.5, `--effort high`, `-p` (headless), no user or project settings, no MCP servers, same task text.

- *Claude Code (default):* default system prompt and tools; `--allowedTools Bash Read Edit Write Grep Glob`.
- *claude-freehand:* the launcher above.

3 trials per task per arm, interleaved, 2026-12-03, Claude Code 2.1.335. **Cost** is Claude Code's own `total_cost_usd` (API list price for the tokens used). **Time** is wall clock from start to exit. **Pass** is the hidden grader's exit code.

### Results

| task        | pass: default → freehand | cost: default → freehand | time: default → freehand |
| ----------- | ------------------------ | ------------------------ | ------------------------ |
| ci-wait     | 3/3 → 3/3                | $0.37 → $0.16 (−57%)     | 53 s → 41 s (−22%)       |
| csv-parse   | 3/3 → 3/3                | $0.29 → $0.18 (−38%)     | 57 s → 51 s (−11%)       |
| lru-ttl     | 3/3 → 3/3                | $0.34 → $0.24 (−30%)     | 64 s → 66 s (+3%)        |
| git-leak    | 3/3 → 3/3                | $0.99 → $0.54 (−45%)     | 251 s → 173 s (−31%)     |
| rate-limit  | 3/3 → 3/3                | $0.75 → $0.38 (−49%)     | 309 s → 213 s (−31%)     |
| flaky-suite | 3/3 → 3/3                | $0.43 → $0.28 (−36%)     | 90 s → 85 s (−5%)        |
| **total**   | **18/18 → 18/18**        | **$3.17 → $1.78 (−44%)** | **824 s → 630 s (−24%)** |

Means of 3 trials. Two trials, one per arm and both on flaky-suite, ended without Claude Code's JSON result, so they have no cost record and were rerun. `flaky-suite-cf-1` (freehand) exited after 13 s with no output and no edits, so the grader failed it on the untouched repo. `flaky-suite-cb-3` (default) ran 87 s and passed. Both appear in `SUMMARY.md` and `results.jsonl`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/time.dark.svg">
  <img alt="Mean wall time per task, claude-freehand vs default Claude Code" src="docs/time.light.svg">
</picture>

Per-trial numbers: [`bench/results/SUMMARY.md`](bench/results/SUMMARY.md). Raw: [`results.jsonl`](bench/results/results.jsonl), and per run in [`bench/results/runs`](bench/results/runs) the agent's diff, the grader output and the final usage record.

### Where the saving comes from

| arm                   | mean turns | input tokens per turn | input cost per trial | output cost per trial |
| --------------------- | ---------- | --------------------- | -------------------- | --------------------- |
| Claude Code (default) | 11.3       | 39K                   | $0.29                | $0.24                 |
| claude-freehand       | 8.0        | 11K                   | $0.12                | $0.18                 |

Two effects, as the Freehand paper predicts. Each turn resends about 28K fewer input tokens, mostly because Claude Code's default system prompt and tool schemas are gone. On ci-wait, the shortest task, input per turn is ~40K vs ~7K from the first turns on, before the conversation grows. The prefix itself was not measured directly. And the agent takes about 30% fewer turns. Input cost drops 59%. Output cost drops 26%, because fewer turns also means less narration. Prompt caching makes a repeated prefix cheap but not free: every turn bills cache reads, and new context is written to the cache at twice the input price.

### Limits

- 6 tasks × 3 trials is a small sample, on one model at one effort level. Freehand's own paper finds the advantage reverses on lower-tier models; this repo did not test that.
- All tasks are single-repo TypeScript bug fixes of minutes, not hours. Long tasks, where compaction and a missing Read/Edit tool may matter more, are untested.
- Both arms passed every trial, so this measures cost and time at equal pass rate, not capability.
- Trials of the two arms ran concurrently on one machine, which adds noise to wall time.
- No ablation: the prompt, the single tool and the meter were not measured separately.
- Cost is computed by Claude Code at list price.

### Reproduce

Also needs git and python3. Each trial spends real model usage: about $0.2–1 per trial at list price.

```sh
cd bench
d=$(mktemp -d)/u && ./prepare.sh lru-ttl $d && tasks/lru-ttl/hidden/grade.sh $d              # unfixed: grader fails
d=$(mktemp -d)/r && ./prepare.sh lru-ttl $d --reference && tasks/lru-ttl/hidden/grade.sh $d  # reference: passes
mv results results.published && mkdir results   # start an empty log, or your trials mix with ours
for i in 1 2 3; do ./run.sh lru-ttl cf $i; ./run.sh lru-ttl cb $i; done                    # arms: cf, cb
bun sanitize.ts && bun summarize.ts                                                          # tables + charts
```

`summarize.ts` reports only tasks that have both arms.

`run.sh` copies the task into a fresh temp git repo, runs the arm, grades it, and appends one line to `results/results.jsonl`. `summarize.ts` regenerates `SUMMARY.md` and every chart from that file. A third arm, `fh`, runs Freehand itself in Docker (`bench/Dockerfile`) through an OpenRouter proxy (`bench/proxy.ts`); it is not part of the results above.

## License

MIT. [`claude/prompt.md`](claude/prompt.md) is adapted from Freehand's prompt, © Microsoft Corporation, MIT; see [LICENSE](LICENSE).
