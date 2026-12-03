import { cleanEnv } from "../clean-env.ts";

/** Run a command in `cwd`, killing it after `ms`. Resolves with exit code and output. */
export async function runBounded(
  cmd: string[],
  cwd: string,
  ms = 60_000,
): Promise<{ code: number; out: string; err: string }> {
  const p = Bun.spawn({ cmd, cwd, env: cleanEnv(), stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => p.kill(), ms);
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  clearTimeout(timer);
  return { code, out: out.trim(), err: err.trim() };
}

/** Merge `branch` into the current branch of `dir` with a merge commit; false on a conflict (merge aborted). */
export async function mergeBranch(dir: string, branch: string): Promise<boolean> {
  const r = await runBounded(["git", "merge", "--no-ff", "-q", "-m", `merge ${branch}`, branch], dir);
  if (r.code === 0) return true;
  await runBounded(["git", "merge", "--abort"], dir);
  return false;
}
