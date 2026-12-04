import glob, json, os, shutil, sys, tempfile
tmp = tempfile.mkdtemp()
os.environ["CLAUDE_CONFIG_DIR"] = tmp          # backups go to a sandbox
import memory_core as M



def build():
    """Synthetic session shaped like a real one: parallel tool calls, a signed thinking block, three user turns."""
    import uuid as _u
    L, state = [], {"t": 0, "parent": None}
    base = {"isSidechain": False, "userType": "external", "entrypoint": "cli", "cwd": "/w", "sessionId": "s-1", "version": "2.1.336", "gitBranch": "HEAD"}

    def add(kind, message, parent=None, **extra):
        state["t"] += 1
        o = {"parentUuid": state["parent"] if parent is None else parent, **base, "type": kind, "message": message,
             "uuid": str(_u.uuid4()), "timestamp": f"2026-12-04T10:00:{state['t']:02d}.000Z", **extra}
        L.append(o)
        return o["uuid"]

    def user(text):
        state["parent"] = add("user", {"role": "user", "content": text})

    def asst(mid, blocks):
        for b in blocks:
            state["parent"] = add("assistant", {"model": "m", "id": mid, "type": "message", "role": "assistant", "content": [b],
                                                "stop_reason": "end_turn", "usage": {"input_tokens": 1, "output_tokens": 1}})
        return [o["uuid"] for o in L[-len(blocks):]]

    def results(uses, outs):
        last = None
        for uid, tid, out in zip(uses, ["tA", "tB"] if len(uses) == 2 else ["tC"], outs):
            last = add("user", {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tid, "content": out}]}, parent=uid, sourceToolAssistantUUID=uid)
        state["parent"] = last

    user("Run two echo calls in parallel, then report.")
    u = asst("msg_1", [{"type": "thinking", "thinking": "plan", "signature": "SIG123"}, {"type": "text", "text": "I'll start by looking."},
                       {"type": "tool_use", "id": "tA", "name": "Bash", "input": {"command": "echo ONE-red"}},
                       {"type": "tool_use", "id": "tB", "name": "Bash", "input": {"command": "echo TWO-blue"}}])
    results(u[-2:], ["ONE-red", "TWO-blue"])
    asst("msg_2", [{"type": "text", "text": "The outputs were ONE-red and TWO-blue."}])
    user("Remember: the launch codeword is TANGO-88. Reply 'noted'.")
    asst("msg_3", [{"type": "text", "text": "noted"}])
    user("Run echo THREE-green and report it.")
    u = asst("msg_4", [{"type": "tool_use", "id": "tC", "name": "Bash", "input": {"command": "echo THREE-green"}}])
    results(u, ["THREE-green"])
    asst("msg_5", [{"type": "text", "text": "The output was THREE-green."}])
    path = os.path.join(tmp, "synthetic.jsonl")
    open(path, "w").write("".join(json.dumps(o) + "\n" for o in L))
    return path


LAB2 = MAIN = build()

n_pass = 0


def fresh(src=LAB2, name="s.jsonl"):
    p = os.path.join(tmp, name)
    shutil.copy(src, p)
    return M.Store(p)


def expect_refused(st, fn, why):
    global n_pass
    before = open(st.path, "rb").read()
    try:
        st.apply(fn)
    except M.MemoryError_ as e:
        assert open(st.path, "rb").read() == before, "refused edit still changed the file!"
        n_pass += 1
        print("ok   refused:", why, "->", str(e).splitlines()[0][:90])
        return
    raise AssertionError("should have been refused: " + why)


def ok(msg):
    global n_pass
    n_pass += 1
    print("ok  ", msg)


# 1 replace: only the targeted line changes, bytes elsewhere identical
st = fresh()
orig = open(st.path).read().split("\n")
st.apply(lambda t: M.op_replace(t, "5", "TANGO-88", "ZULU-9"))
new = open(st.path).read().split("\n")
diff = [i for i, (a, b) in enumerate(zip(orig, new)) if a != b]
assert len(orig) == len(new) and len(diff) == 1 and "ZULU-9" in new[diff[0]]
t, _ = st.read(); assert M.validate(t) == []
ok(f"replace changes exactly 1 of {len(orig)} lines, result valid")

# 2 ambiguity / absence
expect_refused(st, lambda t: M.op_replace(t, "3", "echo", "x") if False else M.op_replace(t, "3", "zzz-not-there", "x"), "text absent")
st2 = fresh()
expect_refused(st2, lambda t: M.op_replace(t, "3", "-", "+"), "ambiguous match (needs replace_all)")
st2.apply(lambda t: M.op_replace(t, "3", "-", "+", True)); ok("replace_all on ambiguous match")

# 3 blank text would be rejected by the API -> validator blocks it
expect_refused(fresh(), lambda t: M.op_set(t, "5", "   "), "blank user text")

# 4 delete: tool_use + results go together, partner closure
st = fresh()
r = st.apply(lambda t: M.op_delete(t, ["2"]))
t, _ = st.read(); assert M.validate(t) == [] and len(t.messages()) == 8, len(t.messages())
ok("delete assistant tool_use msg also removed its parallel results: " + r.split(";")[0])

# 5 delete that would leave conversation starting with assistant
expect_refused(fresh(), lambda t: M.op_delete(t, ["1"]), "deleting first user msg leaves assistant first")
# 6 current-turn structure locked
expect_refused(fresh(), lambda t: M.op_delete(t, ["8"]), "structural edit in current turn")
expect_refused(fresh(), lambda t: M.op_insert(t, "8", [{"role": "user", "text": "x"}]), "insert in current turn")
expect_refused(fresh(), lambda t: M.op_insert(t, "2", [{"role": "user", "text": "x"}]), "insert between tool_use and result")

# 7 insert synthetic exchange; chain stays linked
st = fresh()
st.apply(lambda t: M.op_insert(t, "6", [{"role": "user", "text": "My favourite colour is teal."}, {"role": "assistant", "text": "Noted: teal."}]))
t, _ = st.read(); assert M.validate(t) == []
ms = t.messages(); assert len(ms) == 12 and ms[6]["role"] == "user" and ms[7]["role"] == "assistant"
ok("insert user+assistant pair mid-history, 12 messages, chain valid")

# 8 summarize a range containing a parallel tool call
st = fresh()
st.apply(lambda t: M.op_summarize(t, "1", "4", "Earlier: printed ONE-red and TWO-blue via two Bash calls."))
t, _ = st.read(); assert M.validate(t) == []; assert len(t.messages()) == 7
ok("summarize #1..#4 into one message (10 -> 7 messages)")
expect_refused(fresh(), lambda t: M.op_summarize(t, "1", "2", "x"), "range cutting a tool call in half")

# 9 undo is exact, and keeps what the live session appended afterwards
st = fresh(); base = open(st.path, "rb").read()
st.apply(lambda t: M.op_delete(t, ["2"]))
st.undo(); assert open(st.path, "rb").read() == base; ok("undo restores byte-identical file")
st.apply(lambda t: M.op_delete(t, ["2"]))
with open(st.path, "a") as f: f.write(json.dumps({"type": "queue-operation", "operation": "enqueue", "sessionId": "x"}) + "\n")
st.undo(); assert open(st.path, "rb").read() == base + (json.dumps({"type": "queue-operation", "operation": "enqueue", "sessionId": "x"}) + "\n").encode()
ok("undo keeps lines appended by the live session after the edit")

# 10 signed thinking blocks survive untouched
st = fresh(MAIN, "main.jsonl")
before = [l for l in open(st.path).read().split("\n") if '"thinking"' in l and '"signature"' in l]
st.apply(lambda t: M.op_replace(t, "2", "I'll start by looking", "I will begin by looking"))
after = [l for l in open(st.path).read().split("\n") if '"thinking"' in l and '"signature"' in l]
assert before == after and len(before) > 0; ok(f"{len(before)} signed thinking lines byte-identical after edit of neighbouring text")
expect_refused(st, lambda t: M.op_replace(t, "2", "plan", "x"), "thinking text is read-only/unmatchable")

# 11 corrupt file refused up front
bad = os.path.join(tmp, "bad.jsonl"); open(bad, "w").write(open(LAB2).read() + "{not json\n")
try: M.Store(bad).apply(lambda t: "x"); raise AssertionError
except M.MemoryError_: ok("corrupt JSON line: refuse to touch file")

print(f"\n{n_pass} checks passed")
