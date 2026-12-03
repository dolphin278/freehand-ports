Fix a bug in the outbound API throttle `src/token-bucket.ts`.

What happened: our client uses a `TokenBucket` (capacity 10, refill 10 tokens/s) to stay under a provider's rate limit. After a deploy that fans out requests, the provider answered with a wave of 429s and temporarily banned the key. Reproduction: 50 concurrent `acquire()` calls on a fresh bucket. Expected: 10 go through immediately, then about 10 more per second, so the last one completes after roughly 4 s. Observed: 10 go through immediately and the other 40 all complete together about 100 ms later, 50 grants in the first 100 ms against a budget of 11.

Two more complaints from the same incident:
- Fairness: a large request (`acquire(8)`) queued behind an empty bucket was repeatedly overtaken by later 1-token requests and waited far longer than requests that arrived after it.
- Cancellation: calls cancelled through their `AbortSignal` still ate tokens, so a burst of cancelled requests starved the live ones.

Required behaviour:
- Rate bound: over any window [0, t] measured from the moment the bucket is created, the total tokens granted never exceed `capacity + refillPerSec * t / 1000` (t in milliseconds). The bucket starts full and never holds more than `capacity`.
- FIFO: `acquire` calls resolve in the order they were made, whatever their sizes. A request never waits for tokens it is not at the front for, and a request at the front is not delayed by one behind it.
- Abort: if the signal aborts (or is already aborted) while a call is waiting, that call rejects with the signal's `reason`, takes no tokens, and does not delay later calls: they are served as soon as the tokens they need are available, as if the aborted call had never been made. Aborting after a call has resolved has no effect.
- `acquire(n)` with `n > capacity` can never be satisfied: it rejects immediately (the promise rejects, it does not throw synchronously) with a `RangeError`, without disturbing other waiters.
- `tryAcquire(n = 1)` takes tokens and returns `true` only if they are available right now and no `acquire` is waiting; it returns `false` while anyone is queued, even if enough tokens are present. It never rejects the queue's order.
- Time comes only from the injected `now` (ms) and waiting only from the injected `sleep(ms)`; defaults are `Date.now` and a `setTimeout`-based sleep. `sleep` may resolve only once the clock has really advanced, and it cannot be cancelled.

Interface (keep it): `new TokenBucket({ capacity, refillPerSec, now?, sleep? })`, `acquire(n = 1, signal?: AbortSignal): Promise<void>`, `tryAcquire(n = 1): boolean`. No new dependencies.

Add tests to `src/token-bucket.test.ts` covering the change. Done when `bun test` passes. Do not commit.
