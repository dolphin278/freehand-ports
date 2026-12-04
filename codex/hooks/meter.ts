#!/usr/bin/env bun
/**
 * Codex PostToolUse hook: append FreeHand's one-line status footer after every finished shell command.
 * Codex fires PostToolUse when a command completes: a `write_stdin` poll that leaves it running gets no footer.
 *
 *   [harness] turn <t> | context <c> tokens | total in <i> (cached <k>) out <o> | <cost> | <m> min elapsed
 *
 * Codex names its session rollout (JSONL) as `transcript_path` in the hook input. Each model call writes one
 * `token_usage_record` line with that response's `usage`; the meter sums them, keyed by `response_id`.
 * `input_tokens` already includes `cached_input_tokens`, and `output_tokens` already includes
 * `reasoning_output_tokens`, so neither is added twice. Context is the input size of the latest call.
 *
 * Cost: Codex does not report money. Set FREEHAND_PRICES="<input>,<cached input>,<output>" in USD per million
 * tokens to get `$<d>` at those prices. Without it, a ChatGPT-plan login shows `plan window <p>% used`: the
 * share of the account's rate-limit window Codex last reported. It counts all Codex use on the account and is
 * not this run's cost. Before Codex first reports it, and with an API key, the field is `$?`.
 * The footer reports state only; it never says what to do.
 */
import { readFileSync } from "node:fs";

type Usage = { readonly input: number; readonly cached: number; readonly output: number };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const get = (o: unknown, k: string): unknown => (typeof o === "object" && o !== null ? Reflect.get(o, k) : undefined);

function prices(raw: string | undefined): Usage | undefined {
  if (raw === undefined || raw === "") return undefined;
  const p = raw.split(",").map(Number);
  if (p.length !== 3 || p.some((x) => !Number.isFinite(x) || x < 0)) return undefined;
  return { input: p[0], cached: p[1], output: p[2] };
}

function footer(transcriptPath: string, now: number, price: Usage | undefined): string {
  const byResponse = new Map<string, Usage>();
  let first = Number.NaN;
  let last: Usage | undefined;
  let planUsed: number | undefined;
  for (const line of readFileSync(transcriptPath, "utf8").split("\n")) {
    if (line === "") continue;
    let e: unknown;
    try {
      e = JSON.parse(line);
    } catch {
      continue; // the line Codex is writing right now
    }
    const ts = Date.parse(String(get(e, "timestamp") ?? ""));
    if (Number.isNaN(first) && !Number.isNaN(ts)) first = ts;
    const payload = get(e, "payload");
    const used = get(get(get(payload, "rate_limits"), "primary"), "used_percent");
    if (typeof used === "number") planUsed = used;
    if (get(e, "type") !== "token_usage_record") continue;
    const u = get(payload, "usage");
    if (u === undefined) continue;
    const usage = {
      input: num(get(u, "input_tokens")),
      cached: num(get(u, "cached_input_tokens")),
      output: num(get(u, "output_tokens")),
    };
    byResponse.set(String(get(payload, "response_id") ?? byResponse.size), usage);
    last = usage;
  }
  let input = 0;
  let cached = 0;
  let output = 0;
  for (const u of byResponse.values()) {
    input += u.input;
    cached += u.cached;
    output += u.output;
  }
  const cost =
    price !== undefined
      ? `$${(((input - cached) * price.input + cached * price.cached + output * price.output) / 1e6).toFixed(2)}`
      : planUsed !== undefined
        ? `plan window ${planUsed}% used`
        : "$?";
  const minutes = Number.isNaN(first) ? 0 : (now - first) / 60_000;
  return (
    `[harness] turn ${byResponse.size} | context ${last?.input ?? 0} tokens | total in ${input} (cached ${cached}) ` +
    `out ${output} | ${cost} | ${minutes.toFixed(1)} min elapsed`
  );
}

const hookInput: unknown = JSON.parse(await new Response(Bun.stdin.stream()).text());
const path = get(hookInput, "transcript_path");
if (typeof path === "string") {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: footer(path, Date.now(), prices(process.env.FREEHAND_PRICES)),
      },
    }),
  );
}
