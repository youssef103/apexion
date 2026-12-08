/** The app's own origin, where the booking widget iframe is served from. */
function appOrigin(): string | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").origin;
  } catch {
    return null;
  }
}

/** Strict CSP for published snapshots; the nonce is per response. */
export function snapshotCsp(
  nonce: string,
  origin: string | null = appOrigin(),
): string {
  return [
    "default-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
    "img-src 'self' data: https:",
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
    "connect-src 'self'",
    ...(origin ? [`frame-src ${origin}`] : []),
  ].join("; ");
}
