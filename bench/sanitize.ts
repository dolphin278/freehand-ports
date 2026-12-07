#!/usr/bin/env bun
/**
 * Make bench/results/runs publishable: for each <id>.out (claude --output-format json, Freehand --json, or the Codex /
 * OpenCode JSON event stream), write <id>.json with only the fields the results use, and replace machine-specific temp
 * paths with <tmp> in every published file. Raw .out/.err stay local (.gitignore).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const RUNS = join(import.meta.dir, "results/runs");
const PROJECTS = join(homedir(), ".claude/projects");
const scrub = (s: string): string =>
  s
    .replace(/\/private\/var\/folders\/[^\s"'\\]*?\/T\/[^\s"'\\/]*/g, "<tmp>")
    .replace(/\/var\/folders\/[^\s"'\\]*?\/T\/[^\s"'\\/]*/g, "<tmp>")
    .replace(/\/private\/tmp\/claude-\d+\/[^\s"'\\]*?\/scratchpad/g, "<scratchpad>")
    .replace(/\/(Users|home)\/[^/\s"'\\]+/g, "~");

const KEEP = ["result", "is_error", "num_turns", "duration_ms", "duration_api_ms", "total_cost_usd", "stop_reason"] as const;
const USAGE = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"] as const;

for (const f of readdirSync(RUNS)) {
  const p = join(RUNS, f);
  if (f.endsWith(".out") && /-(x[bf]|o[bf])-\d+\.out$/.test(f)) {
    // Codex --json / OpenCode --format json event streams: keep the usage events and the final reply.
    const ev: Record<string, unknown>[] = [];
    for (const l of readFileSync(p, "utf8").split("\n")) {
      try {
        ev.push(JSON.parse(l) as Record<string, unknown>);
      } catch {
        /* partial line of a run in progress */
      }
    }
    const part = (e: Record<string, unknown>) => (e["part"] ?? {}) as Record<string, unknown>;
    const item = (e: Record<string, unknown>) => (e["item"] ?? {}) as Record<string, unknown>;
    const out = /-x[bf]-/.test(f)
      ? {
          turns: ev.filter((e) => e["type"] === "turn.completed").map((e) => e["usage"]),
          result: ev.filter((e) => e["type"] === "item.completed" && item(e)["type"] === "agent_message").map((e) => item(e)["text"]).at(-1),
        }
      : {
          steps: ev.filter((e) => e["type"] === "step_finish").map((e) => ({ reason: part(e)["reason"], tokens: part(e)["tokens"] })),
          result: ev.filter((e) => e["type"] === "text").map((e) => part(e)["text"]).at(-1),
        };
    writeFileSync(join(RUNS, f.replace(/\.out$/, ".json")), scrub(JSON.stringify(out, null, 2)) + "\n");
  } else if (f.endsWith(".out") && /-f[hxo]-\d+\.out$/.test(f)) {
    // Freehand --json: the last line is the result; count bash calls whose command names its own transcript.json.
    const ls = readFileSync(p, "utf8").trim().split("\n");
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(ls.at(-1) ?? "") as Record<string, unknown>;
    } catch {
      continue;
    }
    const mentions = ls.filter((l) => l.includes('"tool_start"') && l.includes("transcript.json")).length;
    const out = { status: d["status"], model: d["model"], usage: d["usage"], transcript_mentions: mentions, result: d["summary"] };
    writeFileSync(join(RUNS, f.replace(/\.out$/, ".json")), scrub(JSON.stringify(out, null, 2)) + "\n");
  } else if (f.endsWith(".out")) {
    const last = readFileSync(p, "utf8").trim().split("\n").at(-1) ?? "";
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(last) as Record<string, unknown>; // claude --output-format json: one object
    } catch {
      continue; // run still in progress or crashed; nothing to publish
    }
    const out: Record<string, unknown> = {};
    for (const k of KEEP) out[k] = d[k];
    const u = (d["usage"] ?? {}) as Record<string, unknown>;
    out["usage"] = Object.fromEntries(USAGE.map((k) => [k, u[k]]));
    // num_turns is not the number of model requests; count distinct assistant message ids in the run's
    // local session transcript (Claude Code saves it under ~/.claude/projects/<encoded task dir>/).
    const id = f.replace(/\.out$/, "");
    const dirs = readdirSync(PROJECTS).filter((x) => x.endsWith(`-${id}`));
    if (dirs.length === 1) {
      const ids = new Set<string>();
      for (const t of readdirSync(join(PROJECTS, dirs[0]!)).filter((x) => x.endsWith(".jsonl")))
        for (const l of readFileSync(join(PROJECTS, dirs[0]!, t), "utf8").split("\n")) {
          try {
            const e = JSON.parse(l) as { type?: string; message?: { id?: string } };
            if (e.type === "assistant" && e.message?.id) ids.add(e.message.id);
          } catch {
            /* not a JSON line */
          }
        }
      out["model_requests"] = ids.size;
    } else {
      // keep a count published earlier when the transcript is no longer on this machine
      try {
        const prev = JSON.parse(readFileSync(join(RUNS, `${id}.json`), "utf8")) as Record<string, unknown>;
        if (typeof prev["model_requests"] === "number") out["model_requests"] = prev["model_requests"];
      } catch {
        /* none */
      }
    }
    writeFileSync(join(RUNS, f.replace(/\.out$/, ".json")), scrub(JSON.stringify(out, null, 2)) + "\n");
  } else if (/\.(diff|grade|status)$/.test(f)) {
    const s = readFileSync(p, "utf8");
    const t = scrub(s);
    if (t !== s) writeFileSync(p, t);
  }
}
