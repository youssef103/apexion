import { VISITOR_TOKEN_STORAGE_PREFIX } from "@systemcraft/shared";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient } from "@tanstack/react-query";
import type { AppClient } from "@/lib/orpc/client";

// Storage can throw (blocked third-party storage, private mode), so the token
// also lives in memory for the rest of the visit.
const memoryTokens = new Map<string, string>();
let currentToken: string | null = null;

/** A person can use two widgets on two sites; each gets its own visitor token. */
function storageKey(widgetId: string): string {
  return `${VISITOR_TOKEN_STORAGE_PREFIX}${widgetId}`;
}

export function readVisitorToken(widgetId: string): string | null {
  try {
    const stored = window.localStorage.getItem(storageKey(widgetId));
    if (stored) return stored;
  } catch {}
  return memoryTokens.get(widgetId) ?? null;
}

export function saveVisitorToken(widgetId: string, token: string) {
  currentToken = token;
  memoryTokens.set(widgetId, token);
  try {
    window.localStorage.setItem(storageKey(widgetId), token);
  } catch {}
}

export function clearVisitorToken(widgetId: string) {
  currentToken = null;
  memoryTokens.delete(widgetId);
  try {
    window.localStorage.removeItem(storageKey(widgetId));
  } catch {}
}

const link = new RPCLink({
  url: "/rpc",
  origin: () => window.location.origin,
  headers: (): Record<string, string> =>
    currentToken ? { authorization: `Bearer ${currentToken}` } : {},
});

/** Calls `widget.*` as the visitor saved with `saveVisitorToken`. */
export const visitorClient: AppClient = createORPCClient(link);

export const visitorOrpc = createTanstackQueryUtils(visitorClient);

export function createVisitorQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5_000 } },
  });
}
