/**
 * Release gate: wait until every named CI check on a commit has succeeded, and stop as soon as one has not.
 *
 * A release job starts as soon as a commit lands, often while its CI is still running. It calls `waitChecks`
 * first and only ships when every required check is green.
 */

/** One check run as the hosting API reports it; `conclusion` is "" until the run completes. */
export type CheckRun = { readonly status: string; readonly conclusion: string };

/** The CI API could not answer (a 5xx or a failed connection): says nothing about the check, so it waits. */
export const UNAVAILABLE: unique symbol = Symbol("unavailable");

/** One read of a check: its newest run, undefined (none yet), or UNAVAILABLE. */
export type Read = CheckRun | undefined | typeof UNAVAILABLE;

/** Where a set of checks stands. */
export type Verdict =
  | { readonly kind: "green" }
  | { readonly kind: "waiting"; readonly on: readonly string[] }
  | { readonly kind: "red"; readonly why: string };

/** The verdict for each named check's newest run (`undefined`: none has started yet, so it waits). */
export function verdict(runs: ReadonlyMap<string, Read>): Verdict {
  const on: string[] = [];
  for (const [name, run] of runs) {
    if (run === undefined || run === UNAVAILABLE || run.status !== "completed") on.push(name);
    else if (run.conclusion !== "success") return { kind: "red", why: `${name}: ${run.conclusion}` };
  }
  return on.length === 0 ? { kind: "green" } : { kind: "waiting", on };
}

const field = (o: unknown, k: string): unknown =>
  typeof o === "object" && o !== null ? Reflect.get(o, k) : undefined;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The newest run of check `name` on commit `sha`, or undefined if none exists. A failed request throws. */
export async function latestRun(api: string, token: string, sha: string, name: string): Promise<Read> {
  const url = `${api}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest`;
  let r: Response;
  try {
    r = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  } catch {
    return UNAVAILABLE;
  }
  if (r.status >= 500) return UNAVAILABLE;
  if (!r.ok) throw new Error(`check-runs for ${name}: HTTP ${r.status}`);
  const body: unknown = await r.json();
  const runs = field(body, "check_runs");
  const first: unknown = Array.isArray(runs) ? runs[0] : undefined;
  return first === undefined ? undefined : { status: str(field(first, "status")), conclusion: str(field(first, "conclusion")) };
}

/** Poll every `everyMs` until green (true), red, or `forMs` elapsed (false). */
export async function waitChecks(
  read: (name: string) => Promise<Read>,
  names: readonly string[],
  say: (s: string) => void,
  sleep: (ms: number) => Promise<void>,
  forMs = 30 * 60_000,
  everyMs = 20_000,
): Promise<boolean> {
  for (let waited = 0; ; waited += everyMs) {
    const runs = new Map<string, Read>();
    for (const n of names) runs.set(n, await read(n));
    const v = verdict(runs);
    if (v.kind === "green") return true;
    if (v.kind === "red") {
      say(`not releasing: ${v.why}`);
      return false;
    }
    if (waited >= forMs) {
      say(`not releasing: still waiting on ${v.on.join(", ")} after ${forMs / 60_000} min`);
      return false;
    }
    await sleep(everyMs);
  }
}
