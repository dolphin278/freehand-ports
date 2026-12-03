import { execFileSync } from "node:child_process";

/** One changelog line per commit subject in `dir` since `base`, newest first. */
export function changelog(dir: string, base: string): string[] {
  const out = execFileSync("git", ["log", "--format=- %s", `${base}..HEAD`], { cwd: dir, encoding: "utf8" });
  return out.split("\n").filter((s) => s !== "");
}
