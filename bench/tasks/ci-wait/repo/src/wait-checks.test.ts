import { expect, test } from "bun:test";
import { type CheckRun, latestRun, verdict, waitChecks } from "./wait-checks.ts";

const done = (conclusion: string): CheckRun => ({ status: "completed", conclusion });
const busy: CheckRun = { status: "in_progress", conclusion: "" };

test("verdict: green only when every check succeeded", () => {
  expect(verdict(new Map([["ci", done("success")], ["lint", done("success")]]))).toEqual({ kind: "green" });
  expect(verdict(new Map([["ci", done("success")], ["lint", busy]]))).toEqual({ kind: "waiting", on: ["lint"] });
  expect(verdict(new Map([["ci", undefined]]))).toEqual({ kind: "waiting", on: ["ci"] });
  expect(verdict(new Map([["ci", done("failure")]]))).toEqual({ kind: "red", why: "ci: failure" });
  expect(verdict(new Map([["ci", done("skipped")]]))).toEqual({ kind: "red", why: "ci: skipped" });
});

test("waitChecks: polls until green, stops on red, gives up after the bound", async () => {
  const said: string[] = [];
  const sleep = async () => {};
  let n = 0;
  expect(await waitChecks(async () => (++n < 3 ? busy : done("success")), ["ci"], (s) => said.push(s), sleep)).toBe(true);
  expect(await waitChecks(async () => done("failure"), ["ci"], (s) => said.push(s), sleep)).toBe(false);
  expect(await waitChecks(async () => busy, ["ci"], (s) => said.push(s), sleep, 60_000, 20_000)).toBe(false);
  expect(said).toEqual(["not releasing: ci: failure", "not releasing: still waiting on ci after 1 min"]);
});

test("latestRun reads the newest run by name and throws on an HTTP error", async () => {
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const u = new URL(req.url);
      if (u.searchParams.get("check_name") === "down") return new Response("", { status: 500 });
      if (u.searchParams.get("check_name") === "none") return Response.json({ check_runs: [] });
      return Response.json({ check_runs: [{ status: "completed", conclusion: "success" }] });
    },
  });
  try {
    const api = `http://localhost:${server.port}`;
    expect(await latestRun(api, "t", "abc", "ci")).toEqual(done("success"));
    expect(await latestRun(api, "t", "abc", "none")).toBeUndefined();
    expect(latestRun(api, "t", "abc", "down")).rejects.toThrow("HTTP 500");
  } finally {
    server.stop(true);
  }
});
