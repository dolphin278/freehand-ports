import { afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changelog } from "./changelog.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const run = (dir: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z" } });

test("changelog lists subjects since a base, newest first", () => {
  const d = mkdtempSync(join(tmpdir(), "changelog-"));
  dirs.push(d);
  run(d, "init", "-q", "-b", "main");
  run(d, "config", "user.name", "t");
  run(d, "config", "user.email", "t@example.com");
  writeFileSync(join(d, "x"), "0");
  run(d, "add", "-A");
  run(d, "commit", "-qm", "start");
  run(d, "tag", "v0");
  for (const s of ["add parser", "fix parser"]) {
    writeFileSync(join(d, "x"), s);
    run(d, "commit", "-qam", s);
  }
  expect(changelog(d, "v0")).toEqual(["- fix parser", "- add parser"]);
});
