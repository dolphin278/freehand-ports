// Forwards OpenAI-compatible chat calls to OpenRouter: injects the real key, data_collection: deny and usage
// accounting; refuses once the summed cost reaches CAP_USD. Logs one JSON line per call to LOG.
import { appendFileSync, readFileSync, existsSync } from "node:fs";

const KEY = process.env["OR_KEY"] ?? "";
const CAP = Number(process.env["CAP_USD"] ?? "15");
const LOG = process.env["LOG"] ?? "calls.jsonl";
const RUNFILE = process.env["RUNFILE"] ?? "current-run";

// Resume the running total across proxy restarts.
let spent = 0;
if (existsSync(LOG)) {
  for (const l of readFileSync(LOG, "utf8").split("\n")) if (l) spent = Math.max(spent, Number(JSON.parse(l).spent) || 0);
}

Bun.serve({
  port: Number(process.env["PORT"] ?? "8787"),
  hostname: "0.0.0.0",
  idleTimeout: 255,
  async fetch(req) {
    const u = new URL(req.url);
    if (spent >= CAP) {
      return Response.json({ error: { message: `pilot cap $${CAP} reached` } }, { status: 402 });
    }
    let body: string | undefined;
    if (req.method === "POST") {
      const j = (await req.json()) as Record<string, unknown>;
      const prov = typeof j["provider"] === "object" && j["provider"] !== null ? j["provider"] : {};
      j["provider"] = { ...prov, data_collection: "deny" };
      j["usage"] = { include: true };
      body = JSON.stringify(j);
    }
    const r = await fetch("https://openrouter.ai" + u.pathname + u.search, {
      method: req.method,
      body,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${KEY}`,
        accept: req.headers.get("accept") ?? "*/*",
      },
    });
    if (!r.body || req.method !== "POST") return r;
    const [a, b] = r.body.tee();
    const run = existsSync(RUNFILE) ? readFileSync(RUNFILE, "utf8").trim() : "";
    void (async () => {
      const t = await new Response(b).text();
      const m = [...t.matchAll(/"cost":\s*([0-9.eE-]+)/g)].map((x) => Number(x[1]));
      const cost = m.length > 0 ? (m[m.length - 1] ?? 0) : 0;
      spent += cost;
      const c = [...t.matchAll(/"cached_tokens":\s*([0-9]+)/g)].map((x) => Number(x[1]));
      const cached = c.length > 0 ? (c[c.length - 1] ?? 0) : 0;
      const w = [...t.matchAll(/"cache_write_tokens":\s*([0-9]+)/g)].map((x) => Number(x[1]));
      const written = w.length > 0 ? (w[w.length - 1] ?? 0) : 0;
      appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), run, status: r.status, cost, cached, written, spent }) + "\n");
    })();
    const h = new Headers(r.headers);
    h.delete("content-encoding");
    h.delete("content-length");
    return new Response(a, { status: r.status, headers: h });
  },
});
console.log(`proxy up, spent so far $${spent.toFixed(4)}, cap $${CAP}`);
