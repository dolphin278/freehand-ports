#!/usr/bin/env python3
"""MCP stdio server (no dependencies) exposing editable Claude Code session memory.

Register:  claude mcp add memory -- python3 /path/to/memory_mcp.py
Target session: $CLAUDE_CODE_SESSION_ID (set by Claude Code), or the `session_id` tool argument.
"""
import json, sys, traceback
import memory_core as M

SESSION_NOTE = ("Edits are written to the session transcript on disk and validated first. A running Claude Code "
                "process keeps its old in-memory history; the edit is what the model sees after the session is "
                "next resumed (claude --resume / --continue, or the next turn of a per-turn driver).")

SID = {"session_id": {"type": "string", "description": "Optional. Defaults to the current session."}}


def tool(name, desc, props, required=()):
    return {"name": name, "description": desc,
            "inputSchema": {"type": "object", "properties": {**props, **SID}, "required": list(required)}}


TOOLS = [
    tool("memory_list", "List the conversation history as numbered API messages (#n, short id, role, block previews). "
         "Use first to find what to edit. Messages marked 🔒 belong to the current turn: text edits allowed, structural edits not.",
         {"start": {"type": "integer"}, "count": {"type": "integer"}, "preview_chars": {"type": "integer"}}),
    tool("memory_read", "Show one message in full, block by block (needed to pick `block` for memory_set).",
         {"ref": {"type": "string", "description": "message number (#n) or id prefix"}}, ["ref"]),
    tool("memory_replace", "Exact-text replace inside one message (text, tool_result output, tool_use input). Thinking blocks are read-only. "
         "Fails if `old` is absent or ambiguous (unless replace_all). " + SESSION_NOTE,
         {"ref": {"type": "string"}, "old": {"type": "string"}, "new": {"type": "string"}, "replace_all": {"type": "boolean"}},
         ["ref", "old", "new"]),
    tool("memory_set", "Overwrite one text block of a message. " + SESSION_NOTE,
         {"ref": {"type": "string"}, "text": {"type": "string"}, "block": {"type": "integer"}}, ["ref", "text"]),
    tool("memory_delete", "Delete messages. A tool_use and its tool_result are always removed together. Not allowed in the current turn. " + SESSION_NOTE,
         {"refs": {"type": "array", "items": {"type": "string"}}}, ["refs"]),
    tool("memory_insert", "Insert synthetic messages after a message. `messages` = [{role:'user'|'assistant', text}]. "
         "Not between a tool_use and its result, not in the current turn. " + SESSION_NOTE,
         {"after": {"type": "string"}, "messages": {"type": "array", "items": {"type": "object", "properties": {
             "role": {"type": "string", "enum": ["user", "assistant"]}, "text": {"type": "string"}}, "required": ["role", "text"]}}},
         ["after", "messages"]),
    tool("memory_summarize", "Replace an inclusive range of messages with one user message holding `summary` (manual compaction). "
         "The range must not cut a tool call in half. " + SESSION_NOTE,
         {"first": {"type": "string"}, "last": {"type": "string"}, "summary": {"type": "string"}}, ["first", "last", "summary"]),
    tool("memory_validate", "Check the transcript against the format rules (chain, tool pairing, block shapes).", {}),
    tool("memory_undo", "Undo the most recent memory edit (lines the live session appended since are kept).", {}),
]


def call(name, a):
    path = M.find_transcript(a.get("session_id"))
    st = M.Store(path)
    if name == "memory_list":
        t, _ = st.read()
        return M.render_list(t, a.get("start") or 1, a.get("count"), a.get("preview_chars") or 100)
    if name == "memory_read":
        t, _ = st.read()
        return M.render_message(t, a["ref"])
    if name == "memory_validate":
        t, _ = st.read()
        e = M.validate(t)
        return "valid" if not e else "INVALID:\n- " + "\n- ".join(e)
    if name == "memory_undo":
        return st.undo()
    fns = {
        "memory_replace": lambda t: M.op_replace(t, a["ref"], a["old"], a["new"], bool(a.get("replace_all"))),
        "memory_set": lambda t: M.op_set(t, a["ref"], a["text"], a.get("block")),
        "memory_delete": lambda t: M.op_delete(t, a["refs"]),
        "memory_insert": lambda t: M.op_insert(t, a["after"], a["messages"]),
        "memory_summarize": lambda t: M.op_summarize(t, a["first"], a["last"], a["summary"]),
    }
    if name not in fns:
        raise M.MemoryError_(f"unknown tool {name}")
    return st.apply(fns[name]) + "\n(transcript validated and written; takes effect on next resume)"


def reply(id_, result=None, error=None):
    m = {"jsonrpc": "2.0", "id": id_}
    m["error" if error else "result"] = error or result
    sys.stdout.write(json.dumps(m) + "\n")
    sys.stdout.flush()


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        method, id_ = req.get("method"), req.get("id")
        if id_ is None:
            continue  # notification
        if method == "initialize":
            reply(id_, {"protocolVersion": (req.get("params") or {}).get("protocolVersion", "2025-06-18"),
                        "capabilities": {"tools": {}}, "serverInfo": {"name": "editable-memory", "version": "0.1.0"}})
        elif method == "tools/list":
            reply(id_, {"tools": TOOLS})
        elif method == "tools/call":
            p = req.get("params") or {}
            try:
                text, err = call(p.get("name"), p.get("arguments") or {}), False
            except M.MemoryError_ as e:
                text, err = f"REFUSED: {e}", True
            except KeyError as e:
                text, err = f"REFUSED: missing argument {e}", True
            except Exception:
                text, err = "internal error:\n" + traceback.format_exc(limit=3), True
            reply(id_, {"content": [{"type": "text", "text": text}], "isError": err})
        elif method == "ping":
            reply(id_, {})
        else:
            reply(id_, error={"code": -32601, "message": f"method not found: {method}"})


if __name__ == "__main__":
    main()
