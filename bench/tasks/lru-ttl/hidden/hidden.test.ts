import { expect, test } from "bun:test";
import { type EvictReason, TtlLru } from "./ttl-lru.ts";

type Ev = [string, number, EvictReason];
function make(max = 3, ttlMs = 100) {
  const clock = { t: 5000 };
  const log: Ev[] = [];
  const cache = new TtlLru<string, number>({ max, ttlMs, now: () => clock.t, onEvict: (k, v, r) => log.push([k, v, r]) });
  return { cache, clock, log };
}

test("size does not count expired entries", () => {
  const { cache, clock } = make();
  cache.set("a", 1);
  cache.set("b", 2, 500);
  clock.t += 100;
  expect(cache.size).toBe(1);
});

test("get of an expired entry returns undefined and reports expired once", () => {
  const { cache, clock, log } = make();
  cache.set("a", 1);
  clock.t += 100;
  expect(cache.get("a")).toBeUndefined();
  expect(cache.get("a")).toBeUndefined();
  expect(log).toEqual([["a", 1, "expired"]]);
});

test("expiry boundary: live at t+d-1, expired at t+d", () => {
  const { cache, clock } = make();
  cache.set("a", 1, 10);
  clock.t += 9;
  expect(cache.get("a")).toBe(1);
  clock.t += 1;
  expect(cache.get("a")).toBeUndefined();
});

test("per-entry ttl overrides the default", () => {
  const { cache, clock } = make(3, 100);
  cache.set("short", 1, 5);
  cache.set("long", 2, 1000);
  cache.set("dflt", 3);
  clock.t += 5;
  expect(cache.keys()).toEqual(["dflt", "long"]);
  clock.t += 95;
  expect(cache.keys()).toEqual(["long"]);
});

test("set on an existing key refreshes recency and restarts the ttl", () => {
  const { cache, clock, log } = make(3, 100);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  cache.set("a", 10);
  expect(cache.keys()).toEqual(["a", "c", "b"]);
  expect(log).toEqual([["a", 1, "replaced"]]);
  cache.set("d", 4);
  expect(log[1]).toEqual(["b", 2, "capacity"]);
  clock.t += 60;
  cache.set("a", 11, 100);
  clock.t += 60;
  expect(cache.get("a")).toBe(11);
});

test("get refreshes recency of a live entry", () => {
  const { cache } = make(3);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  expect(cache.get("a")).toBe(1);
  expect(cache.keys()).toEqual(["a", "c", "b"]);
});

test("has, size, keys and delete-miss never change recency", () => {
  const { cache, log } = make(3);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  expect(cache.has("a")).toBe(true);
  void cache.size;
  cache.keys();
  expect(cache.delete("zzz")).toBe(false);
  expect(cache.keys()).toEqual(["c", "b", "a"]);
  cache.set("d", 4);
  expect(log).toEqual([["a", 1, "capacity"]]);
});

test("capacity eviction prefers expired entries and reports them as expired", () => {
  const { cache, clock, log } = make(3, 100);
  cache.set("a", 1, 10);
  cache.set("b", 2, 1000);
  cache.set("c", 3, 1000);
  clock.t += 10;
  cache.set("d", 4);
  expect(log).toEqual([["a", 1, "expired"]]);
  expect(cache.keys()).toEqual(["d", "c", "b"]);
});

test("an expired entry in the middle is swept, the live LRU survives", () => {
  const { cache, clock, log } = make(3, 100);
  cache.set("a", 1, 1000);
  cache.set("b", 2, 10);
  cache.set("c", 3, 1000);
  clock.t += 10;
  cache.set("d", 4);
  expect(log).toEqual([["b", 2, "expired"]]);
  expect(cache.keys()).toEqual(["d", "c", "a"]);
});

test("set of an expired existing key reports expired, not replaced", () => {
  const { cache, clock, log } = make();
  cache.set("a", 1, 10);
  clock.t += 10;
  cache.set("a", 2);
  expect(log).toEqual([["a", 1, "expired"]]);
  expect(cache.get("a")).toBe(2);
});

test("sweep reports several expired entries least recently used first, already removed", () => {
  const clock = { t: 5000 };
  const seen: [string, number][] = [];
  const c = new TtlLru<string, number>({
    max: 5,
    ttlMs: 10,
    now: () => clock.t,
    onEvict: (k) => seen.push([k, c.size]),
  });
  c.set("a", 1);
  c.set("b", 2);
  c.set("c", 3);
  c.get("a");
  clock.t += 10;
  expect(c.size).toBe(0);
  // order of last use: b, c, a
  expect(seen.map(([k]) => k)).toEqual(["b", "c", "a"]);
});

test("delete reports deleted for live keys; expired keys report expired and return false", () => {
  const { cache, clock, log } = make();
  cache.set("a", 1);
  cache.set("b", 2, 10);
  expect(cache.delete("a")).toBe(true);
  clock.t += 10;
  expect(cache.delete("b")).toBe(false);
  expect(log).toEqual([["a", 1, "deleted"], ["b", 2, "expired"]]);
});

test("has returns false for expired entries and does not report for live ones", () => {
  const { cache, clock, log } = make();
  cache.set("a", 1);
  expect(cache.has("a")).toBe(true);
  expect(cache.get("a")).toBe(1);
  expect(log).toEqual([]);
  clock.t += 100;
  expect(cache.has("a")).toBe(false);
  expect(log).toEqual([["a", 1, "expired"]]);
});

test("works without onEvict and with the default clock", () => {
  const c = new TtlLru<string, number>({ max: 1, ttlMs: 60_000 });
  c.set("a", 1);
  c.set("b", 2);
  expect(c.keys()).toEqual(["b"]);
  expect(c.get("a")).toBeUndefined();
  expect(c.get("b")).toBe(2);
});

// ---- model-based property test -------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reference model: an array ordered least recently used first. */
class Model {
  items: { k: string; v: number; exp: number }[] = [];
  log: Ev[] = [];
  constructor(readonly max: number, readonly ttl: number, readonly clock: { t: number }) {}
  sweep(): void {
    const gone = this.items.filter((i) => this.clock.t >= i.exp);
    this.items = this.items.filter((i) => this.clock.t < i.exp);
    for (const i of gone) this.log.push([i.k, i.v, "expired"]);
  }
  get(k: string): number | undefined {
    this.sweep();
    const idx = this.items.findIndex((i) => i.k === k);
    if (idx < 0) return undefined;
    const [it] = this.items.splice(idx, 1);
    this.items.push(it!);
    return it!.v;
  }
  set(k: string, v: number, ttl?: number): void {
    this.sweep();
    const idx = this.items.findIndex((i) => i.k === k);
    if (idx >= 0) {
      const [old] = this.items.splice(idx, 1);
      this.log.push([k, old!.v, "replaced"]);
    } else if (this.items.length >= this.max) {
      const old = this.items.shift()!;
      this.log.push([old.k, old.v, "capacity"]);
    }
    this.items.push({ k, v, exp: this.clock.t + (ttl ?? this.ttl) });
  }
  has(k: string): boolean {
    this.sweep();
    return this.items.some((i) => i.k === k);
  }
  delete(k: string): boolean {
    this.sweep();
    const idx = this.items.findIndex((i) => i.k === k);
    if (idx < 0) return false;
    const [old] = this.items.splice(idx, 1);
    this.log.push([k, old!.v, "deleted"]);
    return true;
  }
  size(): number {
    this.sweep();
    return this.items.length;
  }
  keys(): string[] {
    this.sweep();
    return this.items.map((i) => i.k).reverse();
  }
}

test("1000 random op sequences match the reference model", () => {
  const rnd = mulberry32(20240607);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const names = ["a", "b", "c", "d", "e", "f"];
  for (let seq = 0; seq < 1000; seq++) {
    const max = int(1, 5);
    const ttl = int(5, 40);
    const clock = { t: int(0, 1000) };
    const log: Ev[] = [];
    const cache = new TtlLru<string, number>({ max, ttlMs: ttl, now: () => clock.t, onEvict: (k, v, r) => log.push([k, v, r]) });
    const model = new Model(max, ttl, clock);
    let counter = 0;
    for (let step = 0; step < 40; step++) {
      const k = names[int(0, names.length - 1)]!;
      const op = int(0, 6);
      const ctx = `seq ${seq} step ${step} op ${op} key ${k}`;
      switch (op) {
        case 0:
        case 1: {
          const v = ++counter;
          const t = rnd() < 0.4 ? int(1, 50) : undefined;
          cache.set(k, v, t);
          model.set(k, v, t);
          break;
        }
        case 2:
          expect(cache.get(k), ctx).toBe(model.get(k));
          break;
        case 3:
          expect(cache.has(k), ctx).toBe(model.has(k));
          break;
        case 4:
          expect(cache.delete(k), ctx).toBe(model.delete(k));
          break;
        case 5:
          clock.t += int(0, 30);
          break;
        case 6:
          expect(cache.size, ctx).toBe(model.size());
          expect(cache.keys(), ctx).toEqual(model.keys());
          break;
      }
      expect(log, ctx).toEqual(model.log);
      expect(cache.keys(), ctx).toEqual(model.keys());
      expect(cache.size, ctx).toBe(model.size());
    }
  }
});
