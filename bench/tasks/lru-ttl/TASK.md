# Bug: the TTL cache misreports stale entries

`src/ttl-lru.ts` exports `TtlLru`, an LRU cache whose entries also expire. Users report two problems:

1. `size` counts entries that have already expired, so a cache that looks full is mostly dead entries.
2. `get()` on an entry whose TTL has passed returns its value one last time instead of `undefined`.

Those are not the only deviations from the contract below. Make the implementation follow the contract exactly, and add tests that cover what you fix. Existing tests must keep passing. Do not change the exported names or signatures. Do not commit.

## Contract

```ts
type EvictReason = "capacity" | "expired" | "deleted" | "replaced";
new TtlLru<K, V>({
  max: number;                 // maximum live entries
  ttlMs: number;               // default time to live
  now?: () => number;          // clock in ms, default Date.now
  onEvict?: (key: K, value: V, reason: EvictReason) => void;
})
get(key): V | undefined
set(key, value, ttlMs?): void  // ttlMs overrides the default for this entry
has(key): boolean
delete(key): boolean
get size(): number
keys(): K[]                    // live keys, most recently used first
```

**Expiry.** An entry set at time `t` with TTL `d` expires at `t + d`: it is live while `now < t + d` and expired once `now >= t + d`. Setting an existing key restarts its TTL from the current time, using the TTL given to that `set` (or the default).

**Sweep.** Every public operation (`get`, `set`, `has`, `delete`, `size`, `keys`) first removes all expired entries, least recently used first, calling `onEvict(key, value, "expired")` for each. The entries are already gone from the cache when the callbacks run. After the sweep the operation sees only live entries, so an expired entry is never returned, counted or listed.

**Recency.** The order of live entries is the order of last use. A `get` that finds a live entry and a `set` (new key or existing key) make that key the most recent. `has`, `size`, `keys` and `delete` never change the order.

**set.** After the sweep:
- if the key is live, its old value is reported as `onEvict(key, oldValue, "replaced")`, then the entry takes the new value and a fresh TTL;
- otherwise, if the cache already holds `max` live entries, the least recently used one is removed and reported as `onEvict(key, value, "capacity")`; then the new entry is added.

**delete.** After the sweep, returns `true` and reports `onEvict(key, value, "deleted")` if the key was live; returns `false` and reports nothing otherwise.

**onEvict** is called exactly once per entry that leaves the cache, with the value the entry held. It is never called for a `get` or `has` that finds a live entry. When no `onEvict` is given, nothing is reported.
