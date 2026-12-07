"""usage.py <arm> <stdout file> [codex home]: one trial's usage as a JSON object, or null when the harness
exited without a usage record. Every arm reports the same fields:
  cost    USD. Claude Code's own total_cost_usd; Codex and OpenCode Go record no money, so their tokens are
          priced here at the model's list price (sources in the README).
  calls   model calls (Claude Code: num_turns; Codex: token_usage_record events in the rollout;
          OpenCode: step_finish events)
  in      input tokens, cached included    cached  cache-read tokens    out  output tokens, reasoning included
  tools   completed tool items by type (Codex: --json item types; OpenCode: tool names). The --json stream
          reports only the root session: a stock OpenCode run that delegates (task/subagent tool) would miss
          its child sessions' tokens, so summarize.ts refuses such a row.
"""
import glob, json, sys

arm, path = sys.argv[1], sys.argv[2]
home = sys.argv[3] if len(sys.argv) > 3 else ""
lines = [l for l in open(path).read().splitlines() if l.strip()]

# USD per million tokens, Standard tier, prompts under 272K (OpenAI) / any length (Moonshot).
GPT_6_2_ASTRA = {"in": 8.0, "cached": 0.40, "write": 10.0, "out": 40.0}   # write = 30-minute cache write
KIMI_K3_1_PRO = {"in": 2.0, "cached": 0.20, "write": 2.0, "out": 10.0}    # write = 5-minute cache write


def claude():
    d = json.loads(lines[-1])
    u = d.get("usage", {})
    return {"cost": d.get("total_cost_usd"), "calls": d.get("num_turns"),
            "in": u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0),
            "cached": u.get("cache_read_input_tokens"), "write": u.get("cache_creation_input_tokens"),
            "out": u.get("output_tokens"), "error": d.get("is_error")}


def freehand():  # FreeHand --json (the fh arm)
    u = json.loads(lines[-1])["usage"]
    return {"cost": u["cost_usd"], "calls": u["model_calls"], "in": u["input_tokens"], "cached": u["cached_tokens"], "out": u["output_tokens"]}


def codex():
    # Tokens: the --json stream's turn.completed totals (input includes cached, output includes reasoning).
    # Model calls: token_usage_record events in the run's rollout, which must sum to the same tokens.
    tools, tot, done = {}, None, False
    for l in lines:
        e = json.loads(l)
        if e.get("type") == "turn.completed":
            done = True
            u = e["usage"]
            tot = {k: (tot or {}).get(k, 0) + u.get(k, 0) for k in ("input_tokens", "cached_input_tokens", "cache_write_input_tokens", "output_tokens", "reasoning_output_tokens")}
        if e.get("type") == "item.completed":
            t = e["item"].get("type")
            if t not in ("agent_message", "reasoning", "error"):
                tools[t] = tools.get(t, 0) + 1
    if not done:
        return None
    recs = []
    for f in glob.glob(f"{home}/sessions/*/*/*/rollout-*.jsonl"):
        for l in open(f):
            e = json.loads(l)
            if e.get("type") == "token_usage_record":
                recs.append(e["payload"]["usage"])
    calls = len(recs) if recs and sum(r.get("input_tokens", 0) for r in recs) == tot["input_tokens"] else None
    p = GPT_6_2_ASTRA
    fresh = tot["input_tokens"] - tot["cached_input_tokens"] - tot["cache_write_input_tokens"]
    cost = (fresh * p["in"] + tot["cached_input_tokens"] * p["cached"] + tot["cache_write_input_tokens"] * p["write"] + tot["output_tokens"] * p["out"]) / 1e6
    return {"cost": cost, "calls": calls, "in": tot["input_tokens"], "cached": tot["cached_input_tokens"],
            "write": tot["cache_write_input_tokens"], "out": tot["output_tokens"], "reasoning": tot["reasoning_output_tokens"], "tools": tools}


def opencode():
    t = {"input": 0, "read": 0, "write": 0, "output": 0, "reasoning": 0}
    steps, tools, recorded, reason = 0, {}, 0.0, None
    for l in lines:
        e = json.loads(l)
        p = e.get("part", {})
        if e.get("type") == "step_finish":
            steps += 1
            k = p["tokens"]
            recorded += p.get("cost", 0) or 0
            reason = p.get("reason")
            t["input"] += k["input"]; t["output"] += k["output"]; t["reasoning"] += k["reasoning"]
            t["read"] += k["cache"]["read"]; t["write"] += k["cache"]["write"]
        elif e.get("type") == "tool_use":
            tools[p["tool"]] = tools.get(p["tool"], 0) + 1
    if steps == 0 or reason != "stop":   # a run that ends on a tool-calls step was cut off
        return None
    pr = KIMI_K3_1_PRO
    # OpenCode's tokens.input excludes cache reads and writes; output excludes reasoning.
    cost = (t["input"] * pr["in"] + t["read"] * pr["cached"] + t["write"] * pr["write"] + (t["output"] + t["reasoning"]) * pr["out"]) / 1e6
    return {"cost": cost, "calls": steps, "in": t["input"] + t["read"] + t["write"], "cached": t["read"], "write": t["write"],
            "out": t["output"] + t["reasoning"], "reasoning": t["reasoning"], "tools": tools, "recorded_cost": recorded}


try:
    r = {"fh": freehand, "fx": freehand, "fo": freehand, "cb": claude, "cf": claude, "xb": codex, "xf": codex, "ob": opencode, "of": opencode}[arm]()
except Exception:
    r = None
print(json.dumps(r))
