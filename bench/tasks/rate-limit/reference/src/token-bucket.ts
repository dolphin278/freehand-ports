// Async token bucket used to throttle outbound API calls.
// Starts full. Time is in milliseconds; `now` and `sleep` are injectable for tests.
//
// Waiters sit in a FIFO queue and only the head is ever served, so tokens are taken
// at the moment they are granted (never before a wait) and order is call order.

export interface TokenBucketOptions {
  /** Maximum tokens the bucket holds; also the largest single request. */
  readonly capacity: number;
  /** Tokens added per second. */
  readonly refillPerSec: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

interface Waiter {
  readonly n: number;
  readonly resolve: () => void;
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class TokenBucket {
  private readonly capacity: number;
  private readonly refillPerSec: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private tokens: number;
  private last: number;
  private readonly queue: Waiter[] = [];
  /** Identifies the wake-up currently armed for the queue head; older wake-ups are ignored. */
  private epoch = 0;

  constructor(opts: TokenBucketOptions) {
    this.capacity = opts.capacity;
    this.refillPerSec = opts.refillPerSec;
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? realSleep;
    this.tokens = opts.capacity;
    this.last = this.now();
  }

  private refill(): void {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) * this.refillPerSec) / 1000);
    this.last = t;
  }

  /** Grants waiters from the head while tokens suffice, then arms one wake-up for the new head. */
  private serve(): void {
    this.refill();
    for (let head = this.queue[0]; head !== undefined && this.tokens >= head.n; head = this.queue[0]) {
      this.queue.shift();
      this.tokens -= head.n;
      head.resolve();
    }
    const head = this.queue[0];
    if (head === undefined) return;
    const epoch = ++this.epoch;
    const waitMs = Math.ceil(((head.n - this.tokens) / this.refillPerSec) * 1000);
    void this.sleep(waitMs).then(() => {
      if (epoch === this.epoch) this.serve();
    });
  }

  /** Resolves once `n` tokens have been taken from the bucket. */
  acquire(n = 1, signal?: AbortSignal): Promise<void> {
    if (!(n > 0) || n > this.capacity) {
      return Promise.reject(new RangeError(`cannot acquire ${n} tokens from a bucket of capacity ${this.capacity}`));
    }
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        n,
        resolve: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
      };
      const onAbort = () => {
        const i = this.queue.indexOf(waiter);
        if (i < 0) return;
        this.queue.splice(i, 1);
        reject(signal?.reason);
        if (i === 0) this.serve(); // the head the armed wake-up was sized for is gone
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.queue.push(waiter);
      if (this.queue.length === 1) this.serve();
    });
  }

  /** Takes `n` tokens if available right now and nobody is waiting ahead. */
  tryAcquire(n = 1): boolean {
    if (this.queue.length > 0 || !(n > 0) || n > this.capacity) return false;
    this.refill();
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}
