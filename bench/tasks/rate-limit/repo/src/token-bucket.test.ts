import { expect, test } from "bun:test";
import { TokenBucket } from "./token-bucket.ts";

// A clock whose sleep advances time immediately: enough for one caller at a time.
const fakeClock = () => {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
    at: () => t,
  };
};

test("starts full and serves a burst up to capacity without waiting", async () => {
  const c = fakeClock();
  const b = new TokenBucket({ capacity: 3, refillPerSec: 1, now: c.now, sleep: c.sleep });
  await b.acquire();
  await b.acquire(2);
  expect(c.at()).toBe(0);
});

test("an empty bucket makes a lone caller wait for the refill", async () => {
  const c = fakeClock();
  const b = new TokenBucket({ capacity: 2, refillPerSec: 10, now: c.now, sleep: c.sleep });
  await b.acquire(2);
  await b.acquire();
  expect(c.at()).toBe(100);
});

test("tryAcquire takes tokens only when present", () => {
  let t = 0;
  const b = new TokenBucket({ capacity: 2, refillPerSec: 1, now: () => t });
  expect(b.tryAcquire(2)).toBe(true);
  expect(b.tryAcquire()).toBe(false);
  t = 1000;
  expect(b.tryAcquire()).toBe(true);
});

test("tokens never exceed capacity after a long idle period", () => {
  let t = 0;
  const b = new TokenBucket({ capacity: 2, refillPerSec: 5, now: () => t });
  t = 60_000;
  expect(b.tryAcquire(2)).toBe(true);
  expect(b.tryAcquire()).toBe(false);
});
