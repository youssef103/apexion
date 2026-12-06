import { useLayoutEffect, useRef, useState } from "react";

type AnyFn = (...args: never[]) => unknown;

/**
 * Wraps a record of functions in a record with the same keys whose identities
 * never change. Each wrapper calls the function from the latest render, so
 * handlers see current state while memoized children never re-render because
 * of them. The set of keys must not change between renders.
 */
export function useStableCallbacks<T extends Record<string, AnyFn>>(fns: T): T {
  const latest = useRef(fns);
  useLayoutEffect(() => {
    latest.current = fns;
  });
  const [stable] = useState(() => {
    const out: Record<string, (...args: unknown[]) => unknown> = {};
    for (const key of Object.keys(fns)) {
      out[key] = (...args: unknown[]) =>
        (latest.current[key] as (...inner: unknown[]) => unknown)(...args);
    }
    return out as unknown as T;
  });
  return stable;
}
