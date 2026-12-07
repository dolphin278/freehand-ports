#!/usr/bin/env bun
/**
 * Regenerate every published number from bench/results/results.jsonl, one section per port:
 *   bench/results/SUMMARY.md             per-task tables, totals and the cost split, every port
 *   docs/overview.{light,dark}.svg       Claude Code: cost and wall time per task (the README's first picture)
 *   docs/cost|time.{light,dark}.svg      Claude Code: per-task charts
 *   docs/<port>/cost|time.{light,dark}.svg   the same charts for Codex and OpenCode
 *   docs/ports.{light,dark}.svg          every port: freehand total cost and time as a share of its default
 * README numbers are copied from SUMMARY.md; rerun this after any new trial.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BENCH = import.meta.dir;
const ROOT = join(BENCH, "..");

type Port = {
  readonly key: "claude" | "codex" | "opencode" | "native-claude" | "native-codex" | "native-opencode";
  readonly port?: string; // native Freehand only: the port arm on the same harness + model, compared too
  readonly base: string; // stock arm id in results.jsonl
  readonly fh: string; // freehand arm id
  readonly harness: string;
  readonly fhName: string;
  readonly model: string;
  readonly out: number; // output list price, USD per million tokens (reasoning billed as output)
  readonly costNote: string;
  readonly chartDir: string; // under docs/
};
const PORTS: readonly Port[] = [
  { key: "claude", base: "cb", fh: "cf", harness: "Claude Code", fhName: "claude-freehand", model: "Claude Opus 5.5, effort high", out: 20, costNote: "Claude Code's own total_cost_usd", chartDir: "" },
  { key: "codex", base: "xb", fh: "xf", harness: "Codex", fhName: "codex-freehand", model: "gpt-6.2-astra, reasoning effort high", out: 40, costNote: "tokens at OpenAI list price ($8 in, $0.40 cached, $40 out per M)", chartDir: "codex/" },
  { key: "native-claude", base: "cb", fh: "fh", port: "cf", harness: "Claude Code", fhName: "Freehand (native)", model: "Claude Opus 5.5, effort high", out: 20, costNote: "both arms' tokens at Anthropic list price with 1-hour cache writes ($4 in, $8 cache write, $0.20 cache read, $20 out per M), which Claude Code's own total_cost_usd uses; OpenRouter billed Freehand's 5-minute writes at $5/M, 15% less", chartDir: "native/" },
  { key: "native-codex", base: "xb", fh: "fx", port: "xf", harness: "Codex", fhName: "Freehand (native)", model: "gpt-6.2-astra, reasoning effort high", out: 40, costNote: "both arms' tokens at OpenAI list price ($8 in, $0.40 cached, $40 out per M; OpenRouter billed Freehand 7% more, for cache writes)", chartDir: "native/codex/" },
  { key: "native-opencode", base: "ob", fh: "fo", port: "of", harness: "OpenCode", fhName: "Freehand (native)", model: "Kimi K3.1 Pro, default effort", out: 10, costNote: "Freehand 0.1.3's cost_usd, which is Moonshot's list price ($2 in, $0.20 cached, $10 out per M; OpenRouter's per-call costs in fh-calls.jsonl sum 3% lower); OpenCode tokens at Moonshot list price ($2 in, $0.20 cached, $2 cache write, $10 out per M)", chartDir: "native/opencode/" },
  { key: "opencode", base: "ob", fh: "of", harness: "OpenCode", fhName: "opencode-freehand", model: "Kimi K3.1 Pro (OpenCode Go)", out: 10, costNote: "tokens at Moonshot list price ($2 in, $0.20 cached, $2 cache write, $10 out per M)", chartDir: "opencode/" },
];
const TASKS = ["ci-wait", "csv-parse", "lru-ttl", "git-leak", "rate-limit", "flaky-suite"] as const;

type Row = {
  readonly run: string;
  readonly task: string;
  readonly arm: string;
  readonly secs: number;
  readonly pass: boolean;
  readonly cost: number;
  readonly calls: number;
  readonly inTok: number;
  readonly outTok: number;
  readonly tools: Readonly<Record<string, number>>;
};

function parse(line: string): Row | undefined {
  const r = JSON.parse(line) as Record<string, unknown>; // shape checked field by field below
  const u = r["usage"] as Record<string, unknown> | null;
  if (u === null || typeof u["cost"] !== "number" || u["error"] === true) return undefined;
  const tools = (u["tools"] as Record<string, number> | undefined) ?? {};
  // OpenCode's --json stream covers the root session only; a delegated child session's tokens would be missed.
  if (r["arm"] === "ob" && ("task" in tools || "subagent" in tools)) throw new Error(`${String(r["run"])}: delegated to a subagent; usage undercounted`);
  return {
    run: String(r["run"]),
    task: String(r["task"]),
    arm: String(r["arm"]),
    secs: Number(r["secs"]),
    pass: r["pass"] === true,
    cost: u["cost"],
    calls: u["calls"] === null ? Number.NaN : Number(u["calls"]),
    inTok: Number(u["in"]),
    outTok: Number(u["out"]),
    tools,
  };
}

const lines = readFileSync(join(BENCH, "results/results.jsonl"), "utf8").split("\n").filter((l) => l.trim() !== "");
// Trial 0 is a smoke test of the harness wiring, never scored.
const all = lines.map((l) => JSON.parse(l) as { run: string; arm: string; secs: number; pass: boolean }).filter((r) => !r.run.endsWith("-0"));
const rows = lines
  .map(parse)
  .filter((r): r is Row => r !== undefined && !r.run.endsWith("-0"))
  // Claude Code's num_turns is not its model-request count; sanitize.ts records the real count per run.
  .map((r) => {
    // Freehand + gpt-6.2-astra: OpenRouter bills cache writes at $10/M; the Codex arms are priced at OpenAI's list
    // ($8 in, $0.40 cached, $40 out, no write charge), so price these tokens the same way.
    if (r.arm === "fx") {
      const u = (JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as { usage: { input_tokens: number; cached_tokens: number; output_tokens: number } }).usage;
      return { ...r, cost: ((u.input_tokens - u.cached_tokens) * 8 + u.cached_tokens * 0.4 + u.output_tokens * 40) / 1e6 };
    }
    // Freehand + Claude Opus 5.5: OpenRouter billed 5-minute cache writes ($5/M); Claude Code's cost uses 1-hour writes
    // ($8/M). Price these tokens like the Claude Code arms (the table claudeControl checks) so the arms compare.
    if (r.arm === "fh") {
      const u = (JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as { usage: { input_tokens: number; cached_tokens: number; cache_write_tokens: number; output_tokens: number } }).usage;
      const fresh = u.input_tokens - u.cached_tokens - u.cache_write_tokens;
      return { ...r, cost: (fresh * 4 + u.cache_write_tokens * 8 + u.cached_tokens * 0.2 + u.output_tokens * 20) / 1e6 };
    }
    if (r.arm !== "cb" && r.arm !== "cf") return r;
    const j = JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as { model_requests?: number };
    return { ...r, calls: j.model_requests ?? Number.NaN };
  });
// A trial with no usage record means the harness exited without its JSON result (an infrastructure
// failure, not an agent result). It is excluded from the means, listed in SUMMARY.md, and rerun.
const excluded = all.filter((r) => !rows.some((x) => x.run === r.run));
// An excluded trial was rerun when the same task and arm still has 3 scored trials.
const rerun = (e: { run: string; arm: string }) => rows.filter((r) => r.arm === e.arm && e.run.startsWith(`${r.task}-`)).length >= 3;

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const change = (a: number, b: number): number => (b === 0 ? Number.NaN : Math.round((a / b - 1) * 100));
const pct = (a: number, b: number): string => `${-change(a, b)}%`;
const delta = (a: number, b: number): string => {
  const d = change(a, b);
  return Number.isNaN(d) ? "n/a" : d === 0 ? "unchanged" : d < 0 ? `${-d}% lower` : `${d}% higher`;
};
const signed = (d: number): string => (Number.isNaN(d) ? "n/a" : d === 0 ? "±0%" : `${d < 0 ? "−" : "+"}${Math.abs(d)}%`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

type Cell = { n: number; pass: number; cost: number; secs: number; calls: number; costs: number[]; times: number[] };
function cell(task: string, arm: string): Cell | undefined {
  const rs = rows.filter((r) => r.task === task && r.arm === arm);
  if (rs.length === 0) return undefined;
  return {
    n: rs.length,
    pass: rs.filter((r) => r.pass).length,
    cost: mean(rs.map((r) => r.cost)),
    secs: mean(rs.map((r) => r.secs)),
    calls: mean(rs.map((r) => r.calls)),
    costs: rs.map((r) => r.cost),
    times: rs.map((r) => r.secs),
  };
}

type Totals = { cost: number; secs: number; pass: number; n: number; calls: number; inTok: number; outCost: number; runs: number };
type Result = { port: Port; tasks: string[]; tot: { base: Totals; fh: Totals } };

function section(p: Port): { md: string; res: Result } | undefined {
  const tasks = TASKS.filter((t) => cell(t, p.base) !== undefined && cell(t, p.fh) !== undefined);
  if (tasks.length === 0) return undefined;
  const label = { [p.base]: `${p.harness} (default)`, [p.fh]: p.fhName };
  const zero = (): Totals => ({ cost: 0, secs: 0, pass: 0, n: 0, calls: 0, inTok: 0, outCost: 0, runs: 0 });
  const tot = { base: zero(), fh: zero() };
  let md = `## ${p.harness}: ${p.fhName} vs default (${p.model.replace(/, (reasoning |default )?effort( high)?/, "")})\n\nModel: ${p.model}. Cost: ${p.costNote}.\n\n`;
  md += "| task | arm | pass | mean cost | mean time | mean model calls | trial costs | trial times |\n|---|---|---|---|---|---|---|---|\n";
  for (const t of tasks) {
    for (const [k, a] of [["base", p.base], ["fh", p.fh]] as const) {
      const c = cell(t, a)!;
      const s = tot[k];
      s.cost += c.cost; s.secs += c.secs; s.pass += c.pass; s.n += c.n;
      md += `| ${t} | ${label[a]} | ${c.pass}/${c.n} | $${c.cost.toFixed(2)} | ${Math.round(c.secs)} s | ${c.calls.toFixed(1)} | ${c.costs.map((x) => x.toFixed(2)).join(", ")} | ${c.times.join(", ")} |\n`;
    }
  }
  for (const r of rows) {
    if (!tasks.includes(r.task)) continue;
    const s = r.arm === p.base ? tot.base : r.arm === p.fh ? tot.fh : undefined;
    if (s === undefined) continue;
    s.runs += 1; s.calls += r.calls; s.inTok += r.inTok; s.outCost += (r.outTok * p.out) / 1e6;
  }
  const b = tot.base, f = tot.fh;
  md += `\nSum of per-task means over ${tasks.length} tasks: ${label[p.base]} $${b.cost.toFixed(2)}, ${Math.round(b.secs)} s, ${b.pass}/${b.n} passed; `;
  md += `${p.fhName} $${f.cost.toFixed(2)}, ${Math.round(f.secs)} s, ${f.pass}/${f.n} passed. `;
  md += `${p.fhName} vs default, in total: cost ${delta(f.cost, b.cost)}, wall time ${delta(f.secs, b.secs)}.\n\nPer task, ${p.fhName} vs default:\n\n`;
  for (const t of tasks) {
    const cb = cell(t, p.base)!, cf = cell(t, p.fh)!;
    md += `- ${t}: cost ${delta(cf.cost, cb.cost)}, time ${delta(cf.secs, cb.secs)}\n`;
  }
  const ex = excluded.filter((e) => e.arm === p.base || e.arm === p.fh);
  md += `\nExcluded trials (no usage record, or the run was cut off, so no cost): ${ex.length === 0 ? "none" : ex.map((e) => `${e.run} (${e.secs} s, grader ${e.pass ? "passed" : "failed"}, ${rerun(e) ? "rerun" : "not rerun"})`).join(", ")}.\n`;
  const unmatched = rows.filter((r) => (r.arm === p.base || r.arm === p.fh) && !tasks.includes(r.task));
  if (unmatched.length > 0) md += `\nScored trials left out because the other arm has none on that task: ${unmatched.map((r) => r.run).join(", ")}.\n`;
  md += `\nWhere the cost goes, all scored trials (input = uncached + cache write + cache read; output includes reasoning):\n\n| arm | trials | mean model calls | mean input tokens per call | mean input cost | mean output cost |\n|---|---|---|---|---|---|\n`;
  for (const [k, a] of [["base", p.base], ["fh", p.fh]] as const) {
    const s = tot[k];
    const cost = rows.filter((r) => r.arm === a && tasks.includes(r.task)).reduce((x, r) => x + r.cost, 0);
    md += `| ${label[a]} | ${s.runs} | ${(s.calls / s.runs).toFixed(1)} | ${Math.round(s.inTok / s.calls / 1000)}K | $${((cost - s.outCost) / s.runs).toFixed(3)} | $${(s.outCost / s.runs).toFixed(3)} |\n`;
  }
  const toolMix = (a: string) => {
    const m: Record<string, number> = {};
    for (const r of rows) if (r.arm === a && tasks.includes(r.task)) for (const [k, v] of Object.entries(r.tools)) m[k] = (m[k] ?? 0) + v;
    return Object.entries(m).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(", ");
  };
  if (p.key === "codex" || p.key === "opencode") md += `\nCompleted tool items, all scored trials (Codex counts executed commands and file changes, not model tool calls): ${label[p.base]}: ${toolMix(p.base) || "none recorded"}; ${p.fhName}: ${toolMix(p.fh) || "none recorded"}.\n`;
  if (p.key === "claude") md += claudeControl(tasks);
  if (p.port !== undefined) md += vsPort(p, tasks);
  return { md: md + "\n", res: { port: p, tasks, tot } };
}

// Native Freehand against the port on the same harness's model, same tasks.
function vsPort(p: Port, tasks: readonly string[]): string {
  const port = p.port!;
  const portName = PORTS.find((q) => q.fh === port)!.fhName;
  const ts = tasks.filter((t) => cell(t, port) !== undefined);
  const sum = (a: string, k: "cost" | "secs" | "pass" | "n") => ts.reduce((x, t) => x + cell(t, a)![k], 0);
  const f = p.fh;
  let md = `\nFreehand (native) vs ${portName} over ${ts.length} tasks: cost $${sum(f, "cost").toFixed(2)} vs $${sum(port, "cost").toFixed(2)} (${delta(sum(f, "cost"), sum(port, "cost"))}), `;
  md += `wall time ${Math.round(sum(f, "secs"))} s vs ${Math.round(sum(port, "secs"))} s (${delta(sum(f, "secs"), sum(port, "secs"))}), passed ${sum(f, "pass")}/${sum(f, "n")} vs ${sum(port, "pass")}/${sum(port, "n")}.\n`;
  const mentions = rows.filter((r) => r.arm === f && tasks.includes(r.task)).map((r) => {
    const j = JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as { transcript_mentions?: number };
    return j.transcript_mentions ?? 0;
  });
  md += `Trials whose Freehand event log mentions transcript.json (the model reading or editing its own context): ${mentions.filter((m) => m > 0).length} of ${mentions.length}.\n`;
  return md;
}

// Positive control, Claude only (the one harness that reports money): Opus 5.5 list prices must reproduce
// Claude Code's own total_cost_usd from the token counts in runs/<id>.json (written by sanitize.ts).
function claudeControl(tasks: readonly string[]): string {
  const PRICE = { input: 4, cacheWrite: 8, cacheRead: 0.2, output: 20 } as const;
  let priced = 0, reported = 0;
  for (const r of rows) {
    if ((r.arm !== "cb" && r.arm !== "cf") || !tasks.includes(r.task)) continue;
    const j = JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as {
      total_cost_usd: number;
      usage: { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
    };
    const u = j.usage;
    priced += (u.input_tokens * PRICE.input + u.cache_creation_input_tokens * PRICE.cacheWrite + u.cache_read_input_tokens * PRICE.cacheRead + u.output_tokens * PRICE.output) / 1e6;
    reported += j.total_cost_usd;
  }
  if (Math.abs(priced - reported) > 0.01 * reported) throw new Error(`Opus price table off: ${priced} vs ${reported}`);
  return `\nPrice check: Opus 5.5 list prices applied to the token counts give $${priced.toFixed(2)}; Claude Code reported $${reported.toFixed(2)}.\n`;
}

const sections = PORTS.map(section).filter((s): s is { md: string; res: Result } => s !== undefined);
const md = sections.map((s) => s.md).join("");
writeFileSync(join(BENCH, "results/SUMMARY.md"), md);

// ---------- charts ----------
type Theme = { surface: string; text: string; text2: string; grid: string; fh: string; base: string };
const THEMES: Record<"light" | "dark", Theme> = {
  light: { surface: "#ffffff", text: "#191919", text2: "#666666", grid: "#e6e6e6", fh: "#257de0", base: "#f47230" },
  dark: { surface: "#0d1117", text: "#efefef", text2: "#9c9c9c", grid: "#30363d", fh: "#338ced", base: "#e76624" },
};
const FONT = `font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif"`;
const bar = (x: number, y: number, w: number, h: number, r: number, fill: string) =>
  `<path d="M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 -${r},${r} h${-(w - r)} z" fill="${fill}"/>`;

function chart(res: Result, metric: "cost" | "secs", title: string, subtitle: string, fmt: (v: number) => string, th: Theme): string {
  const { port: p, tasks } = res;
  const arms = [p.fh, p.base] as const;
  const label = [p.fhName, `${p.harness} (default)`];
  const W = 720, left = 110, right = 190, top = 88, rowH = 46, barH = 15, gap = 2;
  const H = top + rowH * tasks.length + 34;
  const max = Math.max(...tasks.flatMap((t) => arms.map((a) => cell(t, a)![metric])));
  const x = (v: number) => left + (v / max) * (W - left - right);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT}>`;
  s += `<rect width="${W}" height="${H}" fill="${th.surface}"/>`;
  s += `<text x="16" y="28" font-size="20" font-weight="700" fill="${th.text}">${esc(title)}</text>`;
  s += `<text x="16" y="50" font-size="13" fill="${th.text2}">${esc(subtitle)}</text>`;
  let lx = 16;
  arms.forEach((_, k) => {
    s += `<rect x="${lx}" y="62" width="12" height="12" rx="2" fill="${k === 0 ? th.fh : th.base}"/>`;
    s += `<text x="${lx + 18}" y="72" font-size="12" fill="${th.text2}">${esc(label[k]!)}</text>`;
    lx += 18 + label[k]!.length * 7 + 22;
  });
  s += `<line x1="${left}" y1="${top - 6}" x2="${left}" y2="${top + rowH * tasks.length}" stroke="${th.grid}"/>`;
  tasks.forEach((t, i) => {
    const y0 = top + i * rowH;
    s += `<text x="${left - 10}" y="${y0 + barH + gap / 2 + 4}" font-size="12" text-anchor="end" fill="${th.text}">${esc(t)}</text>`;
    arms.forEach((a, k) => {
      const c = cell(t, a)!;
      const y = y0 + k * (barH + gap);
      const w = c[metric] > 0 ? Math.max(4, x(c[metric]) - left) : 0;
      if (w > 0) s += bar(left, y, w, barH, 4, k === 0 ? th.fh : th.base);
      const fail = c.pass < c.n ? ` · ${c.pass}/${c.n} passed` : "";
      s += `<text x="${left + w + 6}" y="${y + barH - 3}" font-size="11" fill="${th.text2}">${esc(fmt(c[metric]) + fail)}</text>`;
    });
    const d = change(cell(t, p.fh)![metric], cell(t, p.base)![metric]);
    s += `<text x="${W - 12}" y="${y0 + barH + gap / 2 + 5}" font-size="15" font-weight="700" text-anchor="end" fill="${th.text}">${signed(d)}</text>`;
  });
  const ns = [...new Set(tasks.flatMap((t) => arms.map((a) => cell(t, a)!.n)))];
  s += `<text x="16" y="${H - 10}" font-size="11" fill="${th.text2}">Mean of ${ns.join("–")} trials per task · ${esc(p.model)} · lower is better</text>`;
  return s + "</svg>\n";
}

// Claude Code only, 1200x675 (social-card size): cost and time side by side as small multiples.
function overview(res: Result, th: Theme): string {
  const { tasks, tot } = res;
  const W = 1200, H = 675, top = 190, rowH = 66, barH = 24, gap = 3, labelW = 150;
  const panels = [
    { metric: "cost" as const, x0: 200, x1: 640, head: `${pct(tot.fh.cost, tot.base.cost)} cheaper`, sub: "cost per task, USD", fmt: (v: number) => `$${v.toFixed(2)}` },
    { metric: "secs" as const, x0: 760, x1: 1130, head: `${pct(tot.fh.secs, tot.base.secs)} faster`, sub: "wall time per task, seconds (noisy)", fmt: (v: number) => `${Math.round(v)}s` },
  ];
  const label = ["claude-freehand", "Claude Code (default)"];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT}>`;
  s += `<rect width="${W}" height="${H}" fill="${th.surface}"/>`;
  s += `<text x="40" y="52" font-size="30" font-weight="700" fill="${th.text}">Claude Code with a Freehand-style harness vs stock</text>`;
  let lx = 40;
  label.forEach((l, k) => {
    s += `<rect x="${lx}" y="72" width="16" height="16" rx="3" fill="${k === 0 ? th.fh : th.base}"/><text x="${lx + 24}" y="86" font-size="18" fill="${th.text2}">${esc(l)}</text>`;
    lx += 24 + l.length * 10 + 30;
  });
  tasks.forEach((t, i) => {
    s += `<text x="${labelW + 30}" y="${top + i * rowH + barH + 8}" font-size="19" text-anchor="end" fill="${th.text}">${esc(t)}</text>`;
  });
  for (const pn of panels) {
    const max = Math.max(...tasks.flatMap((t) => ["cf", "cb"].map((a) => cell(t, a)![pn.metric])));
    const sx = (v: number) => (v / max) * (pn.x1 - pn.x0 - 60);
    s += `<text x="${pn.x0}" y="${top - 52}" font-size="44" font-weight="800" fill="${th.fh}">${esc(pn.head)}</text>`;
    s += `<text x="${pn.x0}" y="${top - 22}" font-size="16" fill="${th.text2}">${esc(pn.sub)}</text>`;
    s += `<line x1="${pn.x0}" y1="${top - 6}" x2="${pn.x0}" y2="${top + rowH * tasks.length - 12}" stroke="${th.grid}" stroke-width="2"/>`;
    tasks.forEach((t, i) => {
      ["cf", "cb"].forEach((a, k) => {
        const v = cell(t, a)![pn.metric], w = Math.max(4, sx(v)), y = top + i * rowH + k * (barH + gap);
        s += bar(pn.x0, y, w, barH, 5, k === 0 ? th.fh : th.base);
        s += `<text x="${pn.x0 + w + 8}" y="${y + barH - 6}" font-size="16" font-weight="${k === 0 ? 700 : 400}" fill="${k === 0 ? th.text : th.text2}">${esc(pn.fmt(v))}</text>`;
      });
    });
  }
  const ns = [...new Set(tasks.flatMap((t) => ["cf", "cb"].map((a) => cell(t, a)!.n)))];
  const same = tot.fh.pass === tot.fh.n && tot.base.pass === tot.base.n ? "Same bugs fixed in both" : `Passed: freehand ${tot.fh.pass}/${tot.fh.n}, default ${tot.base.pass}/${tot.base.n}`;
  s += `<text x="40" y="${H - 22}" font-size="16" fill="${th.text2}">${same} · Claude Opus 5.5 · ${tasks.length} tasks, mean of ${ns.join("–")} runs · github.com/dolphin278/freehand-ports</text>`;
  return s + "</svg>\n";
}

// All ports, 1200x675: freehand total as a share of the same harness's default (default = 100%), so
// harnesses on different models are compared only with themselves. Cost and time are separate panels.
function ports(th: Theme): string {
  const res = sections.map((x) => x.res).filter((r) => r.port.port === undefined); // ports only: native Freehand has its own charts
  const W = 1200, H = 675, top = 200, rowH = 130, barH = 30, gap = 6, labelW = 230;
  const panels = [
    { metric: "cost" as const, x0: 280, x1: 640, head: "Cost" },
    { metric: "secs" as const, x0: 760, x1: 1120, head: "Wall time" },
  ];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT}>`;
  s += `<rect width="${W}" height="${H}" fill="${th.surface}"/>`;
  s += `<text x="40" y="58" font-size="34" font-weight="700" fill="${th.text}">Freehand-style harness vs each agent's default</text>`;
  s += `<text x="40" y="92" font-size="18" fill="${th.text2}">Total over 6 bug-fix tasks, mean of 3 runs each · bar = freehand as a share of that agent's default (100%)</text>`;
  let lx = 40;
  ([["freehand port", th.fh], ["default", th.grid]] as const).forEach(([l, c]) => {
    s += `<rect x="${lx}" y="112" width="16" height="16" rx="3" fill="${c}"/><text x="${lx + 24}" y="126" font-size="16" fill="${th.text2}">${l}</text>`;
    lx += 24 + l.length * 9 + 30;
  });
  for (const pn of panels) s += `<text x="${pn.x0}" y="${top - 22}" font-size="20" font-weight="700" fill="${th.text}">${pn.head}</text>`;
  res.forEach((r, i) => {
    const y0 = top + i * rowH;
    const b = r.tot.base, f = r.tot.fh;
    s += `<text x="40" y="${y0 + 26}" font-size="22" font-weight="700" fill="${th.text}">${esc(r.port.harness)}</text>`;
    s += `<text x="40" y="${y0 + 50}" font-size="14" fill="${th.text2}">${esc(r.port.model.replace(/, (reasoning )?effort high/, ""))}</text>`;
    s += `<text x="40" y="${y0 + 72}" font-size="14" fill="${th.text2}">passed: freehand ${f.pass}/${f.n}, default ${b.pass}/${b.n}</text>`;
    for (const pn of panels) {
      const share = f[pn.metric] / b[pn.metric];
      const full = pn.x1 - pn.x0 - 110;
      s += bar(pn.x0, y0 + 8, full, barH, 5, th.grid);
      s += bar(pn.x0, y0 + 8 + barH + gap, Math.max(4, share * full), barH, 5, th.fh);
      s += `<text x="${pn.x0 + full + 12}" y="${y0 + 8 + barH - 8}" font-size="16" fill="${th.text2}">100%</text>`;
      s += `<text x="${pn.x0 + share * full + 12}" y="${y0 + 8 + 2 * barH + gap - 6}" font-size="26" font-weight="800" fill="${th.text}">${signed(change(f[pn.metric], b[pn.metric]))}</text>`;
    }
  });
  s += `<text x="40" y="${H - 22}" font-size="16" fill="${th.text2}">Cost at each model's API list price · time is noisy (arms mostly ran concurrently) · github.com/dolphin278/freehand-ports</text>`;
  return s + "</svg>\n";
}

for (const mode of ["light", "dark"] as const) {
  writeFileSync(join(ROOT, `docs/ports.${mode}.svg`), ports(THEMES[mode]));
  const th = THEMES[mode];
  for (const { res } of sections) {
    const { port: p, tot } = res;
    mkdirSync(join(ROOT, "docs", p.chartDir), { recursive: true });
    const passNote = tot.fh.pass === tot.fh.n && tot.base.pass === tot.base.n ? ", same bugs fixed" : "";
    const costTitle = tot.fh.cost <= tot.base.cost ? `${p.fhName}: ${pct(tot.fh.cost, tot.base.cost)} cheaper${passNote}` : `${p.fhName}: ${delta(tot.fh.cost, tot.base.cost)} cost${passNote}`;
    const timeTitle = tot.fh.secs <= tot.base.secs ? `${p.fhName}: ${pct(tot.fh.secs, tot.base.secs)} less wall time in total` : `${p.fhName}: ${delta(tot.fh.secs, tot.base.secs)} wall time in total`;
    writeFileSync(join(ROOT, `docs/${p.chartDir}cost.${mode}.svg`), chart(res, "cost", costTitle, `Cost per task, USD at list price · bold: change vs default`, (v) => `$${v.toFixed(2)}`, th));
    writeFileSync(join(ROOT, `docs/${p.chartDir}time.${mode}.svg`), chart(res, "secs", timeTitle, "Wall time per task, seconds · noisy: arms mostly ran concurrently", (v) => `${Math.round(v)} s`, th));
    if (p.key === "claude") writeFileSync(join(ROOT, `docs/overview.${mode}.svg`), overview(res, th));
  }
}
console.log(md);
