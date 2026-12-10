/**
 * Small in-process LRU with a time-to-live, for rendered countdown images.
 * Each instance keeps its own copy; the CDN/browser cache (max-age=30) does
 * the heavy lifting across instances.
 */
export class TtlLruCache<V> {
  private readonly entries = new Map<string, { value: V; expires: number; size: number }>();
  private totalSize = 0;
  private readonly options: { maxEntries: number; maxSize: number; ttlMs: number };

  constructor(options: { maxEntries: number; maxSize: number; ttlMs: number }) {
    this.options = options;
  }

  get(key: string, now = Date.now()): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires <= now) {
      this.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, size: number, now = Date.now()): void {
    if (size > this.options.maxSize) return;
    this.delete(key);
    this.entries.set(key, { value, expires: now + this.options.ttlMs, size });
    this.totalSize += size;
    while (
      this.entries.size > this.options.maxEntries ||
      this.totalSize > this.options.maxSize
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  private delete(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.totalSize -= entry.size;
    this.entries.delete(key);
  }
}
