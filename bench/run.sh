#!/bin/bash
# run.sh <task> <arm> <n>: one trial. Arms:
#   fh  FreeHand + Claude Opus 5.5 (Docker image `freehand-bench`, model calls through ./proxy.ts on :8787)
#   fx  FreeHand + gpt-6.2-astra, effort high (as the Codex arms)
#   fo  FreeHand + Kimi K3.1 Pro, default effort (as the OpenCode arms)
#   cb  Claude Code, default prompt and tools, no user/project settings, no MCP
#   cf  Claude Code via ../claude/claude-freehand
#   xb  Codex, default prompt and tools (../codex/codex-freehand --stock: same isolation, no user config)
#   xf  Codex via ../codex/codex-freehand
#   ob  OpenCode, default `build` agent (../opencode/opencode-stock: same isolation, no user config)
#   of  OpenCode via ../opencode/opencode-freehand
# Models: Claude arms Claude Opus 5.5, effort high; Codex arms gpt-6.2-astra, reasoning effort high;
# OpenCode arms Kimi K3.1 Pro (OpenCode Go), default variant. Appends one JSON line to results/results.jsonl.
set -u
BENCH="$(cd "$(dirname "$0")" && pwd)"
task="$1"; arm="$2"; n="$3"; id="$task-$arm-$n"
out="$BENCH/results/runs"; mkdir -p "$out"
[ -e "$out/$id.grade" ] && { echo "$id already recorded in $out; use a new trial number or an empty results/" >&2; exit 2; }
dir="$(mktemp -d)/$id"
"$BENCH/prepare.sh" "$task" "$dir"
prompt="$(cat "$BENCH/tasks/$task/TASK.md")"
case "$arm" in f?) echo "$id" > "$BENCH/results/current-run" ;; esac   # read by proxy.ts, Freehand arms only
start=$(date +%s)
case "$arm" in
  fh|fx|fo)
    case "$arm" in
      fh) fhm=(--model anthropic/claude-opus-5.5 --effort high) ;;
      fx) fhm=(--model openai/gpt-6.2-astra --effort high) ;;
      fo) fhm=(--model moonshotai/kimi-k3.1-pro) ;;
    esac
    docker run --rm -v "$dir:/task" -e OPENROUTER_API_KEY=via-proxy \
      --add-host=openrouter.ai.bench:host-gateway freehand-bench \
      freehand --json --provider openai-chat --api-base http://openrouter.ai.bench:8787/api/v1 \
        --api-key-env OPENROUTER_API_KEY "${fhm[@]}" -p "$prompt" \
      > "$out/$id.out" 2> "$out/$id.err" ;;
  cb)
    (cd "$dir" && claude -p "$prompt" --model claude-opus-5-5 --effort high --output-format json \
      --setting-sources "" --strict-mcp-config \
      --allowedTools Bash Read Edit Write Grep Glob < /dev/null \
      > "$out/$id.out" 2> "$out/$id.err") ;;
  cf)
    (cd "$dir" && "$BENCH/../claude/claude-freehand" -p "$prompt" --model claude-opus-5-5 --effort high \
      --output-format json < /dev/null > "$out/$id.out" 2> "$out/$id.err") ;;
  xb|xf)
    stock=(); [ "$arm" = xb ] && stock=(--stock)
    (cd "$dir" && FREEHAND_CODEX_HOME="$dir.codex" FREEHAND_PRICES=8,0.4,40 "$BENCH/../codex/codex-freehand" ${stock[@]+"${stock[@]}"} exec --json \
      -m gpt-6.2-astra -c model_reasoning_effort='"high"' "$prompt" < /dev/null > "$out/$id.out" 2> "$out/$id.err") ;;
  ob|of)
    launcher=opencode-freehand; [ "$arm" = ob ] && launcher=opencode-stock
    (cd "$dir" && FREEHAND_PRICE=2,0.2,2,10 "$BENCH/../opencode/$launcher" -m opencode-go/kimi-k3.1-pro --format json "$prompt" \
      < /dev/null > "$out/$id.out" 2> "$out/$id.err") ;;
  *) echo "unknown arm $arm" >&2; exit 2 ;;
esac
rc=$?
end=$(date +%s)
case "$arm" in f?) : > "$BENCH/results/current-run" ;; esac
# /usr/bin first: a git wrapper earlier in PATH (one that injects -c user.name, say) changes what the graders see.
PATH="/usr/bin:$PATH" "$BENCH/tasks/$task/hidden/grade.sh" "$dir" > "$out/$id.grade" 2>&1
pass=$?
(cd "$dir" && git status --short > "$out/$id.status" && git add -A -N && git diff > "$out/$id.diff")   # -N: new files in the diff too
cost=$(python3 "$BENCH/usage.py" "$arm" "$out/$id.out" "$dir.codex")
rm -rf "$dir.codex"
line="{\"run\":\"$id\",\"task\":\"$task\",\"arm\":\"$arm\",\"secs\":$((end-start)),\"exit\":$rc,\"pass\":$([ $pass -eq 0 ] && echo true || echo false),\"usage\":$cost}"
echo "$line" | tee -a "$BENCH/results/results.jsonl"
