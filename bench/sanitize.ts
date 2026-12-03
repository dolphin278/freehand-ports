#!/usr/bin/env bun
/**
 * Make bench/results/runs publishable: for each <id>.out (claude --output-format json),
 * write <id>.json with only the fields the results use, and replace machine-specific temp
 * paths with <tmp> in every published file. Raw .out/.err stay local (.gitignore).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RUNS = join(import.meta.dir, "results/runs");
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
  if (f.endsWith(".out")) {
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
    writeFileSync(join(RUNS, f.replace(/\.out$/, ".json")), scrub(JSON.stringify(out, null, 2)) + "\n");
  } else if (/\.(diff|grade|status)$/.test(f)) {
    const s = readFileSync(p, "utf8");
    const t = scrub(s);
    if (t !== s) writeFileSync(p, t);
  }
}
