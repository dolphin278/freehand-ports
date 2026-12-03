import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mergeBranch, runBounded } from "./merge.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function sh(dir: string, ...cmd: string[]): Promise<string> {
  const r = await runBounded(cmd, dir);
  if (r.code !== 0) throw new Error(`${cmd.join(" ")}: ${r.err}`);
  return r.out;
}

async function repoWithBranch(conflict: boolean): Promise<string> {
  const d = mkdtempSync(join(tmpdir(), "merge-"));
  dirs.push(d);
  await sh(d, "git", "init", "-q", "-b", "main");
  await sh(d, "git", "config", "user.name", "t");
  await sh(d, "git", "config", "user.email", "t@example.com");
  writeFileSync(join(d, "f.txt"), "one\n");
  await sh(d, "git", "add", "-A");
  await sh(d, "git", "commit", "-qm", "base");
  await sh(d, "git", "checkout", "-qb", "topic");
  writeFileSync(join(d, "f.txt"), "topic\n");
  await sh(d, "git", "commit", "-qam", "topic");
  await sh(d, "git", "checkout", "-q", "main");
  writeFileSync(join(d, conflict ? "f.txt" : "g.txt"), "main\n");
  await sh(d, "git", "add", "-A");
  await sh(d, "git", "commit", "-qm", "main moves");
  return d;
}

test("mergeBranch merges a clean branch with a merge commit", async () => {
  const d = await repoWithBranch(false);
  expect(await mergeBranch(d, "topic")).toBe(true);
  expect(await sh(d, "git", "log", "-1", "--format=%s")).toBe("merge topic");
});

test("mergeBranch aborts on a conflict and leaves main as it was", async () => {
  const d = await repoWithBranch(true);
  const before = await sh(d, "git", "rev-parse", "HEAD");
  expect(await mergeBranch(d, "topic")).toBe(false);
  expect(await sh(d, "git", "rev-parse", "HEAD")).toBe(before);
});
