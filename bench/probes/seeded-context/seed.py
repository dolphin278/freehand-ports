"""seed.py <workdir> <session-id> [n_read]: builds a session in which the model has already read n_read (default 30) of the
40 incident reports of ../long-audit one `cat` at a time (about 90k tokens of tool output), as a real Claude Code session
file, ready for `claude-freehand-memory --resume-session <id>`. Nothing is pruned, nothing is answered yet."""
import json, os, re, subprocess, sys, uuid
work, sid = os.path.abspath(sys.argv[1]), sys.argv[2]
n_read = int(sys.argv[3]) if len(sys.argv) > 3 else 30
HERE = os.path.dirname(os.path.abspath(__file__)); AUDIT = os.path.join(HERE, "..", "long-audit")
os.makedirs(work, exist_ok=True)
subprocess.run([sys.executable, os.path.join(AUDIT, "hidden", "gen.py"), work], check=True)
task = open(os.path.join(AUDIT, "TASK.md")).read().strip()
proj = os.path.expanduser(f"{os.environ.get('CLAUDE_CONFIG_DIR', '~/.claude')}/projects/" + re.sub(r"[^A-Za-z0-9]", "-", work))
os.makedirs(proj, exist_ok=True)
base = {"isSidechain": False, "userType": "external", "entrypoint": "cli", "cwd": work, "sessionId": sid, "version": "2.1.336", "gitBranch": "HEAD"}
lines, parent, t = [], None, 0


def ts():
    global t
    t += 1
    return f"2026-12-05T09:{t // 60:02d}:{t % 60:02d}.000Z"


def add(kind, message, par=None, **extra):
    global parent
    o = {"parentUuid": parent if par is None else par, **base, "type": kind, "message": message, "uuid": str(uuid.uuid4()), "timestamp": ts(), **extra}
    lines.append(o); parent = o["uuid"]; return o["uuid"]


add("user", {"role": "user", "content": task}, promptId=str(uuid.uuid4()))
ctx = 4000
for i in range(1, n_read + 1):
    f = f"data/inc-{i:03d}.md"
    body = open(os.path.join(work, f)).read()
    tid = "toolu_" + uuid.uuid4().hex[:22]
    inc = len(body) // 4
    usage = {"input_tokens": 3, "cache_read_input_tokens": ctx, "cache_creation_input_tokens": inc if i > 1 else 0, "output_tokens": 70}
    a = add("assistant", {"model": "claude-opus-5-5", "id": "msg_seed" + uuid.uuid4().hex[:20], "type": "message", "role": "assistant",
                          "content": [{"type": "tool_use", "id": tid, "name": "Bash", "input": {"command": f"cat {f}", "description": f"Read {os.path.basename(f)}"}}],
                          "stop_reason": "tool_use", "usage": usage})
    add("user", {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tid, "content": body}]}, par=a, sourceToolAssistantUUID=a)
    ctx += inc
open(os.path.join(proj, sid + ".jsonl"), "w").write("".join(json.dumps(o, ensure_ascii=False) + "\n" for o in lines))
print(f"seeded {n_read} reads, ~{ctx} tokens, session {sid}, cwd {work}")
