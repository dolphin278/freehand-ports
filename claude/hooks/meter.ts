#!/usr/bin/env bun
/**
 * PostToolUse hook: append FreeHand's one-line status footer after every tool call.
 *
 *   [harness] turn <t> | context <c> tokens | total in <i> (cached <k>) out <o> | $<d> | <m> min elapsed
 *
 * It reads the session transcript Claude Code names in the hook input, sums usage over the distinct assistant
 * messages (one message is written as several JSONL lines, one per content block, with the same id and usage),
 * and prices it with Claude Opus 5.5 list prices per million tokens. The prices were fitted against Claude Code's
 * own `total_cost_usd` on 15 runs (exact): input $4, cache read $0.20, 1-hour cache write $8, output $20.
 * The footer reports state only; it never says what to do.
 */
import { readFileSync } from "node:fs";

const PRICE = { input: 4, cacheRead: 0.2, cacheWrite1h: 8, cacheWrite5m: 5, output: 20 } as const;

type Usage = {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite1h: number;
  readonly cacheWrite5m: number;
  readonly output: number;
};

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const get = (o: unknown, k: string): unknown => (typeof o === "object" && o !== null ? Reflect.get(o, k) : undefined);

/** Usage of one assistant message, parsed from the transcript's `message.usage` object. */
function parseUsage(u: unknown): Usage {
  const creation = get(u, "cache_creation");
  const w1h = num(get(creation, "ephemeral_1h_input_tokens"));
  const w5m = num(get(creation, "ephemeral_5m_input_tokens"));
  const total = num(get(u, "cache_creation_input_tokens"));
  return {
    input: num(get(u, "input_tokens")),
    cacheRead: num(get(u, "cache_read_input_tokens")),
    cacheWrite1h: w1h + w5m === 0 ? total : w1h, // older transcripts carry only the total: price it as 1h
    cacheWrite5m: w5m,
    output: num(get(u, "output_tokens")),
  };
}

function footer(transcriptPath: string, now: number): string {
  const byId = new Map<string, Usage>();
  let first = Number.NaN;
  let last: Usage | undefined;
  for (const line of readFileSync(transcriptPath, "utf8").split("\n")) {
    if (line === "") continue;
    let e: unknown;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = Date.parse(String(get(e, "timestamp") ?? ""));
    if (Number.isNaN(first) && !Number.isNaN(ts)) first = ts;
    if (get(e, "type") !== "assistant") continue;
    const msg = get(e, "message");
    const id = String(get(msg, "id") ?? "");
    const usage = get(msg, "usage");
    if (id === "" || usage === undefined) continue;
    const u = parseUsage(usage);
    byId.set(id, u); // later lines of the same message carry the final output count
    last = u;
  }
  let input = 0;
  let cached = 0;
  let output = 0;
  let cost = 0;
  for (const u of byId.values()) {
    input += u.input + u.cacheRead + u.cacheWrite1h + u.cacheWrite5m;
    cached += u.cacheRead;
    output += u.output;
    cost +=
      (u.input * PRICE.input +
        u.cacheRead * PRICE.cacheRead +
        u.cacheWrite1h * PRICE.cacheWrite1h +
        u.cacheWrite5m * PRICE.cacheWrite5m +
        u.output * PRICE.output) /
      1e6;
  }
  const context = last === undefined ? 0 : last.input + last.cacheRead + last.cacheWrite1h + last.cacheWrite5m;
  const minutes = Number.isNaN(first) ? 0 : (now - first) / 60_000;
  return (
    `[harness] turn ${byId.size} | context ${context} tokens | total in ${input} (cached ${cached}) ` +
    `out ${output} | $${cost.toFixed(2)} | ${minutes.toFixed(1)} min elapsed`
  );
}

const hookInput: unknown = JSON.parse(await new Response(Bun.stdin.stream()).text());
const path = get(hookInput, "transcript_path");
if (typeof path === "string") {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: footer(path, Date.now()) },
    }),
  );
}
