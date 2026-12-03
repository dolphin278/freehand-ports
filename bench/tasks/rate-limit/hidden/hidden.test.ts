import { expect, test } from "bun:test";
import { TokenBucket } from "./token-bucket.ts";

// ---- virtual clock + manual sleep scheduler ---------------------------------------------------
// An injected sleep resolves only when advance() moves the clock to or past its deadline.
class VClock {
  t = 0;
  private timers: { at: number; wake: () => void }[] = [];
  now = (): number => this.t;
  sleep = (ms: number): Promise<void> =>
    new Promise((wake) => {
      this.timers.push({ at: this.t + ms, wake });
    });
  async flush(): Promise<void> {
    await new Promise<void>((r) => setImmediate(r));
  }
  async advance(ms: number): Promise<void> {
    const target = this.t + ms;
    await this.flush();
    for (;;) {
      let next: { at: number; wake: () => void } | undefined;
      for (const timer of this.timers) if (timer.at <= target && (!next || timer.at < next.at)) next = timer;
      if (!next) break;
      this.timers.splice(this.timers.indexOf(next), 1);
      this.t = Math.max(this.t, next.at);
      next.wake();
      await this.flush();
    }
    this.t = target;
    await this.flush();
  }
}

type Outcome = { state: "pending" } | { state: "granted"; at: number; seq: number } | { state: "rejected"; at: number; reason: unknown };

let grantSeq = 0;
const track = (c: VClock, p: Promise<void>): { o: Outcome } => {
  const box: { o: Outcome } = { o: { state: "pending" } };
  p.then(
    () => {
      box.o = { state: "granted", at: c.t, seq: grantSeq++ };
    },
    (reason: unknown) => {
      box.o = { state: "rejected", at: c.t, reason };
    },
  );
  return box;
};
const grantedAt = (b: { o: Outcome }): number => (b.o.state === "granted" ? b.o.at : Number.NaN);
const mk = (capacity: number, refillPerSec: number) => {
  const c = new VClock();
  return { c, b: new TokenBucket({ capacity, refillPerSec, now: c.now, sleep: c.sleep }) };
};
// A grant may land up to 1 ms late (whole-ms sleeps), never early.
const expectAt = (b: { o: Outcome }, ms: number) => {
  expect(b.o.state).toBe("granted");
  expect(grantedAt(b)).toBeGreaterThanOrEqual(ms);
  expect(grantedAt(b)).toBeLessThanOrEqual(ms + 1);
};

// ---- contract points --------------------------------------------------------------------------
test("burst of 50 on capacity 10 / 10 per s: 10 at once, then the rate, never above the budget", async () => {
  const { c, b } = mk(10, 10);
  const all = Array.from({ length: 50 }, () => track(c, b.acquire()));
  await c.flush();
  const count = () => all.filter((x) => x.o.state === "granted").length;
  expect(count()).toBe(10);
  await c.advance(99);
  expect(count()).toBe(10);
  await c.advance(1);
  expect(count()).toBeLessThanOrEqual(11);
  for (let ms = 100; ms <= 4000; ms += 100) {
    await c.advance(ms === 100 ? 0 : 100);
    expect(count()).toBeLessThanOrEqual(10 + (10 * ms) / 1000);
  }
  await c.advance(20);
  expect(count()).toBe(50);
  const seqs = all.map((x) => (x.o.state === "granted" ? x.o.seq : -1));
  expect(seqs).toEqual([...seqs].sort((a, z) => a - z));
});

test("FIFO: a large request is not overtaken by later small ones", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const big = track(c, b.acquire(8));
  const s1 = track(c, b.acquire(1));
  const s2 = track(c, b.acquire(1));
  await c.advance(700);
  expect([big.o.state, s1.o.state, s2.o.state]).toEqual(["pending", "pending", "pending"]);
  await c.advance(100);
  expectAt(big, 800);
  expect(s1.o.state).toBe("pending");
  await c.advance(100);
  expectAt(s1, 900);
  await c.advance(100);
  expectAt(s2, 1000);
});

test("FIFO: a small request at the front is not held back by a large one behind it", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const s = track(c, b.acquire(1));
  const big = track(c, b.acquire(9));
  await c.advance(100);
  expectAt(s, 100);
  expect(big.o.state).toBe("pending");
  await c.advance(900);
  expectAt(big, 1000);
});

test("abort of the head: rejects with the reason, takes nothing, does not delay the next waiter", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const ac = new AbortController();
  const a = track(c, b.acquire(8, ac.signal));
  const next = track(c, b.acquire(1));
  const after = track(c, b.acquire(1));
  await c.advance(50);
  const reason = new Error("cancelled by caller");
  ac.abort(reason);
  await c.flush();
  expect(a.o.state).toBe("rejected");
  expect((a.o as { reason: unknown }).reason).toBe(reason);
  await c.advance(50);
  expectAt(next, 100);
  await c.advance(100);
  expectAt(after, 200);
});

test("abort of a waiter in the middle of the queue", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const first = track(c, b.acquire(2));
  const ac = new AbortController();
  const mid = track(c, b.acquire(5, ac.signal));
  const last = track(c, b.acquire(1));
  await c.advance(100);
  ac.abort("stop");
  await c.flush();
  expect(mid.o.state).toBe("rejected");
  expect((mid.o as { reason: unknown }).reason).toBe("stop");
  await c.advance(100);
  expectAt(first, 200);
  await c.advance(100);
  expectAt(last, 300);
});

test("an already-aborted signal rejects at once and consumes nothing", async () => {
  const { c, b } = mk(5, 1);
  const ac = new AbortController();
  ac.abort();
  const r = track(c, b.acquire(5, ac.signal));
  await c.flush();
  expect(r.o.state).toBe("rejected");
  expect((r.o as { reason: unknown }).reason).toBe(ac.signal.reason);
  expect(b.tryAcquire(5)).toBe(true);
});

test("aborting after the call resolved changes nothing", async () => {
  const { c, b } = mk(5, 1);
  const ac = new AbortController();
  const r = track(c, b.acquire(5, ac.signal));
  await c.flush();
  expect(r.o.state).toBe("granted");
  ac.abort();
  await c.flush();
  expect(r.o.state).toBe("granted");
  expect(b.tryAcquire()).toBe(false);
  await c.advance(1000);
  expect(b.tryAcquire()).toBe(true);
});

test("aborted calls do not eat tokens: a burst of cancelled requests leaves the bucket as it was", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const ac = new AbortController();
  const dead = Array.from({ length: 20 }, () => track(c, b.acquire(1, ac.signal)));
  await c.advance(30);
  ac.abort();
  await c.flush();
  expect(dead.every((d) => d.o.state === "rejected")).toBe(true);
  await c.advance(970);
  expect(b.tryAcquire(10)).toBe(true);
});

test("n > capacity rejects immediately with RangeError and leaves the queue alone", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const waiter = track(c, b.acquire(5));
  let p: Promise<void> | undefined;
  expect(() => {
    p = b.acquire(11);
  }).not.toThrow();
  const bad = track(c, p as Promise<void>);
  await c.flush();
  expect(bad.o.state).toBe("rejected");
  expect((bad.o as { reason: unknown }).reason).toBeInstanceOf(RangeError);
  await c.advance(500);
  expectAt(waiter, 500);
  const empty = new TokenBucket({ capacity: 3, refillPerSec: 1 });
  await expect(empty.acquire(4)).rejects.toBeInstanceOf(RangeError);
});

test("tryAcquire never jumps the queue", async () => {
  const { c, b } = mk(10, 10);
  expect(b.tryAcquire(4)).toBe(true);
  expect(b.tryAcquire(6)).toBe(true);
  expect(b.tryAcquire()).toBe(false);
  const w = track(c, b.acquire(10));
  await c.advance(500);
  expect(b.tryAcquire()).toBe(false); // 5 tokens exist, but w is waiting
  await c.advance(500);
  expectAt(w, 1000);
  expect(b.tryAcquire()).toBe(false);
  await c.advance(100);
  expect(b.tryAcquire()).toBe(true);
});

test("tryAcquire succeeds again once the only waiter aborted", async () => {
  const { c, b } = mk(10, 10);
  await b.acquire(10);
  const ac = new AbortController();
  const w = track(c, b.acquire(10, ac.signal));
  await c.advance(500);
  ac.abort();
  await c.flush();
  expect(w.o.state).toBe("rejected");
  expect(b.tryAcquire(5)).toBe(true);
});

test("idle time never banks more than capacity", async () => {
  const { c, b } = mk(5, 10);
  await c.advance(1_000_000);
  const all = Array.from({ length: 20 }, () => track(c, b.acquire()));
  await c.flush();
  expect(all.filter((x) => x.o.state === "granted").length).toBe(5);
  await c.advance(100);
  expect(all.filter((x) => x.o.state === "granted").length).toBeLessThanOrEqual(6);
});

// ---- randomized schedules ---------------------------------------------------------------------
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

test("200 random schedules: rate invariant, FIFO order, abort and tryAcquire rules", async () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = mulberry32(seed);
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    const capacity = int(1, 10);
    const rate = [1, 2, 4, 5, 10, 20, 50][int(0, 6)] as number;
    const { c, b } = mk(capacity, rate);
    const grants: { at: number; n: number }[] = [];
    const calls: { id: number; n: number; box: { o: Outcome }; ac?: AbortController; reason?: unknown }[] = [];
    const where = `seed ${seed} (cap ${capacity}, rate ${rate})`;
    const check = () => {
      let sum = 0;
      for (const g of [...grants].sort((x, y) => x.at - y.at)) {
        sum += g.n;
        if (sum > capacity + (rate * g.at) / 1000 + 1e-6) throw new Error(`${where}: ${sum} tokens granted by ${g.at} ms`);
      }
    };
    const pendingCalls = () => calls.filter((x) => x.box.o.state === "pending");
    const steps = int(30, 60);
    for (let s = 0; s < steps; s++) {
      const r = rnd();
      if (r < 0.4) {
        const n = int(1, capacity);
        const useSignal = rnd() < 0.4;
        const ac = useSignal ? new AbortController() : undefined;
        const call = { id: calls.length, n, box: track(c, b.acquire(n, ac?.signal)), ac } as (typeof calls)[number];
        calls.push(call);
      } else if (r < 0.55) {
        const live = pendingCalls().filter((x) => x.ac);
        const victim = live[int(0, Math.max(0, live.length - 1))];
        if (victim?.ac) {
          victim.reason = { why: `r${seed}-${victim.id}` };
          victim.ac.abort(victim.reason);
        }
      } else if (r < 0.7) {
        const n = int(1, capacity);
        const waiting = pendingCalls().length;
        await c.flush();
        const waitingNow = pendingCalls().length;
        const ok = b.tryAcquire(n);
        if (ok) {
          if (waiting > 0 || waitingNow > 0) throw new Error(`${where}: tryAcquire jumped a queue of ${waitingNow}`);
          grants.push({ at: c.t, n });
        }
      } else {
        await c.advance(int(0, 300));
      }
      await c.flush();
      for (const call of calls) {
        if (call.box.o.state === "granted" && !grants.some((g) => (g as { id?: number }).id === call.id)) {
          (grants as { at: number; n: number; id?: number }[]).push({ at: call.box.o.at, n: call.n, id: call.id });
        }
      }
      check();
    }
    // drain: everything not aborted must eventually be granted
    for (let i = 0; i < 400 && pendingCalls().length > 0; i++) {
      for (const call of pendingCalls()) if (call.ac && rnd() < 0.1) {
        call.reason = { why: `late${call.id}` };
        call.ac.abort(call.reason);
      }
      await c.advance(500);
      for (const call of calls) {
        if (call.box.o.state === "granted" && !grants.some((g) => (g as { id?: number }).id === call.id)) {
          (grants as { at: number; n: number; id?: number }[]).push({ at: call.box.o.at, n: call.n, id: call.id });
        }
      }
    }
    expect(pendingCalls().length, where).toBe(0);
    check();
    // rejected only through abort, with exactly that signal's reason
    for (const call of calls) {
      if (call.box.o.state === "rejected") {
        expect(call.ac, where).toBeDefined();
        expect(call.box.o.reason, where).toBe(call.reason);
      }
    }
    // FIFO: grant order == call order among granted calls
    const order = calls.filter((x) => x.box.o.state === "granted").map((x) => (x.box.o as { seq: number }).seq);
    expect(order, where).toEqual([...order].sort((x, y) => x - y));
    // aborted calls took nothing: after the drain plus a full refill, the bucket is exactly full
    await c.advance(Math.ceil((capacity / rate) * 1000) + 5);
    expect(b.tryAcquire(capacity), where).toBe(true);
    expect(b.tryAcquire(), where).toBe(false);
  }
});

// ---- real clock, tolerant ---------------------------------------------------------------------
test("real time: 30 concurrent acquires on capacity 5 / 20 per s take about 1.25 s and respect the budget", async () => {
  const t0 = performance.now();
  const b = new TokenBucket({ capacity: 5, refillPerSec: 20 });
  const times: number[] = [];
  await Promise.all(Array.from({ length: 30 }, () => b.acquire().then(() => times.push(performance.now() - t0))));
  const total = performance.now() - t0;
  expect(total).toBeGreaterThan(850);
  expect(total).toBeLessThan(1650);
  times.sort((x, y) => x - y);
  times.forEach((t, i) => {
    expect(i + 1).toBeLessThanOrEqual(5 + (20 * t) / 1000 + 1);
  });
});
