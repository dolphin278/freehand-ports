"""Editable session memory for Claude Code.

Claude Code stores a session as a JSONL file (~/.claude/projects/<proj>/<session>.jsonl).
Each line is a node in a parentUuid-linked chain. One API message is spread over several
lines (all lines of an assistant message share message.id; parallel tool results are
sibling lines). This module presents the file as API-level messages, applies edits, and
refuses to write anything that fails the format validator.
"""
import copy, fcntl, glob, hashlib, json, os, re, shutil, time, uuid
from datetime import datetime, timezone
from pathlib import Path

CONFIG_DIR = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
BACKUP_DIR = CONFIG_DIR / "memory-backups"
TOOL_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
CHAIN_TYPES = ("user", "assistant", "attachment", "system")
BLOCK_TYPES = {"text", "tool_use", "tool_result", "thinking", "redacted_thinking", "image", "document"}


class MemoryError_(Exception):
    """Operation refused; message is shown to the model."""


# --------------------------------------------------------------------------- locating
def find_transcript(session_id=None, cwd=None):
    session_id = session_id or os.environ.get("CLAUDE_CODE_SESSION_ID")
    root = CONFIG_DIR / "projects"
    if session_id:
        hits = glob.glob(str(root / "*" / f"{session_id}.jsonl"))
        if not hits:
            raise MemoryError_(f"no transcript for session {session_id} under {root}")
        return Path(hits[0])
    # fallback: newest transcript of this cwd's project dir
    cwd = cwd or os.getcwd()
    proj = root / re.sub(r"[^A-Za-z0-9]", "-", cwd)
    files = sorted(proj.glob("*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not files:
        raise MemoryError_("cannot determine the session: set CLAUDE_CODE_SESSION_ID or pass session_id")
    return files[0]


# --------------------------------------------------------------------------- parsing
class Line:
    __slots__ = ("obj", "raw", "dirty")

    def __init__(self, obj, raw=None):
        self.obj, self.raw, self.dirty = obj, raw, raw is None

    def dump(self):
        if self.dirty or self.raw is None:
            return json.dumps(self.obj, ensure_ascii=False, separators=(",", ":"))
        return self.raw


class Transcript:
    def __init__(self, text=""):
        self.lines = []
        for n, raw in enumerate(text.split("\n"), 1):
            if raw.strip():
                try:
                    obj = json.loads(raw)
                except json.JSONDecodeError as e:
                    raise MemoryError_(f"line {n} is not valid JSON ({e}); refusing to touch the file")
                if not isinstance(obj, dict):
                    raise MemoryError_(f"line {n} is not a JSON object")
                self.lines.append(Line(obj, raw))

    def dumps(self):
        return "".join(l.dump() + "\n" for l in self.lines)

    def clone(self):
        t = Transcript()
        t.lines = [Line(copy.deepcopy(l.obj), l.raw) for l in self.lines]
        for a, b in zip(self.lines, t.lines):
            b.dirty = a.dirty
        return t

    # -- graph ---------------------------------------------------------------
    def uuid_index(self):
        return {l.obj["uuid"]: i for i, l in enumerate(self.lines) if isinstance(l.obj.get("uuid"), str)}

    def active(self):
        """(set of active line indexes, leaf index). Leaf = last chain line; the active set is its
        ancestor chain plus tool_result side branches hanging off assistant lines on that chain."""
        idx = self.uuid_index()
        leaf = None
        for i in range(len(self.lines) - 1, -1, -1):
            o = self.lines[i].obj
            if o.get("uuid") and o.get("type") in CHAIN_TYPES and not o.get("isSidechain"):
                leaf = i
                break
        path, cur = [], leaf
        seen = set()
        while cur is not None and cur not in seen:
            seen.add(cur)
            path.append(cur)
            p = self.lines[cur].obj.get("parentUuid")
            cur = idx.get(p) if p else None
        active = set(path)
        path_uuids = {self.lines[i].obj["uuid"] for i in path}
        for i, l in enumerate(self.lines):
            o = l.obj
            if i in active or o.get("type") != "user" or o.get("isSidechain"):
                continue
            c = (o.get("message") or {}).get("content")
            if isinstance(c, list) and c and all(isinstance(b, dict) and b.get("type") == "tool_result" for b in c):
                if o.get("sourceToolAssistantUUID") in path_uuids or o.get("parentUuid") in path_uuids:
                    active.add(i)
        return active, leaf

    # -- messages --------------------------------------------------------------
    def messages(self):
        """API-level messages: [{role, lines:[idx], msgid, key}] in conversation order."""
        active, _ = self.active()
        msgs, by_aid, result_of = [], {}, {}
        tool_owner = {}  # tool_use id -> assistant message

        def is_result_line(o):
            c = (o.get("message") or {}).get("content")
            return isinstance(c, list) and c and all(isinstance(b, dict) and b.get("type") == "tool_result" for b in c)

        for i in sorted(active):
            o = self.lines[i].obj
            t = o.get("type")
            if t == "assistant" and isinstance(o.get("message"), dict):
                aid = o["message"].get("id") or o["uuid"]
                m = by_aid.get(aid)
                if m is None:
                    m = {"role": "assistant", "lines": [], "msgid": aid}
                    by_aid[aid] = m
                    msgs.append(m)
                m["lines"].append(i)
                c = o["message"].get("content")
                for b in c if isinstance(c, list) else []:
                    if isinstance(b, dict) and b.get("type") == "tool_use":
                        tool_owner[b.get("id")] = m
            elif t == "user" and isinstance(o.get("message"), dict):
                if is_result_line(o):
                    owner = None
                    for b in o["message"]["content"]:
                        owner = tool_owner.get(b.get("tool_use_id")) or owner
                    if owner is not None:
                        r = result_of.get(id(owner))
                        if r is None:
                            r = {"role": "user", "lines": [], "msgid": None}
                            result_of[id(owner)] = r
                            msgs.insert(msgs.index(owner) + 1, r)
                        r["lines"].append(i)
                        continue
                msgs.append({"role": "user", "lines": [i], "msgid": None})
        for m in msgs:
            m["key"] = self.lines[m["lines"][0]].obj["uuid"][:8]
        return msgs

    def blocks(self, m):
        """[(line_idx, block_idx|None, block_dict)] for a message. String user content -> idx None."""
        out = []
        for li in m["lines"]:
            c = self.lines[li].obj["message"].get("content")
            if isinstance(c, str):
                out.append((li, None, {"type": "text", "text": c}))
            elif isinstance(c, list):
                for bi, b in enumerate(c):
                    out.append((li, bi, b))
        return out

    def real_prompt_positions(self, msgs):
        pos = []
        for n, m in enumerate(msgs):
            if m["role"] != "user":
                continue
            bl = self.blocks(m)
            if any(b.get("type") != "tool_result" for _, _, b in bl):
                pos.append(n)
        return pos

    def tail_start(self, msgs):
        """Index of the first message of the current turn (structure there is locked)."""
        p = self.real_prompt_positions(msgs)
        return p[-1] if p else len(msgs)


# --------------------------------------------------------------------------- validation
def validate(t: Transcript):
    errs = []
    idx = {}
    for i, l in enumerate(t.lines):
        u = l.obj.get("uuid")
        if isinstance(u, str):
            if u in idx:
                errs.append(f"duplicate uuid {u[:8]} (lines {idx[u]+1} and {i+1})")
            idx[u] = i
    for i, l in enumerate(t.lines):
        o = l.obj
        if o.get("type") in CHAIN_TYPES and "uuid" in o:
            p = o.get("parentUuid")
            if p is not None and p not in idx:
                errs.append(f"line {i+1} ({o['uuid'][:8]}): parentUuid {str(p)[:8]} does not exist")
        if "leafUuid" in o and o["leafUuid"] not in idx:
            errs.append(f"line {i+1}: leafUuid {str(o['leafUuid'])[:8]} does not exist")
    for i in range(len(t.lines)):  # cycles
        seen, cur = set(), i
        while cur is not None:
            if cur in seen:
                errs.append(f"parent cycle through line {i+1}")
                break
            seen.add(cur)
            p = t.lines[cur].obj.get("parentUuid")
            cur = idx.get(p) if p else None
    if errs:
        return errs
    msgs = t.messages()
    if not msgs:
        return ["conversation is empty"]
    if msgs[0]["role"] != "user":
        errs.append("conversation must start with a user message")
    tail_open = None  # tolerate unanswered tool_use only in the final assistant message
    if msgs[-1]["role"] == "assistant":
        tail_open = len(msgs) - 1
    seen_ids = set()
    for n, m in enumerate(msgs):
        name = f"message #{n+1} ({m['key']})"
        bl = t.blocks(m)
        if not bl:
            errs.append(f"{name}: empty content")
            continue
        uses, results = [], []
        for _, _, b in bl:
            if not isinstance(b, dict) or b.get("type") not in BLOCK_TYPES:
                errs.append(f"{name}: invalid block {str(b)[:60]}")
                continue
            ty = b["type"]
            if ty == "text":
                if not isinstance(b.get("text"), str) or not b["text"].strip():
                    errs.append(f"{name}: empty/blank text block (the API rejects these)")
            elif ty == "tool_use":
                if m["role"] != "assistant":
                    errs.append(f"{name}: tool_use in a user message")
                if not (isinstance(b.get("id"), str) and TOOL_ID_RE.match(b["id"])) or not b.get("name") or not isinstance(b.get("input"), dict):
                    errs.append(f"{name}: malformed tool_use")
                else:
                    if b["id"] in seen_ids:
                        errs.append(f"{name}: duplicate tool_use id {b['id']}")
                    seen_ids.add(b["id"])
                    uses.append(b["id"])
            elif ty == "tool_result":
                if m["role"] != "user":
                    errs.append(f"{name}: tool_result in an assistant message")
                if not isinstance(b.get("tool_use_id"), str):
                    errs.append(f"{name}: tool_result without tool_use_id")
                c = b.get("content")
                if not (c is None or isinstance(c, (str, list))):
                    errs.append(f"{name}: tool_result content must be string or list")
                results.append(b.get("tool_use_id"))
            elif ty == "thinking":
                if not b.get("signature") or "thinking" not in b:
                    errs.append(f"{name}: thinking block lost its signature")
        if m["role"] == "assistant":
            nxt = msgs[n + 1] if n + 1 < len(msgs) else None
            want = set(uses)
            if want:
                got = set()
                if nxt is not None and nxt["role"] == "user":
                    got = {b.get("tool_use_id") for _, _, b in t.blocks(nxt) if b.get("type") == "tool_result"}
                if n != tail_open and want != got:
                    errs.append(f"{name}: tool_use ids {sorted(want - got)} have no result in the next message")
                elif n == tail_open and not want >= got:
                    pass
        else:
            if results:
                prev = msgs[n - 1] if n > 0 else None
                prev_uses = set()
                if prev is not None and prev["role"] == "assistant":
                    prev_uses = {b.get("id") for _, _, b in t.blocks(prev) if b.get("type") == "tool_use"}
                orphan = set(results) - prev_uses
                if orphan:
                    errs.append(f"{name}: tool_result for {sorted(orphan)} has no tool_use in the previous message")
    return errs


def thinking_fingerprint(t: Transcript):
    out = {}
    for l in t.lines:
        o = l.obj
        c = (o.get("message") or {}).get("content") if o.get("type") == "assistant" else None
        if isinstance(c, list):
            for bi, b in enumerate(c):
                if isinstance(b, dict) and b.get("type") in ("thinking", "redacted_thinking"):
                    out[(o["uuid"], bi)] = hashlib.sha1(json.dumps(b, sort_keys=True).encode()).hexdigest()
    return out


# --------------------------------------------------------------------------- operations
def resolve(t, msgs, ref):
    ref = str(ref).strip().lstrip("#")
    if re.fullmatch(r"\d+", ref):
        n = int(ref)
        if not 1 <= n <= len(msgs):
            raise MemoryError_(f"no message #{n} (conversation has {len(msgs)})")
        return n - 1
    hits = [n for n, m in enumerate(msgs) if any(t.lines[li].obj["uuid"].startswith(ref) for li in m["lines"])]
    if len(hits) != 1:
        raise MemoryError_(f"ref '{ref}' matches {len(hits)} messages; use the number or a longer id")
    return hits[0]


def slots(t, m):
    """Editable text slots: [(label, block_idx_in_message, get, set)]. Thinking is never editable."""
    out = []
    for n, (li, bi, b) in enumerate(t.blocks(m)):
        line = t.lines[li]
        ty = b.get("type")

        def mark(line=line):
            line.dirty = True

        if ty == "text":
            def get(b=b, line=line, bi=bi):
                return line.obj["message"]["content"] if bi is None else b["text"]

            def put(v, b=b, line=line, bi=bi):
                if bi is None:
                    line.obj["message"]["content"] = v
                else:
                    b["text"] = v
                line.dirty = True
            out.append((f"b{n}:text", n, get, put))
        elif ty == "tool_result":
            c = b.get("content")
            if isinstance(c, str):
                def put(v, b=b, line=line):
                    b["content"] = v
                    line.dirty = True
                out.append((f"b{n}:tool_result", n, lambda b=b: b["content"], put))
            elif isinstance(c, list):
                for k, item in enumerate(c):
                    if isinstance(item, dict) and item.get("type") == "text":
                        def put(v, item=item, line=line):
                            item["text"] = v
                            line.dirty = True
                        out.append((f"b{n}:tool_result[{k}]", n, lambda item=item: item["text"], put))
        elif ty == "tool_use":
            def get(b=b):
                return json.dumps(b["input"], ensure_ascii=False)

            def put(v, b=b, line=line):
                try:
                    val = json.loads(v)
                except json.JSONDecodeError as e:
                    raise MemoryError_(f"edited tool_use input is no longer valid JSON: {e}")
                if not isinstance(val, dict):
                    raise MemoryError_("tool_use input must stay a JSON object")
                b["input"] = val
                line.dirty = True
            out.append((f"b{n}:tool_use.input", n, get, put))
    return out


def op_replace(t, ref, old, new, replace_all=False):
    if not old:
        raise MemoryError_("'old' must be non-empty")
    msgs = t.messages()
    n = resolve(t, msgs, ref)
    hits = [(lab, g, p) for lab, _, g, p in slots(t, msgs[n]) if old in g()]
    total = sum(g().count(old) for _, g, _ in hits)
    if total == 0:
        raise MemoryError_(f"text not found in message #{n+1} (thinking blocks are read-only)")
    if total > 1 and not replace_all:
        raise MemoryError_(f"'old' occurs {total} times in message #{n+1}; add context or pass replace_all=true")
    for lab, g, p in hits:
        p(g().replace(old, new))
    return f"replaced {total} occurrence(s) in message #{n+1}"


def op_set(t, ref, text, block=None):
    msgs = t.messages()
    n = resolve(t, msgs, ref)
    sl = [s for s in slots(t, msgs[n]) if s[0].endswith(":text")]
    if block is not None:
        sl = [s for s in sl if s[1] == int(block)]
    if len(sl) != 1:
        raise MemoryError_(f"message #{n+1} has {len(sl)} candidate text blocks; pass block=<index> (see memory_read)")
    sl[0][3](text)
    return f"set text of block {sl[0][1]} in message #{n+1}"


def _tool_ids(t, m, kind):
    key = "id" if kind == "tool_use" else "tool_use_id"
    return {b.get(key) for _, _, b in t.blocks(m) if b.get("type") == kind}


def _closure(t, msgs, picked):
    picked = set(picked)
    while True:
        add = set()
        for n in picked:
            m = msgs[n]
            if m["role"] == "assistant":
                ids = _tool_ids(t, m, "tool_use")
                if ids and n + 1 < len(msgs):
                    add.add(n + 1)
            else:
                ids = _tool_ids(t, m, "tool_result")
                if ids and n > 0:
                    add.add(n - 1)
        if add <= picked:
            return sorted(picked)
        picked |= add


def _delete_lines(t, kill):
    """Remove line indexes, re-parent survivors to the nearest surviving ancestor."""
    kill = set(kill)
    idx = t.uuid_index()
    dead = {t.lines[i].obj["uuid"]: i for i in kill if t.lines[i].obj.get("uuid")}

    def heir(u):
        seen = set()
        while u in dead and u not in seen:
            seen.add(u)
            u = t.lines[dead[u]].obj.get("parentUuid")
        return u

    for i, l in enumerate(t.lines):
        if i in kill:
            continue
        o = l.obj
        for field in ("parentUuid", "leafUuid"):
            u = o.get(field)
            if isinstance(u, str) and u in dead:
                o[field] = heir(u)
                l.dirty = True
    t.lines = [l for i, l in enumerate(t.lines) if i not in kill]


def op_delete(t, refs):
    msgs = t.messages()
    picked = _closure(t, msgs, [resolve(t, msgs, r) for r in refs])
    ts = t.tail_start(msgs)
    if any(n >= ts for n in picked):
        raise MemoryError_(f"messages from #{ts+1} on belong to the current turn; structural edits there are locked")
    kill = [li for n in picked for li in msgs[n]["lines"]]
    _delete_lines(t, kill)
    return f"deleted messages {[n+1 for n in picked]} ({len(kill)} transcript lines); tool_use/tool_result partners removed together"


def _template(t, role, before_idx):
    for i in range(before_idx, -1, -1):
        o = t.lines[i].obj
        if o.get("type") == role and "message" in o:
            return o
    for l in t.lines:
        if l.obj.get("type") in ("user", "assistant"):
            return l.obj
    raise MemoryError_("transcript has no messages to copy session fields from")


def _ts(prev, k):
    try:
        base = datetime.fromisoformat(prev.replace("Z", "+00:00")).timestamp()
    except Exception:
        base = time.time()
    return datetime.fromtimestamp(base + 0.001 * k, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{int((base + 0.001*k) % 1 * 1000):03d}Z"


def _new_lines(t, parent_uuid, items, after_pos):
    """Build line dicts for [{'role','text'}]."""
    ctx_src = None
    for l in t.lines:
        if "sessionId" in l.obj and l.obj.get("type") in ("user", "assistant"):
            ctx_src = l.obj
            break
    ctx = {k: ctx_src[k] for k in ("userType", "entrypoint", "cwd", "sessionId", "version", "gitBranch") if ctx_src and k in ctx_src}
    prev_ts = t.lines[after_pos].obj.get("timestamp") or datetime.now(timezone.utc).isoformat()
    model = None
    for i in range(after_pos, -1, -1):
        m = (t.lines[i].obj.get("message") or {})
        if t.lines[i].obj.get("type") == "assistant" and m.get("model"):
            model = m["model"]
            break
    out, parent = [], parent_uuid
    for k, it in enumerate(items, 1):
        role, text = it.get("role"), it.get("text")
        if role not in ("user", "assistant") or not isinstance(text, str) or not text.strip():
            raise MemoryError_("each inserted message needs role 'user'|'assistant' and non-blank text")
        u = str(uuid.uuid4())
        o = {"parentUuid": parent, "isSidechain": False}
        if role == "user":
            o.update({"promptId": str(uuid.uuid4()), "type": "user", "message": {"role": "user", "content": text}})
        else:
            o.update({"message": {"model": model or "claude-sonnet-5-5", "id": "msg_mem" + uuid.uuid4().hex[:24], "type": "message",
                                  "role": "assistant", "content": [{"type": "text", "text": text}], "stop_reason": "end_turn",
                                  "stop_sequence": None, "usage": {"input_tokens": 0, "output_tokens": 0}},
                      "type": "assistant"})
        o.update({"uuid": u, "timestamp": _ts(prev_ts, k)})
        o.update(ctx)
        out.append(Line(o))
        parent = u
    return out


def _insert_after_message(t, msgs, n, items):
    m = msgs[n]
    last = max(m["lines"])
    last_uuid = t.lines[last].obj["uuid"]
    new = _new_lines(t, last_uuid, items, last)
    # re-parent the chain continuation (children of the message's last line) onto the new tail
    for i, l in enumerate(t.lines):
        if l.obj.get("parentUuid") == last_uuid and i not in m["lines"]:
            l.obj["parentUuid"] = new[-1].obj["uuid"]
            l.dirty = True
    t.lines[last + 1:last + 1] = new
    return len(new)


def op_insert(t, after, items):
    if not items:
        raise MemoryError_("nothing to insert")
    msgs = t.messages()
    n = resolve(t, msgs, after)
    if n >= t.tail_start(msgs):
        raise MemoryError_("cannot insert inside the current turn")
    if msgs[n]["role"] == "assistant" and _tool_ids(t, msgs[n], "tool_use"):
        raise MemoryError_("cannot insert between a tool_use and its tool_result; insert after the result message")
    k = _insert_after_message(t, msgs, n, items)
    return f"inserted {k} message(s) after message #{n+1}"


def op_summarize(t, first, last, summary):
    if not isinstance(summary, str) or not summary.strip():
        raise MemoryError_("summary must be non-blank")
    msgs = t.messages()
    a, b = resolve(t, msgs, first), resolve(t, msgs, last)
    if a > b:
        a, b = b, a
    picked = _closure(t, msgs, range(a, b + 1))
    if picked != list(range(a, b + 1)):
        raise MemoryError_(f"range cuts through a tool call; use messages #{picked[0]+1}..#{picked[-1]+1}")
    if b >= t.tail_start(msgs):
        raise MemoryError_("range reaches into the current turn; structural edits there are locked")
    # insert the summary (as a user message) after the range, then delete the range
    k = _insert_after_message(t, msgs, b, [{"role": "user", "text": summary}])
    msgs2 = t.messages()
    kill = [li for n in range(a, b + 1) for li in msgs[n]["lines"]]
    _delete_lines(t, kill)
    return f"replaced messages #{a+1}..#{b+1} with one summary message"


# --------------------------------------------------------------------------- persistence
class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.sid = self.path.stem
        self.bdir = BACKUP_DIR / self.sid

    def read(self):
        st = self.path.stat()
        return Transcript(self.path.read_text(encoding="utf-8")), (st.st_size, st.st_mtime_ns)

    def apply(self, fn, retries=5):
        """Run fn(transcript) -> message. Writes only if the result validates; atomic; backs up."""
        self.bdir.mkdir(parents=True, exist_ok=True)
        lock = open(self.bdir / ".lock", "w")
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            for _ in range(retries):
                t, sig = self.read()
                before = validate(t)
                if before:
                    raise MemoryError_("transcript is already invalid, refusing to edit:\n- " + "\n- ".join(before[:10]))
                think = thinking_fingerprint(t)
                work = t.clone()
                msg = fn(work)
                after = validate(work)
                if after:
                    raise MemoryError_("edit rejected, result would be invalid; nothing was written:\n- " + "\n- ".join(after[:10]))
                think_after = thinking_fingerprint(work)
                for k, v in think_after.items():
                    if think.get(k) != v:
                        raise MemoryError_("edit rejected: it would alter a signed thinking block")
                # round-trip: serialized text must re-parse to something that validates identically
                text = work.dumps()
                re_errs = validate(Transcript(text))
                if re_errs:
                    raise MemoryError_("edit rejected, serialization check failed:\n- " + "\n- ".join(re_errs[:5]))
                st = self.path.stat()
                if (st.st_size, st.st_mtime_ns) != sig:
                    continue  # the live session appended meanwhile: redo on fresh content
                stamp = time.strftime("%Y%m%dT%H%M%S") + f"-{int(time.time()*1000)%1000:03d}"
                bk = self.bdir / f"{stamp}.jsonl"
                shutil.copy2(self.path, bk)
                tmp = self.path.with_name(self.path.name + ".memtmp")
                with open(tmp, "w", encoding="utf-8") as f:
                    f.write(text)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, self.path)
                (self.bdir / f"{stamp}.meta.json").write_text(json.dumps({"post_len": len(text.encode()), "post_sha": hashlib.sha1(text.encode()).hexdigest(), "op": msg}))
                for old in sorted(self.bdir.glob("*.jsonl"))[:-50]:
                    old.unlink(missing_ok=True)
                    old.with_suffix(".meta.json").unlink(missing_ok=True)
                return msg
            raise MemoryError_("transcript kept changing underneath (live session is writing); retry")
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)
            lock.close()

    def undo(self):
        baks = sorted(self.bdir.glob("*.jsonl"))
        if not baks:
            raise MemoryError_("no backups for this session")
        bk = baks[-1]
        meta = json.loads(bk.with_suffix(".meta.json").read_text())
        cur = self.path.read_bytes()
        n = meta["post_len"]
        if len(cur) < n or hashlib.sha1(cur[:n]).hexdigest() != meta["post_sha"]:
            raise MemoryError_("transcript changed after the last edit in a way undo cannot merge; restore manually from " + str(bk))
        tail = cur[n:]  # lines the live session appended after our edit survive the undo
        data = bk.read_bytes() + tail
        if validate(Transcript(data.decode())):
            raise MemoryError_("restored transcript would not validate; restore manually from " + str(bk))
        tmp = self.path.with_name(self.path.name + ".memtmp")
        tmp.write_bytes(data)
        os.replace(tmp, self.path)
        bk.unlink()
        bk.with_suffix(".meta.json").unlink(missing_ok=True)
        return f"restored state before: {meta['op']} (kept {len(tail)} bytes appended since)"


# --------------------------------------------------------------------------- presentation
def preview(b, n):
    ty = b.get("type")
    if ty == "text":
        s = b["text"]
    elif ty == "tool_use":
        s = f"{b.get('name')}({json.dumps(b.get('input'), ensure_ascii=False)})"
    elif ty == "tool_result":
        c = b.get("content")
        s = c if isinstance(c, str) else " ".join(i.get("text", "") for i in (c or []) if isinstance(i, dict))
        s = "→ " + s
    else:
        s = f"[{ty}]"
        return s
    s = " ".join(s.split())
    return s if len(s) <= n else s[:n] + "…"


def render_list(t, start=1, count=None, chars=100):
    msgs = t.messages()
    ts = t.tail_start(msgs)
    end = len(msgs) if count is None else min(len(msgs), start - 1 + count)
    out = [f"{len(msgs)} messages (current turn starts at #{ts+1}; structural edits locked there)"]
    for n in range(max(start, 1) - 1, end):
        m = msgs[n]
        parts = [f"{preview(b, chars)}" for _, _, b in t.blocks(m)]
        lock = " 🔒" if n >= ts else ""
        out.append(f"#{n+1} [{m['key']}] {m['role']}{lock}: " + " | ".join(parts))
    return "\n".join(out)


def render_message(t, ref):
    msgs = t.messages()
    n = resolve(t, msgs, ref)
    out = [f"message #{n+1} [{msgs[n]['key']}] role={msgs[n]['role']}"]
    for k, (_, _, b) in enumerate(t.blocks(msgs[n])):
        if b.get("type") in ("thinking", "redacted_thinking"):
            out.append(f"block {k} (thinking, read-only, {len(b.get('thinking',''))} chars)")
        else:
            out.append(f"block {k} " + json.dumps(b, ensure_ascii=False, indent=1))
    return "\n".join(out)
