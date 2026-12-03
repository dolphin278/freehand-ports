// Async token bucket used to throttle outbound API calls.
// Starts full. Time is in milliseconds; `now` and `sleep` are injectable for tests.

export interface TokenBucketOptions {
  /** Maximum tokens the bucket holds; also the largest single request. */
  readonly capacity: number;
  /** Tokens added per second. */
  readonly refillPerSec: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class TokenBucket {
  private readonly capacity: number;
  private readonly refillPerSec: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private tokens: number;
  private last: number;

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

  /** Resolves once `n` tokens have been taken from the bucket. */
  async acquire(n = 1, signal?: AbortSignal): Promise<void> {
    const run = async (): Promise<void> => {
      this.refill();
      if (this.tokens < n) {
        const waitMs = Math.ceil(((n - this.tokens) / this.refillPerSec) * 1000);
        await this.sleep(waitMs);
        this.refill();
      }
      this.tokens -= n;
    };
    if (!signal) return run();
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason);
      const onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      run().then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
    });
  }

  /** Takes `n` tokens if available right now. */
  tryAcquire(n = 1): boolean {
    this.refill();
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}
