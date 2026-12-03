import { cleanEnv } from "./clean-env.ts";

/** Run git in `dir` and return trimmed stdout; throws with stderr on a non-zero exit. */
export function git(dir: string, ...args: string[]): string {
  const r = Bun.spawnSync({ cmd: ["git", ...args], cwd: dir, env: cleanEnv(), stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString().trim()}`);
  return r.stdout.toString().trim();
}
