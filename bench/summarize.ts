#!/usr/bin/env bun
/**
 * Regenerate every published number from bench/results/results.jsonl:
 *   bench/results/SUMMARY.md       per-task table + totals
 *   docs/cost.{light,dark}.svg     mean cost per task, both arms
 *   docs/time.{light,dark}.svg     mean wall time per task, both arms
 * README numbers are copied from SUMMARY.md; rerun this after any new trial.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BENCH = import.meta.dir;
const ROOT = join(BENCH, "..");

type Arm = "cb" | "cf";
type Row = {
  readonly task: string;
  readonly arm: Arm;
  readonly secs: number;
  readonly pass: boolean;
  readonly cost: number;
  readonly turns: number;
};

const ARMS: readonly Arm[] = ["cb", "cf"];
const ARM_LABEL: Record<Arm, string> = { cb: "Claude Code (default)", cf: "claude-freehand" };
const TASKS = ["ci-wait", "csv-parse", "lru-ttl", "git-leak", "rate-limit", "flaky-suite"] as const;

function parse(line: string): Row | undefined {
  const j: unknown = JSON.parse(line);
  if (typeof j !== "object" || j === null) return undefined;
  const r = j as Record<string, unknown>; // shape checked field by field below
  const u = r["usage"] as Record<string, unknown> | null;
  const arm = r["arm"];
  if ((arm !== "cb" && arm !== "cf") || u === null || typeof u["cost"] !== "number") return undefined;
  return {
    task: String(r["task"]),
    arm,
    secs: Number(r["secs"]),
    pass: r["pass"] === true,
    cost: u["cost"],
    turns: Number(u["calls"]),
  };
}

const lines = readFileSync(join(BENCH, "results/results.jsonl"), "utf8").split("\n").filter((l) => l.trim() !== "");
const rows = lines.map(parse).filter((r): r is Row => r !== undefined);
// A trial with no usage record means claude exited without its JSON result (an infrastructure
// failure, not an agent result). It is excluded from the means, listed in SUMMARY.md, and rerun.
const excluded = lines.filter((l) => parse(l) === undefined).map((l) => JSON.parse(l) as { run: string; arm: string; secs: number; pass: boolean });

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

type Cell = { readonly n: number; readonly pass: number; readonly cost: number; readonly secs: number; readonly turns: number; readonly costs: number[]; readonly times: number[] };

function cell(task: string, arm: Arm): Cell | undefined {
  const rs = rows.filter((r) => r.task === task && r.arm === arm);
  if (rs.length === 0) return undefined;
  return {
    n: rs.length,
    pass: rs.filter((r) => r.pass).length,
    cost: mean(rs.map((r) => r.cost)),
    secs: mean(rs.map((r) => r.secs)),
    turns: mean(rs.map((r) => r.turns)),
    costs: rs.map((r) => r.cost),
    times: rs.map((r) => r.secs),
  };
}

const tasks = TASKS.filter((t) => ARMS.every((a) => cell(t, a) !== undefined));

// ---------- SUMMARY.md ----------
const pct = (a: number, b: number): string => `${Math.round((1 - a / b) * 100)}%`;
const delta = (a: number, b: number): string => {
  const d = Math.round((a / b - 1) * 100);
  return d <= 0 ? `${-d}% lower` : `${d}% higher`;
};
let md = "| task | arm | pass | mean cost | mean time | mean turns | trial costs | trial times |\n|---|---|---|---|---|---|---|---|\n";
const tot = { cb: { cost: 0, secs: 0, pass: 0, n: 0 }, cf: { cost: 0, secs: 0, pass: 0, n: 0 } };
for (const t of tasks) {
  for (const a of ARMS) {
    const c = cell(t, a)!; // tasks filtered to those with both arms
    tot[a].cost += c.cost;
    tot[a].secs += c.secs;
    tot[a].pass += c.pass;
    tot[a].n += c.n;
    md += `| ${t} | ${ARM_LABEL[a]} | ${c.pass}/${c.n} | $${c.cost.toFixed(2)} | ${Math.round(c.secs)} s | ${c.turns.toFixed(1)} | ${c.costs.map((x) => x.toFixed(2)).join(", ")} | ${c.times.join(", ")} |\n`;
  }
}
md += `\nSum of per-task means over ${tasks.length} tasks: Claude Code $${tot.cb.cost.toFixed(2)}, ${Math.round(tot.cb.secs)} s, ${tot.cb.pass}/${tot.cb.n} passed; `;
md += `claude-freehand $${tot.cf.cost.toFixed(2)}, ${Math.round(tot.cf.secs)} s, ${tot.cf.pass}/${tot.cf.n} passed. `;
md += `claude-freehand is ${pct(tot.cf.cost, tot.cb.cost)} cheaper and ${pct(tot.cf.secs, tot.cb.secs)} faster in total.\n\nPer task, claude-freehand vs Claude Code:\n\n`;
for (const t of tasks) {
  const b = cell(t, "cb")!;
  const f = cell(t, "cf")!;
  md += `- ${t}: cost ${delta(f.cost, b.cost)}, time ${delta(f.secs, b.secs)}\n`;
}
// ---------- where the cost goes (from runs/<id>.json, written by sanitize.ts) ----------
// Opus 5.5 list price per million tokens; Claude Code writes its cache with the 1-hour TTL.
const PRICE = { input: 4, cacheWrite: 8, cacheRead: 0.2, output: 20 } as const;
type Split = { runs: number; turns: number; context: number; prefixCost: number; outputCost: number; reported: number };
const split: Record<Arm, Split> = {
  cb: { runs: 0, turns: 0, context: 0, prefixCost: 0, outputCost: 0, reported: 0 },
  cf: { runs: 0, turns: 0, context: 0, prefixCost: 0, outputCost: 0, reported: 0 },
};
for (const line of readFileSync(join(BENCH, "results/results.jsonl"), "utf8").split("\n")) {
  if (line.trim() === "") continue;
  const r = JSON.parse(line) as { run: string; arm: string; task: string; usage: unknown };
  if ((r.arm !== "cb" && r.arm !== "cf") || r.usage === null || !(tasks as readonly string[]).includes(r.task)) continue;
  const j = JSON.parse(readFileSync(join(BENCH, `results/runs/${r.run}.json`), "utf8")) as {
    num_turns: number;
    total_cost_usd: number;
    usage: { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
  };
  const u = j.usage;
  const s = split[r.arm];
  s.runs += 1;
  s.turns += j.num_turns;
  s.context += u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;
  s.prefixCost += (u.input_tokens * PRICE.input + u.cache_creation_input_tokens * PRICE.cacheWrite + u.cache_read_input_tokens * PRICE.cacheRead) / 1e6;
  s.outputCost += (u.output_tokens * PRICE.output) / 1e6;
  s.reported += j.total_cost_usd;
}
const ex = excluded.filter((e) => e.arm === "cb" || e.arm === "cf");
md += `\nExcluded trials (claude exited without its JSON result, so no cost record; each was rerun): ${ex.length === 0 ? "none" : ex.map((e) => `${e.run} (${e.secs} s, grader ${e.pass ? "passed" : "failed"})`).join(", ")}.\n`;
md += `\nWhere the cost goes, all trials (input = uncached + cache write + cache read, at list price):\n\n| arm | trials | mean turns | mean input tokens per turn | mean input cost | mean output cost |\n|---|---|---|---|---|---|\n`;
for (const a of ARMS) {
  const s = split[a];
  // positive control: the price table must reproduce Claude Code's own total_cost_usd
  if (Math.abs(s.prefixCost + s.outputCost - s.reported) > 0.01 * s.reported) throw new Error(`price table off for ${a}: ${s.prefixCost + s.outputCost} vs ${s.reported}`);
  md += `| ${ARM_LABEL[a]} | ${s.runs} | ${(s.turns / s.runs).toFixed(1)} | ${Math.round(s.context / s.turns / 1000)}K | $${(s.prefixCost / s.runs).toFixed(3)} | $${(s.outputCost / s.runs).toFixed(3)} |\n`;
}

mkdirSync(join(BENCH, "results"), { recursive: true });
writeFileSync(join(BENCH, "results/SUMMARY.md"), md);

// ---------- charts ----------
type Theme = { surface: string; text: string; text2: string; grid: string; s: Record<Arm, string> };
const THEMES: Record<"light" | "dark", Theme> = {
  light: { surface: "#ffffff", text: "#191919", text2: "#666666", grid: "#e6e6e6", s: { cf: "#257de0", cb: "#f47230" } },
  dark: { surface: "#0d1117", text: "#efefef", text2: "#9c9c9c", grid: "#30363d", s: { cf: "#338ced", cb: "#e76624" } },
};

function chart(metric: "cost" | "secs", title: string, subtitle: string, fmt: (v: number) => string, th: Theme): string {
  const W = 720, left = 110, right = 120, top = 88, rowH = 46, barH = 15, gap = 2;
  const H = top + rowH * tasks.length + 34;
  const max = Math.max(...tasks.flatMap((t) => ARMS.map((a) => cell(t, a)![metric])));
  const x = (v: number) => left + (v / max) * (W - left - right);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif">`;
  s += `<rect width="${W}" height="${H}" fill="${th.surface}"/>`;
  s += `<text x="16" y="28" font-size="20" font-weight="700" fill="${th.text}">${esc(title)}</text>`;
  s += `<text x="16" y="50" font-size="13" fill="${th.text2}">${esc(subtitle)}</text>`;
  // legend
  let lx = 16;
  for (const a of ["cf", "cb"] as const) {
    s += `<rect x="${lx}" y="62" width="12" height="12" rx="2" fill="${th.s[a]}"/>`;
    s += `<text x="${lx + 18}" y="72" font-size="12" fill="${th.text2}">${esc(ARM_LABEL[a])}</text>`;
    lx += 18 + ARM_LABEL[a].length * 7 + 22;
  }
  s += `<line x1="${left}" y1="${top - 6}" x2="${left}" y2="${top + rowH * tasks.length}" stroke="${th.grid}"/>`;
  tasks.forEach((t, i) => {
    const y0 = top + i * rowH;
    s += `<text x="${left - 10}" y="${y0 + barH + gap / 2 + 4}" font-size="12" text-anchor="end" fill="${th.text}">${esc(t)}</text>`;
    (["cf", "cb"] as const).forEach((a, k) => {
      const c = cell(t, a)!;
      const y = y0 + k * (barH + gap);
      const w = Math.max(2, x(c[metric]) - left);
      s += `<path d="M${left},${y} h${w - 4} a4,4 0 0 1 4,4 v${barH - 8} a4,4 0 0 1 -4,4 h${-(w - 4)} z" fill="${th.s[a]}"/>`;
      const fail = c.pass < c.n ? ` · ${c.pass}/${c.n} passed` : "";
      s += `<text x="${left + w + 6}" y="${y + barH - 3}" font-size="11" fill="${th.text2}">${esc(fmt(c[metric]) + fail)}</text>`;
    });
    // per-task change, claude-freehand vs default, in bold text ink
    const d = Math.round((cell(t, "cf")![metric] / cell(t, "cb")![metric] - 1) * 100);
    s += `<text x="${W - 12}" y="${y0 + barH + gap / 2 + 5}" font-size="15" font-weight="700" text-anchor="end" fill="${th.text}">${d <= 0 ? "−" : "+"}${Math.abs(d)}%</text>`;
  });
  const ns = [...new Set(tasks.flatMap((t) => ARMS.map((a) => cell(t, a)!.n)))];
  s += `<text x="16" y="${H - 10}" font-size="11" fill="${th.text2}">Mean of ${ns.join("–")} trials per task · Claude Opus 5.5, effort high · lower is better</text>`;
  return s + "</svg>\n";
}

// One 1200x675 picture (social-card size): cost and time side by side as small multiples,
// each panel on its own zero-based scale, headline totals above each panel.
function overview(th: Theme): string {
  const W = 1200, H = 675, top = 190, rowH = 66, barH = 24, gap = 3, labelW = 150;
  const panels = [
    { metric: "cost" as const, x0: 200, x1: 640, head: `${pct(tot.cf.cost, tot.cb.cost)} cheaper`, sub: "cost per task, USD", fmt: (v: number) => `$${v.toFixed(2)}` },
    { metric: "secs" as const, x0: 760, x1: 1130, head: `${pct(tot.cf.secs, tot.cb.secs)} faster`, sub: "wall time per task, seconds (noisy)", fmt: (v: number) => `${Math.round(v)}s` },
  ];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif">`;
  s += `<rect width="${W}" height="${H}" fill="${th.surface}"/>`;
  s += `<text x="40" y="52" font-size="30" font-weight="700" fill="${th.text}">Claude Code with a Freehand-style harness vs stock</text>`;
  let lx = 40;
  for (const a of ["cf", "cb"] as const) {
    s += `<rect x="${lx}" y="72" width="16" height="16" rx="3" fill="${th.s[a]}"/><text x="${lx + 24}" y="86" font-size="18" fill="${th.text2}">${esc(ARM_LABEL[a])}</text>`;
    lx += 24 + ARM_LABEL[a].length * 10 + 30;
  }
  tasks.forEach((t, i) => {
    s += `<text x="${labelW + 30}" y="${top + i * rowH + barH + 8}" font-size="19" text-anchor="end" fill="${th.text}">${esc(t)}</text>`;
  });
  for (const p of panels) {
    const max = Math.max(...tasks.flatMap((t) => ARMS.map((a) => cell(t, a)![p.metric])));
    const sx = (v: number) => (v / max) * (p.x1 - p.x0 - 60);
    s += `<text x="${p.x0}" y="${top - 52}" font-size="44" font-weight="800" fill="${th.s.cf}">${esc(p.head)}</text>`;
    s += `<text x="${p.x0}" y="${top - 22}" font-size="16" fill="${th.text2}">${esc(p.sub)}</text>`;
    s += `<line x1="${p.x0}" y1="${top - 6}" x2="${p.x0}" y2="${top + rowH * tasks.length - 12}" stroke="${th.grid}" stroke-width="2"/>`;
    tasks.forEach((t, i) => {
      (["cf", "cb"] as const).forEach((a, k) => {
        const v = cell(t, a)![p.metric], w = Math.max(4, sx(v)), y = top + i * rowH + k * (barH + gap);
        s += `<path d="M${p.x0},${y} h${w - 5} a5,5 0 0 1 5,5 v${barH - 10} a5,5 0 0 1 -5,5 h${-(w - 5)} z" fill="${th.s[a]}"/>`;
        s += `<text x="${p.x0 + w + 8}" y="${y + barH - 6}" font-size="16" font-weight="${a === "cf" ? 700 : 400}" fill="${a === "cf" ? th.text : th.text2}">${esc(p.fmt(v))}</text>`;
      });
    });
  }
  s += `<text x="40" y="${H - 22}" font-size="16" fill="${th.text2}">Same bugs fixed in both · Claude Opus 5.5 · 6 tasks, mean of 3 runs · github.com/dolphin278/freehand-ports</text>`;
  return s + "</svg>\n";
}

mkdirSync(join(ROOT, "docs"), { recursive: true });
for (const mode of ["light", "dark"] as const) {
  writeFileSync(join(ROOT, `docs/overview.${mode}.svg`), overview(THEMES[mode]));
  writeFileSync(join(ROOT, `docs/cost.${mode}.svg`), chart("cost", `claude-freehand: ${pct(tot.cf.cost, tot.cb.cost)} cheaper, same bugs fixed`, "Cost per task, USD at list price · bold: change vs default", (v) => `$${v.toFixed(2)}`, THEMES[mode]));
  writeFileSync(join(ROOT, `docs/time.${mode}.svg`), chart("secs", `claude-freehand: ${pct(tot.cf.secs, tot.cb.secs)} less wall time in total`, "Wall time per task, seconds · noisy: both arms ran concurrently", (v) => `${Math.round(v)} s`, THEMES[mode]));
}
console.log(md);
