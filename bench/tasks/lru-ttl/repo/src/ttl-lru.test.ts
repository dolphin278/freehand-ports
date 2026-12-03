import { expect, test } from "bun:test";
import { TtlLru } from "./ttl-lru.ts";

function make(max = 3, ttlMs = 100) {
  const clock = { t: 1000 };
  const cache = new TtlLru<string, number>({ max, ttlMs, now: () => clock.t });
  return { cache, clock };
}

test("set and get round-trip", () => {
  const { cache } = make();
  cache.set("a", 1);
  cache.set("b", 2);
  expect(cache.get("a")).toBe(1);
  expect(cache.get("b")).toBe(2);
  expect(cache.get("c")).toBeUndefined();
  expect(cache.size).toBe(2);
});

test("evicts the least recently used entry when full", () => {
  const { cache } = make(3);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  cache.get("a");
  cache.set("d", 4);
  expect(cache.has("b")).toBe(false);
  expect(cache.keys()).toEqual(["d", "a", "c"]);
});

test("set on an existing key replaces the value", () => {
  const { cache } = make();
  cache.set("a", 1);
  cache.set("a", 2);
  expect(cache.get("a")).toBe(2);
  expect(cache.size).toBe(1);
});

test("an entry is gone once its ttl has passed", () => {
  const { cache, clock } = make(3, 100);
  cache.set("a", 1);
  clock.t += 99;
  expect(cache.has("a")).toBe(true);
  clock.t += 1;
  expect(cache.has("a")).toBe(false);
});

test("delete reports whether the key was present", () => {
  const { cache } = make();
  cache.set("a", 1);
  expect(cache.delete("a")).toBe(true);
  expect(cache.delete("a")).toBe(false);
});
