# freehand-ports

[Freehand](https://microsoft.github.io/FreeHand/)'s harness design, ported into existing coding agents with their own flags, hooks and plugins, and benchmarked against each agent's default setup. Unofficial; not affiliated with Microsoft.

| port | agent | model benchmarked | cost vs default | trials passed: default → port |
| --- | --- | --- | --- | --- |
| [`claude/claude-freehand`](claude/claude-freehand) | Claude Code | Claude Opus 5.5 | **−44%** | 18/18 → 18/18 |
| [`codex/codex-freehand`](codex/codex-freehand) | Codex CLI | gpt-6.2-astra | **−39%** | 18/18 → 18/18 |
| [`opencode/opencode-freehand`](opencode/opencode-freehand) | OpenCode | Kimi K3.1 Pro | **−32%** | 16/18 → 18/18 |

Each port is a wrapper script, not a fork: it swaps the agent's default system prompt and toolset for Freehand's (a ~200-word prompt, a shell as the only tool, a cost meter after each tool call) and keeps the agent's own loop, login and compaction. On the same six bug-fix tasks, 3 trials each, every port cost less than its agent's default and passed at least as many trials, judged by hidden tests. Wall time was lower in total too, but it is noisy per task.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/ports.dark.svg">
  <img alt="Freehand-style harness vs each agent's default, total over 6 tasks: Claude Code cost −44% time −24%; Codex cost −39% time −10%; OpenCode cost −32% time −24%" src="docs/ports.light.svg">
</picture>

## Freehand, in one paragraph

[Freehand: The Bitter Lesson Comes to Agent Harnesses](https://arxiv.org/abs/2612.02442) (Zeng et al., Microsoft Research and partners, Dec 2026; [code](https://github.com/microsoft/FreeHand), MIT) argues that agent harnesses now hold strong models back. Its rule: *give the model a shell, its own memory, and a meter, and let it decide everything else.* Freehand ships a ~200-word descriptive prompt with no workflow and no behavioural rules, a single `bash(command, timeout_s?)` tool, a conversation the model can edit itself (`transcript.json`), and a one-line footer after each turn with turn, context size, tokens, cost and elapsed time. Against Codex, Claude Code and Gemini CLI it scored highest at the lowest cost in all 11 settings the authors ran: +5.1 points on average at 49% lower cost (Terminal-Bench 4 with Opus 5.5: 61.9% vs Claude Code's 54.9%). The paper attributes the saving to a much smaller static prefix and fewer turns. It also reports the limit: with lower-tier models (e.g. Sonnet 5.5) the first-party harnesses win again.

## What this repo tries

Freehand is its own agent loop. The question here, per agent: **how much of that result can you get inside the agent you already use, with its own configuration alone?** Keep the agent's loop, login and compaction; replace what the paper says costs the most.

| Freehand | claude-freehand | codex-freehand | opencode-freehand |
| --- | --- | --- | --- |
| ~200-word descriptive prompt | [`claude/prompt.md`](claude/prompt.md) via `--system-prompt-file` | [`codex/prompt.md`](codex/prompt.md) via `model_instructions_file` | [`opencode/prompt.md`](opencode/prompt.md) as the `freehand` agent's `system` |
| one `bash` tool | `--tools Bash` | Codex's shell, which is two tools (`exec_command` runs, `write_stdin` feeds or polls a running command); apps, plugins, sub-agents, web search, images, memories and skills off, and the model catalog rewritten so the shell is not nested inside Codex's code-mode `exec` | only the `shell` tool is allowed (plus running it outside the task dir, as the default arm may); denied tools are not sent to the model |
| per-turn footer: context, tokens, cost | `PostToolUse` hook [`meter.ts`](claude/hooks/meter.ts), priced at Opus 5.5 rates | `PostToolUse` hook [`meter.ts`](codex/hooks/meter.ts), after each finished command | plugin [`meter.ts`](opencode/freehand/plugins/meter.ts) after each completed tool call; numbers lag one model turn |
| no settings, plugins, MCP | `--setting-sources ""`, `--strict-mcp-config` | fresh `CODEX_HOME` and `HOME` per run, `--ignore-user-config`, no AGENTS.md | own config dir, empty discovery home, project config off, `--standalone` |
| model edits its own transcript | **not possible** in `claude-freehand`; [`claude-freehand-memory`](#editable-memory-claude-freehand-memory) does it | **not possible** | **not possible** |
| no runtime reminders | **partial**: environment and model reminders remain | **partial**: Codex's sandbox and turn context remain | **partial**: OpenCode's model, date and environment lines remain |

The default arm of each agent keeps its default prompt and tools, with the same isolation (no user config, no MCP servers, no instruction files) and the same unattended setup (no approval prompts; Codex in its `workspace-write` sandbox with network): [`codex-freehand --stock`](codex/codex-freehand), [`opencode/opencode-stock`](opencode/opencode-stock), and `claude -p` with `--setting-sources ""`, `--strict-mcp-config` and its file tools pre-approved.

## Use

```sh
git clone https://github.com/dolphin278/freehand-ports && cd freehand-ports
./claude/claude-freehand -p "fix the failing test in src/" --model claude-opus-5-5
./codex/codex-freehand exec -m gpt-6.2-astra "fix the failing test in src/"
./opencode/opencode-freehand -m opencode-go/kimi-k3.1-pro "fix the failing test in src/"
```

Requirements: the agent itself ([Claude Code](https://docs.claude.com/en/docs/claude-code), [Codex CLI](https://github.com/openai/codex) 0.173, or [OpenCode](https://opencode.ai) 2.4), logged in, and [Bun](https://bun.sh) for the meters (and the Codex catalog rewrite). Codex needs a file login (`~/.codex/auth.json`) or an API key; the launcher copies the login into a temporary home and writes back a refreshed one. Other flags pass through to the agent. Shell commands run without a permission prompt, so use the ports where you would let an agent run commands unattended: a container, a VM, a throwaway checkout. Codex keeps its sandbox (writes only in the task and temp dirs).

The Claude meter prices tokens at Opus 5.5 rates, so its dollar figure is off for other models. Codex and OpenCode subscriptions record no money, so give the list price: `FREEHAND_PRICES=<in>,<cached>,<out>` for Codex, `FREEHAND_PRICE=<in>,<cache read>,<cache write>,<out>` for OpenCode, in USD per million tokens. Each launcher's header lists what it changes and what it could not.

## Editable memory: `claude-freehand-memory`

Freehand lets the model edit its own conversation; Claude Code has no such feature. [`claude/claude-freehand-memory`](claude/claude-freehand-memory) adds it with the pieces Claude Code does have. Claude Code keeps a session as a JSONL file and rebuilds the conversation from that file on every `--resume`; a running process never re-reads it. So the runner runs one short segment at a time (`claude -p --max-turns N`), reads the updated session file between segments, and resumes it with a Freehand-style `[harness]` footer. In between, the model edits the file through [`claude/memory/memory_mcp.py`](claude/memory/memory_mcp.py), an MCP server with `memory_list`, `memory_read`, `memory_replace`, `memory_set`, `memory_delete`, `memory_insert`, `memory_summarize`, `memory_validate` and `memory_undo`.

```sh
./claude/claude-freehand-memory -p "fix the failing test in src/" --model claude-opus-5-5 --log-dir ./segments
#   --segment-turns N (default 1)   --max-segments N   --max-cost USD   --log-dir DIR (one session-file snapshot per segment)
```

- **Edits apply at the next segment.** The model keeps seeing the old text until then; the footer lists the edits that were applied.
- **Never malformed.** Every write is validated first (JSONL parses, parent chain intact, first message from the user, no blank text, each `tool_use` paired with its `tool_result`, signed thinking blocks untouched) and is atomic and backed up; a refused edit changes nothing. Tool calls and their results are deleted together. Messages after the latest `[harness]` line cannot be deleted or inserted into. The runner re-validates the file after every segment and keeps a snapshot.
- **Cost accounting.** The footer comes from Claude Code's own per-segment results, not from the transcript, because deleting history would otherwise make a transcript-based meter under-count. The `PostToolUse` meter hook is not used.
- **Tested:** `python3 claude/memory/test_memory.py` (18 offline checks). Edits that changed what a resumed model answered (replace, insert, delete, summarize), and a model deleting a tool exchange from its own history, were checked end to end with real runs.
- **Benchmark** (Claude Code 2.1.336, Opus 5.5, `--effort high`, 2026-12-04, 3 trials per task, 3 trials ran side by side; `bench/run.sh <task> cm <n>`, table by `bench/compare_cm.py`). cb and cf are the published runs above, from 2026-12-03 on 2.1.335:

| task | pass cb / cf / cm | cost cb → cf → cm | time cb → cf → cm |
| --- | --- | --- | --- |
| ci-wait | 3/3 / 3/3 / 3/3 | $0.37 → $0.16 → $0.15 | 53 s → 41 s → 43 s |
| csv-parse | 3/3 / 3/3 / 3/3 | $0.29 → $0.18 → $0.18 | 57 s → 51 s → 52 s |
| flaky-suite | 3/3 / 3/3 / 3/3 | $0.43 → $0.28 → $0.23 | 90 s → 85 s → 63 s |
| git-leak | 3/3 / 3/3 / 3/3 | $0.99 → $0.54 → $0.47 | 251 s → 173 s → 161 s |
| lru-ttl | 3/3 / 3/3 / 3/3 | $0.34 → $0.24 → $0.17 | 64 s → 66 s → 52 s |
| rate-limit | 3/3 / 3/3 / 3/3 | $0.75 → $0.38 → $0.34 | 309 s → 213 s → 579 s |
| **total** | | **$3.17** → **$1.78** → **$1.54** | **824 s** → **630 s** → **950 s** |

  **18/18 trials passed the hidden graders, all with every segment's session file valid. The model never called a `memory_*` tool in any of the 18 trials**, so this shows the runner and its overhead, not that editing history helps. The tasks are short: the largest context any trial reached was 27k tokens. [`bench/probes`](bench/probes) seeds sessions with 18k to 134k tokens of stale tool output and finds that Opus 5.5 does prune its history with these tools once it is large (from 40k tokens up in 12 of 13 runs), and that rewording the prompt like Freehand's (`claude/prompt.memory.freehand.md`, usable with `--prompt`) made no visible difference. Cost is in the same range as `claude-freehand` (−13% in total, with 3 trials per cell; I would not read it as a saving, and I do not know why it is lower). Total time is +51%, all from `rate-limit`: in 2 of 3 trials the model wrote a manual-clock test that never terminated, and Claude Code's headless Bash timeout let `bun test` spin for about 12 minutes (measured: 724 s for a deliberate hang, identical through a file or a pipe, so not specific to the runner). The third trial took 103 s. A same-day `claude-freehand` run of `rate-limit` ×3 took 220–247 s without a stall, so whether this arm makes that more likely is not settled by 5 vs 3 trials. Cost is Claude Code's own total (`total_cost_usd` is a running total across resumed segments; the runner reports the last value, not a sum).
- **Known issues.** `--max-turns` is a hidden Claude Code flag (works in 2.1.336, absent from `--help`). With Opus 5.5, an earlier, shorter wording of the tool descriptions made Anthropic's input safeguard flag the first message ("looks like a request for Claude's internal reasoning"); the descriptions here are the version that was not flagged. The tools list and edit the visible conversation only; thinking blocks are never shown or editable. If you see that error, it is the safeguard, not the runner. Needs `python3` besides `claude`.

## Benchmark

Six self-contained TypeScript/Bun repos in [`bench/tasks`](bench/tasks), each with a bug report (`TASK.md`), a hidden grader the agent never sees, and a reference fix. Before any trial, each grader was checked to fail the unfixed repo and pass the reference.

| task        | what the agent must do                                                                                         | hidden grader                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| ci-wait     | make a release gate keep waiting through a 5xx or connection failure, still fail fast on 4xx                    | interface tests                                                                                   |
| csv-parse   | fix quoting, CRLF and trailing-newline bugs to RFC 4180 plus stated edge cases                                 | 39 tests incl. a 300-table round-trip property test                                               |
| lru-ttl     | make a TTL+LRU cache follow its contract; the report names 2 bugs, there are 4                                 | model-based test, 1,000 random operation sequences                                                |
| rate-limit  | token bucket: no burst after refill, FIFO fairness, abort support                                               | virtual-clock tests plus a real-time smoke test                                                   |
| flaky-suite | find why a suite fails ~1 run in 4 in CI, per its bug report (shared state, module counters, local-time dates), and fix the causes | 3 time zones × 8 random seeds; fails if a test file lost tests or a test is skipped |
| git-leak    | tests run from a git hook inherit `GIT_DIR` and friends and corrupt the real repo; make every test safe, not just the reported one | whole suite under the hook's environment, as from a main checkout and from a linked worktree; HEAD, refs, local config and status must be unchanged |

**Arms.** Per agent, the default arm and the port, same model, same effort, headless, same task text, 3 trials per task per arm; both arms of a trial usually ran side by side. **Pass** is the hidden grader's exit code. **Time** is wall clock from start to exit. **Cost** is the tokens used at API list price (not a subscription bill), failed trials included. **Totals** are sums of the six per-task means.

- Claude Code 2.1.335, Claude Opus 5.5, `--effort high`, 2026-12-03. Cost is Claude Code's own `total_cost_usd`; Opus list prices applied to the token counts reproduce it (checked in `summarize.ts`).
- Codex CLI 0.173.0, gpt-6.2-astra, reasoning effort high, 2026-12-04. Codex reports tokens, not money: priced at [OpenAI's list price](https://developers.openai.com/api/docs/pricing), Standard tier: $8 input, $0.40 cached, $40 output per million tokens.
- OpenCode 2.4.3, Kimi K3.1 Pro through the OpenCode Go subscription, default variant, 2026-12-04. Priced at [Moonshot's list price](https://platform.kimi.ai/docs/pricing/chat): $2 input, $0.20 cached, $2 cache write, $10 output per million tokens.

### Results

<details open><summary><b>Claude Code</b>: claude-freehand cost 44% less, same bugs fixed</summary>

| task        | pass: default → freehand | cost: default → freehand | time: default → freehand |
| ----------- | ------------------------ | ------------------------ | ------------------------ |
| ci-wait     | 3/3 → 3/3                | $0.37 → $0.16 (−57%)     | 53 s → 41 s (−22%)       |
| csv-parse   | 3/3 → 3/3                | $0.29 → $0.18 (−38%)     | 57 s → 51 s (−11%)       |
| lru-ttl     | 3/3 → 3/3                | $0.34 → $0.24 (−30%)     | 64 s → 66 s (+3%)        |
| git-leak    | 3/3 → 3/3                | $0.99 → $0.54 (−45%)     | 251 s → 173 s (−31%)     |
| rate-limit  | 3/3 → 3/3                | $0.75 → $0.38 (−49%)     | 309 s → 213 s (−31%)     |
| flaky-suite | 3/3 → 3/3                | $0.43 → $0.28 (−36%)     | 90 s → 85 s (−5%)        |
| **total**   | **18/18 → 18/18**        | **$3.17 → $1.78 (−44%)** | **824 s → 630 s (−24%)** |

Two trials, one per arm and both on flaky-suite, ended without Claude Code's JSON result, so they have no cost record and were rerun. `flaky-suite-cf-1` (freehand) exited after 13 s with no output and no edits, so the grader failed it on the untouched repo. `flaky-suite-cb-3` (default) ran 87 s and passed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/overview.dark.svg">
  <img alt="Cost and wall time per task, claude-freehand vs default Claude Code: 44% cheaper, 24% faster in total" src="docs/overview.light.svg">
</picture>
</details>

<details open><summary><b>Codex</b>: codex-freehand cost 39% less, same bugs fixed</summary>

| task        | pass: default → freehand | cost: default → freehand | time: default → freehand |
| ----------- | ------------------------ | ------------------------ | ------------------------ |
| ci-wait     | 3/3 → 3/3                | $0.18 → $0.12 (−34%)     | 53 s → 46 s (−14%)       |
| csv-parse   | 3/3 → 3/3                | $0.23 → $0.12 (−46%)     | 60 s → 54 s (−9%)        |
| lru-ttl     | 3/3 → 3/3                | $0.30 → $0.12 (−59%)     | 109 s → 60 s (−45%)      |
| git-leak    | 3/3 → 3/3                | $0.50 → $0.39 (−23%)     | 187 s → 202 s (+8%)      |
| rate-limit  | 3/3 → 3/3                | $0.34 → $0.21 (−38%)     | 126 s → 113 s (−10%)     |
| flaky-suite | 3/3 → 3/3                | $0.29 → $0.16 (−44%)     | 83 s → 82 s (±0%)        |
| **total**   | **18/18 → 18/18**        | **$1.84 → $1.13 (−39%)** | **618 s → 558 s (−10%)** |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/codex/cost.dark.svg">
  <img alt="Mean cost per task, codex-freehand vs default Codex" src="docs/codex/cost.light.svg">
</picture>
</details>

<details open><summary><b>OpenCode</b>: opencode-freehand cost 32% less and passed 2 more trials</summary>

| task        | pass: default → freehand | cost: default → freehand | time: default → freehand |
| ----------- | ------------------------ | ------------------------ | ------------------------ |
| ci-wait     | 3/3 → 3/3                | $0.15 → $0.10 (−34%)     | 102 s → 76 s (−26%)      |
| csv-parse   | 3/3 → 3/3                | $0.17 → $0.15 (−10%)     | 134 s → 123 s (−8%)      |
| lru-ttl     | 3/3 → 3/3                | $0.18 → $0.15 (−13%)     | 131 s → 127 s (−3%)      |
| git-leak    | **1/3** → 3/3            | $0.51 → $0.30 (−41%)     | 348 s → 263 s (−24%)     |
| rate-limit  | 3/3 → 3/3                | $0.37 → $0.25 (−31%)     | 354 s → 240 s (−32%)     |
| flaky-suite | 3/3 → 3/3                | $0.28 → $0.17 (−39%)     | 201 s → 143 s (−29%)     |
| **total**   | **16/18 → 18/18**        | **$1.65 → $1.13 (−32%)** | **1270 s → 971 s (−24%)** |

Default OpenCode failed git-leak twice: both times it cleared the git variables only in the hook script, while the task asks that no test can touch the real repo under the hook's environment; the grader runs the suite under that environment and the release tests failed (`git diff main..HEAD`: unknown revision). One opencode-freehand shell call (in `flaky-suite-of-2`) was refused because it set its working directory outside the task (`external_directory`, which the default arm's auto-approval allows); the trial still passed. The launcher now allows it, as the default arm does.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/opencode/cost.dark.svg">
  <img alt="Mean cost per task, opencode-freehand vs default OpenCode" src="docs/opencode/cost.light.svg">
</picture>
</details>

Means of 3 trials; totals are sums of the per-task means. Per-trial numbers: [`bench/results/SUMMARY.md`](bench/results/SUMMARY.md). Raw: [`results.jsonl`](bench/results/results.jsonl), and per run in [`bench/results/runs`](bench/results/runs) the agent's diff (tracked files; new files are listed in `.status`), the grader output and the usage record. Wall-time charts per agent: [Claude Code](docs/time.light.svg), [Codex](docs/codex/time.light.svg), [OpenCode](docs/opencode/time.light.svg).

### Where the saving comes from

| arm | model calls per trial | input tokens per call | input cost per trial | output cost per trial |
| --- | --- | --- | --- | --- |
| Claude Code (default) | 9.3 | 48K | $0.29 | $0.24 |
| claude-freehand | 7.6 | 12K | $0.12 | $0.17 |
| Codex (default) | 9.1 | 21K | $0.18 | $0.13 |
| codex-freehand | 8.2 | 6K | $0.08 | $0.11 |
| OpenCode (default) | 13.2 | 22K | $0.12 | $0.15 |
| opencode-freehand | 9.6 | 11K | $0.07 | $0.12 |

Input includes cached tokens; output includes reasoning. Model calls are model requests (for Claude Code counted from its session transcripts; its `num_turns` counts more). The two effects the Freehand paper names show up in every agent, in different proportions:

- **Less input per call.** Every call resends the system prompt and tool schemas along with the conversation so far. Input per call falls 75% in Claude Code, 74% in Codex and 50% in OpenCode, and input cost per trial 59%, 55% and 47%. Most of that is the default prompt and tool schemas the ports drop (the ports' prompts are ~200 words), though the prefix was not measured separately from the conversation. Prompt caching makes a repeated prefix cheaper, not free: a cache hit is still billed at the cache-read price.
- **Fewer calls.** 18% fewer in Claude Code, 28% in OpenCode, 10% in Codex. In Codex 82% of the saving is input cost; OpenCode gains more from fewer calls. Output cost drops 16–26% everywhere; why (fewer calls, less text per call) was not isolated.

The paper found the first-party harness winning again with lower-tier models. OpenCode is not first-party for Kimi K3.1 Pro, so this run does not test that claim; it shows the port helping an open-weights model in a third-party harness.

### Limits

- 6 tasks × 3 trials per arm is a small sample, on one model per agent at one effort level. Each port is compared only with its own agent's default; differences between agents mix the harness with the model.
- All tasks are single-repo TypeScript bug fixes of minutes, not hours. Long tasks, where compaction and missing Read/Edit tools may matter more, are untested.
- Claude Code and Codex passed every scored trial in both arms, so for them this measures cost and time at equal pass rate, not capability. OpenCode's 16/18 vs 18/18 is two trials on one task, which both arms solved at least once.
- Arms mostly ran concurrently on one machine, which adds noise to wall time.
- Codex and OpenCode cost is computed from tokens at list price; their subscriptions record none. Codex reported no cache-write tokens in any trial.
- OpenCode's default arm can delegate to subagents, whose tokens its JSON event stream would not show; no default trial delegated (`summarize.ts` refuses such a row).
- The meters are approximate: OpenCode's footer lags one model turn and skips failed calls; Codex's first footer can read turn 0 before its usage record is written, and a command still running gets no footer until it ends; Claude's prices at Opus 5.5 rates.
- No ablation: the prompt, the single tool and the meter were not measured separately.

### Reproduce

Also needs git and python3. Each trial spends real model usage: about $0.1–1 per trial at list price.

```sh
cd bench
d=$(mktemp -d)/u && ./prepare.sh lru-ttl $d && tasks/lru-ttl/hidden/grade.sh $d              # unfixed: grader fails
d=$(mktemp -d)/r && ./prepare.sh lru-ttl $d --reference && tasks/lru-ttl/hidden/grade.sh $d  # reference: passes
mv results results.published && mkdir results   # start an empty log, or your trials mix with ours
for i in 1 2 3; do ./run.sh lru-ttl xf $i & ./run.sh lru-ttl xb $i & wait; done          # arms: cb/cf, xb/xf, ob/of
bun sanitize.ts && bun summarize.ts                                                          # tables + charts
```

Arms: `cb`/`cf` Claude Code default/port, `xb`/`xf` Codex, `ob`/`of` OpenCode. `run.sh` copies the task into a fresh temp git repo, runs the arm, grades it, and appends one line to `results/results.jsonl`; [`usage.py`](bench/usage.py) turns each agent's output into the same usage record. `summarize.ts` regenerates `SUMMARY.md` and every chart from that file, and reports only tasks that have both arms of an agent. A further arm, `fh`, runs Freehand itself in Docker (`bench/Dockerfile`) through an OpenRouter proxy (`bench/proxy.ts`); it is not part of the results above.

## License

MIT. Each `prompt.md` is adapted from Freehand's prompt, © Microsoft Corporation, MIT; see [LICENSE](LICENSE).
