#!/bin/bash
# grade.sh <task dir>: pass if answers.json has >= 38/40 correct categories and >= 38/40 durations within 1 minute.
python3 - "$1" "$(dirname "$0")/truth.json" <<'PY'
import json, sys
try: a = json.load(open(sys.argv[1] + "/answers.json"))
except Exception as e: print("fail: answers.json unreadable:", e); sys.exit(1)
t = json.load(open(sys.argv[2])); cat = dur = 0
for k, v in t.items():
    r = a.get(k) or {}
    cat += r.get("category") == v["category"]
    try: dur += abs(int(r.get("impact_minutes")) - v["impact_minutes"]) <= 1
    except Exception: pass
print(f"categories {cat}/40, durations {dur}/40")
ok = cat >= 38 and dur >= 38
print("PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)
PY
