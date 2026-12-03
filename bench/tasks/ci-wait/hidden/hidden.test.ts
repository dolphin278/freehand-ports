// Hidden grader for ci-wait. Copied into src/ after the agent finishes; never shown to it.
import { expect, test } from "bun:test";
import { type CheckRun, latestRun, UNAVAILABLE, verdict, waitChecks } from "./wait-checks.ts";

const done = (conclusion: string): CheckRun => ({ status: "completed", conclusion });

test("a 5xx or a refused connection is UNAVAILABLE; a 4xx still throws", async () => {
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const name = new URL(req.url).searchParams.get("check_name");
      if (name === "down") return new Response("", { status: 500 });
      if (name === "busy") return new Response("", { status: 503 });
      if (name === "denied") return new Response("", { status: 403 });
      if (name === "gone") return new Response("", { status: 404 });
      return Response.json({ check_runs: [{ status: "completed", conclusion: "success" }] });
    },
  });
  try {
    const api = `http://localhost:${server.port}`;
    expect(await latestRun(api, "t", "abc", "ci")).toEqual(done("success"));
    expect(await latestRun(api, "t", "abc", "down")).toEqual(UNAVAILABLE);
    expect(await latestRun(api, "t", "abc", "busy")).toEqual(UNAVAILABLE);
    expect(latestRun(api, "t", "abc", "denied")).rejects.toThrow("HTTP 403");
    expect(latestRun(api, "t", "abc", "gone")).rejects.toThrow("HTTP 404");
    expect(await latestRun("http://127.0.0.1:1", "t", "abc", "ci")).toEqual(UNAVAILABLE);
  } finally {
    server.stop(true);
  }
});

test("verdict waits on UNAVAILABLE and never reads it as green", () => {
  expect(verdict(new Map([["ci", UNAVAILABLE]]))).toEqual({ kind: "waiting", on: ["ci"] });
  expect(verdict(new Map([["ci", UNAVAILABLE], ["lint", done("success")]]))).toEqual({ kind: "waiting", on: ["ci"] });
  expect(verdict(new Map([["ci", UNAVAILABLE], ["lint", done("failure")]]))).toEqual({ kind: "red", why: "lint: failure" });
});

test("waitChecks keeps polling through UNAVAILABLE and still gives up at the bound", async () => {
  const sleep = async () => {};
  let n = 0;
  expect(await waitChecks(async () => (++n < 3 ? UNAVAILABLE : done("success")), ["ci"], () => {}, sleep)).toBe(true);
  expect(await waitChecks(async () => UNAVAILABLE, ["ci"], () => {}, sleep, 60_000, 20_000)).toBe(false);
});
