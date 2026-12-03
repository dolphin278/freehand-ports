import { git } from "./git.ts";

/** The branch checked out in `dir`. */
export const currentBranch = (dir: string): string => git(dir, "rev-parse", "--abbrev-ref", "HEAD");

/** Files changed between `base` and HEAD in `dir`, sorted. */
export const changedSince = (dir: string, base: string): string[] =>
  git(dir, "diff", "--name-only", `${base}..HEAD`)
    .split("\n")
    .filter((s) => s !== "")
    .sort();

/** Tag HEAD in `dir` as `v<version>` and return the tagged commit. */
export function tagRelease(dir: string, version: string): string {
  git(dir, "tag", `v${version}`);
  return git(dir, "rev-parse", `v${version}^{commit}`);
}
