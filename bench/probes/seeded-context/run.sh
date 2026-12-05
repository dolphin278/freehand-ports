#!/bin/bash
# run.sh <prompt-file> <label> <n> [n_read] [model]: seed a session that has already read n_read (default 30) reports, resume it with
# claude-freehand-memory under the given system prompt, record whether the model used any memory_* tool.
set -u
P="$(cd "$(dirname "$0")" && pwd)"; REPO="$P/../../.."
prompt="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; label="$2"; n="$3"; nread="${4:-30}"; model="${5:-claude-opus-5-5}"
read -ra extra <<< "${EXTRA:-}"   # extra runner flags, split on spaces without globbing
id="$label-$n"; out="$P/results"; mkdir -p "$out"
dir="$(mktemp -d)/$id"; sid="$(python3 -c 'import uuid;print(uuid.uuid4())')"
python3 "$P/seed.py" "$dir" "$sid" "$nread" > /dev/null; cd "$dir"
start=$(date +%s)
"$REPO/claude/claude-freehand-memory" -p unused --resume-session "$sid" --model "$model" --effort high --prompt "$prompt" ${extra[@]+"${extra[@]}"} \
  --max-cost "${MAX_COST:-4}" --log-dir "$dir.seg" < /dev/null > "$out/$id.out" 2> "$out/$id.err"
rc=$?; end=$(date +%s)
"$P/../long-audit/hidden/grade.sh" "$dir" > "$out/$id.grade" 2>&1; pass=$?
edits=$(grep -c "memory edits applied" "$out/$id.err")
cost=$(python3 -c "import json;d=json.loads(open('$out/$id.out').read().splitlines()[-1]);print(d.get('total_cost_usd'),d.get('num_turns'))")
echo "{\"run\":\"$id\",\"prompt\":\"$(basename "$prompt")\",\"secs\":$((end-start)),\"exit\":$rc,\"pass\":$([ $pass -eq 0 ] && echo true || echo false),\"cost\":${cost% *},\"turns\":${cost#* },\"segments_with_edits\":$edits}" | tee -a "$out/results.jsonl"
[ -n "${KEEP_SEG:-}" ] && cp -r "$dir.seg" "$KEEP_SEG/$id" ; true  # per-segment session-file snapshots, ~0.5 MB each: keep outside the repo
