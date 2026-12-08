const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** A bare lowercase hostname, or `null` for anything that can't go into a CSP source. */
export function frameHostOrNull(value: string): string | null {
  const host = value
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  return HOSTNAME.test(host) ? host : null;
}

/** The hostname of an absolute origin such as `NEXT_PUBLIC_APP_URL`. */
export function originHostOrNull(origin: string | undefined): string | null {
  if (!origin) return null;
  try {
    return frameHostOrNull(new URL(origin).hostname);
  } catch {
    return null;
  }
}

/**
 * Hosts allowed to frame a calendar widget: its allowed domains, the
 * workspace's verified Sites domains, and the app itself (published Sites
 * pages under `/s/` and the dashboard preview). An unknown widget gets `null`,
 * which the CSP turns into `frame-ancestors 'none'`.
 */
export function calendarFrameAncestorHosts(input: {
  allowedDomains: readonly string[] | null;
  siteHosts: readonly string[];
  appHost: string | null;
  developmentHosts: readonly string[];
}): string[] | null {
  if (input.allowedDomains === null) return null;
  const hosts = [
    ...input.allowedDomains,
    ...input.siteHosts,
    ...(input.appHost ? [input.appHost] : []),
    ...input.developmentHosts,
  ]
    .map(frameHostOrNull)
    .filter((host): host is string => host !== null);
  return [...new Set(hosts)];
}
