/** Public Sites endpoint limits, keyed by endpoint. */
export const SITE_PUBLIC_LIMITS = {
  submit: { limit: 10, windowMs: 60_000 },
  pageView: { limit: 60, windowMs: 60_000 },
} as const;

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

type Window = { start: number; count: number };

/**
 * Dependency-free fixed-window limiter. Each key owns a window that starts at
 * its first request; the window resets once `windowMs` elapses. The clock and
 * bounds are injectable so the behavior can be tested deterministically.
 */
export function createFixedWindowLimiter(options?: {
  now?: () => number;
  limit?: number;
  windowMs?: number;
}): { check(key: string): RateLimitResult; reset(): void } {
  const now = options?.now ?? Date.now;
  const limit = options?.limit ?? SITE_PUBLIC_LIMITS.submit.limit;
  const windowMs = options?.windowMs ?? SITE_PUBLIC_LIMITS.submit.windowMs;

  const windows = new Map<string, Window>();

  const expired = (window: Window, current: number): boolean =>
    current - window.start >= windowMs;

  // Opportunistic sweep: drop every window whose time is up so stale keys
  // cannot accumulate in the map indefinitely.
  const evictExpired = (current: number): void => {
    for (const [key, window] of windows) {
      if (expired(window, current)) windows.delete(key);
    }
  };

  return {
    check(key: string): RateLimitResult {
      const current = now();
      evictExpired(current);

      const window = windows.get(key);
      if (!window || expired(window, current)) {
        windows.set(key, { start: current, count: 1 });
        return { allowed: true, remaining: limit - 1, retryAfterMs: 0 };
      }

      if (window.count < limit) {
        window.count += 1;
        return {
          allowed: true,
          remaining: limit - window.count,
          retryAfterMs: 0,
        };
      }

      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: window.start + windowMs - current,
      };
    },
    reset(): void {
      windows.clear();
    },
  };
}
