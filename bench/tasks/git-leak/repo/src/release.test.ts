import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git } from "./git.ts";
import { changedSince, currentBranch, tagRelease } from "./release.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A throwaway repo with one commit on `main`. */
function tempRepo(): string {
  const d = mkdtempSync(join(tmpdir(), "release-"));
  dirs.push(d);
  git(d, "init", "-q", "-b", "main");
  git(d, "config", "user.name", "t");
  git(d, "config", "user.email", "t@example.com");
  writeFileSync(join(d, "a.txt"), "a\n");
  git(d, "add", "-A");
  git(d, "commit", "-qm", "base");
  return d;
}

test("currentBranch and changedSince follow a feature branch", () => {
  const d = tempRepo();
  git(d, "checkout", "-qb", "feature");
  writeFileSync(join(d, "b.txt"), "b\n");
  writeFileSync(join(d, "c.txt"), "c\n");
  git(d, "add", "-A");
  git(d, "commit", "-qm", "feature work");
  expect(currentBranch(d)).toBe("feature");
  expect(changedSince(d, "main")).toEqual(["b.txt", "c.txt"]);
});

test("tagRelease tags HEAD", () => {
  const d = tempRepo();
  expect(tagRelease(d, "1.2.0")).toBe(git(d, "rev-parse", "HEAD"));
});
