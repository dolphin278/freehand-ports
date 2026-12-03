/** Why an entry left the cache. */
export type EvictReason = "capacity" | "expired" | "deleted" | "replaced";

export interface TtlLruOptions<K, V> {
  /** Maximum number of live entries. */
  max: number;
  /** Default time to live of an entry, in milliseconds. */
  ttlMs: number;
  /** Clock in milliseconds; defaults to `Date.now`. */
  now?: () => number;
  /** Called once for every entry that leaves the cache. */
  onEvict?: (key: K, value: V, reason: EvictReason) => void;
}

interface Entry<V> {
  value: V;
  expiresAt: number;
}

/**
 * LRU cache whose entries also expire. The backing Map's insertion order is the
 * recency order: first key = least recently used.
 */
export class TtlLru<K, V> {
  private readonly map = new Map<K, Entry<V>>();
  private readonly max: number;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly onEvict: ((key: K, value: V, reason: EvictReason) => void) | undefined;

  constructor(options: TtlLruOptions<K, V>) {
    this.max = options.max;
    this.ttlMs = options.ttlMs;
    this.now = options.now ?? Date.now;
    this.onEvict = options.onEvict;
  }

  get size(): number {
    return this.map.size;
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    this.sweep();
    if (entry === undefined) return undefined;
    if (this.map.has(key)) this.touch(key, entry);
    return entry.value;
  }

  set(key: K, value: V, ttlMs: number = this.ttlMs): void {
    const old = this.map.get(key);
    if (old !== undefined) {
      const previous = old.value;
      old.value = value;
      old.expiresAt = this.now() + ttlMs;
      this.onEvict?.(key, previous, "replaced");
    } else {
      if (this.map.size >= this.max) {
        const [oldestKey, oldest] = this.map.entries().next().value!;
        this.map.delete(oldestKey);
        this.onEvict?.(oldestKey, oldest.value, "capacity");
      }
      this.map.set(key, { value, expiresAt: this.now() + ttlMs });
    }
    this.sweep();
  }

  has(key: K): boolean {
    this.sweep();
    return this.map.has(key);
  }

  delete(key: K): boolean {
    this.sweep();
    const entry = this.map.get(key);
    if (entry === undefined) return false;
    this.map.delete(key);
    this.onEvict?.(key, entry.value, "deleted");
    return true;
  }

  /** Live keys, most recently used first. */
  keys(): K[] {
    this.sweep();
    return [...this.map.keys()].reverse();
  }

  private touch(key: K, entry: Entry<V>): void {
    this.map.delete(key);
    this.map.set(key, entry);
  }

  /** Remove every expired entry, least recently used first. */
  private sweep(): void {
    const now = this.now();
    const gone: [K, V][] = [];
    for (const [key, entry] of this.map) {
      if (now >= entry.expiresAt) gone.push([key, entry.value]);
    }
    for (const [key] of gone) this.map.delete(key);
    for (const [key, value] of gone) this.onEvict?.(key, value, "expired");
  }
}
