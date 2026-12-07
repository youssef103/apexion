type ScriptPolicy = {
  nonce?: string;
  development?: boolean;
};

/**
 * A nonce lets Next.js stamp its own scripts and drops `'unsafe-inline'`.
 * Styles stay `'unsafe-inline'`: style attributes from the design system and
 * the workflow canvas are not nonceable.
 */
function scriptSrc(input: ScriptPolicy): string {
  if (!input.nonce) {
    return input.development
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : "script-src 'self' 'unsafe-inline'";
  }
  return input.development
    ? `script-src 'self' 'nonce-${input.nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${input.nonce}' 'strict-dynamic'`;
}

function documentSources(
  input: ScriptPolicy & { frameSrc?: string },
): string[] {
  return [
    "default-src 'self'",
    scriptSrc(input),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https: wss:",
    "worker-src 'self' blob:",
    `frame-src ${input.frameSrc ?? "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
}

export function appContentSecurityPolicy(input: {
  nonce: string;
  development?: boolean;
}): string {
  return [
    ...documentSources({ ...input, frameSrc: "'self'" }),
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Widget pages need their own frame-ancestors list. Pass a nonce so the
 * script policy matches the app and Next.js can stamp framework scripts.
 */
export function widgetContentSecurityPolicy(input: {
  allowedDomains: readonly string[] | null;
  extraHosts?: readonly string[];
  development?: boolean;
  nonce?: string;
}): string {
  return [
    ...documentSources(input),
    frameAncestorsDirective(input.allowedDomains, input.extraHosts ?? []),
  ].join("; ");
}

/** Hosts that may embed the widget. An unknown widget is not embeddable. */
export function frameAncestorsDirective(
  allowedDomains: readonly string[] | null,
  extraHosts: readonly string[] = [],
): string {
  const hosts = allowedDomains
    ? [...new Set([...allowedDomains, ...extraHosts])]
    : [];
  if (hosts.length === 0) return "frame-ancestors 'none'";
  const sources = hosts.flatMap((domain) => [
    `http://${domain}`,
    `https://${domain}`,
    `http://${domain}:*`,
    `https://${domain}:*`,
  ]);
  return `frame-ancestors ${sources.join(" ")}`;
}
