/**
 * OpenCode server plugin: append FreeHand's one-line status footer to every completed tool result the model sees
 * (a shell command that exits non-zero is still completed; a call that errors, e.g. is aborted, gets no footer).
 *
 *   [harness] turn <t> | context <c> tokens | total in <i> (cached <k>) out <o> | $<d> | <m> min elapsed
 *
 * OpenCode V2 loads every .ts file in `<config dir>/plugins/` (the launcher points OPENCODE_CONFIG_DIR at
 * ../ so this file loads). The `tool` `execute.after` hook may replace a completed call's `result`; OpenCode
 * stores `result.content` in the session and sends it to the model, so the footer is one more text part.
 *
 * Numbers come from the session's own messages (`ctx.session.context`), as OpenCode records them per model step:
 *   turn     this model step, counting the one that made the call
 *   context  prompt size of the last finished step: input + cache read + cache write
 *   in       input + cache read + cache write over finished steps; `cached` is the cache-read part
 *   out      output + reasoning tokens over finished steps
 *   $        OpenCode's recorded cost, or the FREEHAND_PRICE list price when that is set; "n/a" when every
 *            finished step recorded 0 and no price is set (subscription providers such as OpenCode Go)
 * Lag: OpenCode records a step's usage only when the step finishes, after its tool calls have run, so the
 * totals cover the steps before the current one (the first footer reads 0); prompt.md tells the model so.
 * FREEHAND_PRICE="<input>,<cache read>,<cache write>,<output>" in USD per million tokens prices the tokens.
 * The footer reports state only; it never says what to do.
 */

type Tokens = {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number;
};

type Price = { readonly input: number; readonly cacheRead: number; readonly cacheWrite: number; readonly output: number };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const get = (o: unknown, k: string): unknown => (typeof o === "object" && o !== null ? Reflect.get(o, k) : undefined);

function parsePrice(raw: string | undefined): Price | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const parts = raw.split(",").map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new Error(`FREEHAND_PRICE must be "<input>,<cache read>,<cache write>,<output>" USD per Mtok, got "${raw}"`);
  }
  const [input, cacheRead, cacheWrite, output] = parts as [number, number, number, number];
  return { input, cacheRead, cacheWrite, output };
}

const PRICE = parsePrice(process.env.FREEHAND_PRICE);

/** Token counts of one finished assistant message (`tokens` is absent until the step finishes). */
function parseTokens(t: unknown): Tokens | undefined {
  if (t === undefined || t === null) return undefined;
  const cache = get(t, "cache");
  return {
    input: num(get(t, "input")),
    cacheRead: num(get(cache, "read")),
    cacheWrite: num(get(cache, "write")),
    output: num(get(t, "output")) + num(get(t, "reasoning")),
  };
}

export function footer(messages: readonly unknown[], now: number): string {
  let first = Number.NaN;
  let turn = 0;
  let input = 0;
  let cached = 0;
  let output = 0;
  let cost = 0;
  let last: Tokens | undefined;
  for (const m of messages) {
    const created = num(get(get(m, "time"), "created"));
    if (Number.isNaN(first) && created > 0) first = created;
    if (get(m, "type") !== "assistant") continue;
    turn += 1;
    const t = parseTokens(get(m, "tokens"));
    if (t === undefined) continue;
    input += t.input + t.cacheRead + t.cacheWrite;
    cached += t.cacheRead;
    output += t.output;
    cost +=
      PRICE === undefined
        ? num(get(m, "cost"))
        : (t.input * PRICE.input + t.cacheRead * PRICE.cacheRead + t.cacheWrite * PRICE.cacheWrite + t.output * PRICE.output) / 1e6;
    last = t;
  }
  const context = last === undefined ? 0 : last.input + last.cacheRead + last.cacheWrite;
  const minutes = Number.isNaN(first) ? 0 : (now - first) / 60_000;
  // A subscription provider records 0 for every step: say so rather than show a run as free.
  const dollars = PRICE === undefined && cost === 0 && last !== undefined ? "n/a" : cost.toFixed(2);
  return (
    `[harness] turn ${turn} | context ${context} tokens | total in ${input} (cached ${cached}) ` +
    `out ${output} | $${dollars} | ${minutes.toFixed(1)} min elapsed`
  );
}

type ToolAfterEvent = {
  sessionID: string;
  status: "completed" | "error";
  result?: { content?: readonly unknown[]; [k: string]: unknown };
};

type Ctx = {
  session: { context(input: { sessionID: string }): Promise<readonly unknown[]> };
  tool: { hook(name: "execute.after", cb: (e: ToolAfterEvent) => Promise<void>): unknown };
};

export default {
  id: "freehand-meter",
  async setup(ctx: Ctx) {
    await ctx.tool.hook("execute.after", async (e) => {
      if (e.status !== "completed" || e.result === undefined) return;
      let line: string;
      try {
        line = footer(await ctx.session.context({ sessionID: e.sessionID }), Date.now());
      } catch (err) {
        line = `[harness] meter failed: ${String(err)}`; // visible, so a broken meter is never mistaken for a quiet one
      }
      e.result = { ...e.result, content: [...(e.result.content ?? []), { type: "text", text: `\n${line}` }] };
    });
  },
};
