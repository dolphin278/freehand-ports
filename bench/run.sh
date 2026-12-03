#!/bin/bash
# run.sh <task> <arm> <n>: one trial. Arms:
#   fh  FreeHand (Docker image `freehand-bench`, model calls through ./proxy.ts on :8787)
#   cb  Claude Code, default prompt and tools, no user/project settings, no MCP
#   cf  Claude Code via ../claude/claude-freehand
# Every arm: Claude Opus 5.5, effort high. Appends one JSON line to results/results.jsonl.
set -u
BENCH="$(cd "$(dirname "$0")" && pwd)"
task="$1"; arm="$2"; n="$3"; id="$task-$arm-$n"
out="$BENCH/results/runs"; mkdir -p "$out"
[ -e "$out/$id.grade" ] && { echo "$id already recorded in $out; use a new trial number or an empty results/" >&2; exit 2; }
dir="$(mktemp -d)/$id"
"$BENCH/prepare.sh" "$task" "$dir"
prompt="$(cat "$BENCH/tasks/$task/TASK.md")"
echo "$id" > "$BENCH/results/current-run"
start=$(date +%s)
case "$arm" in
  fh)
    docker run --rm -v "$dir:/task" -e OPENROUTER_API_KEY=via-proxy \
      --add-host=openrouter.ai.bench:host-gateway freehand-bench \
      freehand --json --provider openai-chat --api-base http://openrouter.ai.bench:8787/api/v1 \
        --api-key-env OPENROUTER_API_KEY --model anthropic/claude-opus-5.5 --effort high -p "$prompt" \
      > "$out/$id.out" 2> "$out/$id.err" ;;
  cb)
    (cd "$dir" && claude -p "$prompt" --model claude-opus-5-5 --effort high --output-format json \
      --setting-sources "" --strict-mcp-config \
      --allowedTools Bash Read Edit Write Grep Glob < /dev/null \
      > "$out/$id.out" 2> "$out/$id.err") ;;
  cf)
    (cd "$dir" && "$BENCH/../claude/claude-freehand" -p "$prompt" --model claude-opus-5-5 --effort high \
      --output-format json < /dev/null > "$out/$id.out" 2> "$out/$id.err") ;;
  *) echo "unknown arm $arm" >&2; exit 2 ;;
esac
end=$(date +%s)
: > "$BENCH/results/current-run"
"$BENCH/tasks/$task/hidden/grade.sh" "$dir" > "$out/$id.grade" 2>&1
pass=$?
(cd "$dir" && git status --short > "$out/$id.status" && git diff > "$out/$id.diff")
cost=$(python3 - "$out/$id.out" <<'EOF'
import json, sys
t = open(sys.argv[1]).read().strip().splitlines()
try:
    d = json.loads(t[-1])
except Exception:
    print("null"); sys.exit()
if "usage" in d and "cost_usd" in d.get("usage", {}):   # FreeHand --json
    u = d["usage"]; print(json.dumps({"cost": u["cost_usd"], "calls": u["model_calls"], "in": u["input_tokens"], "cached": u["cached_tokens"], "out": u["output_tokens"]}))
else:                                                   # claude --output-format json
    u = d.get("usage", {}); print(json.dumps({"cost": d.get("total_cost_usd"), "calls": d.get("num_turns"), "in": u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0), "cached": u.get("cache_read_input_tokens"), "out": u.get("output_tokens"), "error": d.get("is_error")}))
EOF
)
line="{\"run\":\"$id\",\"task\":\"$task\",\"arm\":\"$arm\",\"secs\":$((end-start)),\"pass\":$([ $pass -eq 0 ] && echo true || echo false),\"usage\":$cost}"
echo "$line" | tee -a "$BENCH/results/results.jsonl"
