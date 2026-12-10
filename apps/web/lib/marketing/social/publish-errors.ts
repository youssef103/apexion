/**
 * - auth: the token is bad; reconnect, don't retry.
 * - retry: the provider rejected the request before doing anything; safe to repeat.
 * - uncertain: the request may have reached the provider (timeout, reset, 504),
 *   so repeating could post twice. Treated as final, with a "check the network" note.
 * - fatal: the request is invalid and won't fix itself.
 */
export type PublishFailureKind = "auth" | "retry" | "uncertain" | "fatal";

export const RECONNECT_MESSAGE =
  "This account needs to be reconnected before it can publish.";
export const UNCERTAIN_SUFFIX =
  " The post may already be live: check the network before retrying.";

// Meta (Facebook/Instagram/Threads) error codes.
const META_AUTH_CODES = new Set([102, 190, 458, 459, 460, 463, 467]);
const META_RETRY_CODES = new Set([1, 2, 4, 17, 32, 341, 613]);
// TikTok / generic OAuth error strings.
const AUTH_WORDS =
  /access_token_invalid|token_expired|invalid_token|scope_not_authorized|invalid_grant|unauthorized_client|expired_token|token has expired|session has expired/i;
const RETRY_WORDS = /rate_limit_exceeded|rate limit|internal_error|temporarily unavailable|try again later|service_unavailable/i;
/** Failures where the connection was never made, so nothing can have been posted. */
const NEVER_SENT = /ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH/i;
const MAYBE_SENT = /timeout|timed out|aborted|ETIMEDOUT|ECONNRESET|EPIPE|socket hang up|UND_ERR|fetch failed|network/i;

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as { cause?: unknown }).cause;
  const causeText =
    cause instanceof Error
      ? `${(cause as { code?: string }).code ?? ""} ${cause.message}`
      : typeof cause === "string"
        ? cause
        : "";
  return `${error.message} ${causeText}`.trim();
}

/** Connector errors carry the provider status as "(NNN)" followed by the response body. */
export function classifyPublishError(error: unknown): PublishFailureKind {
  const message = messageOf(error);
  const codes = [...message.matchAll(/"(?:code|error_subcode)"\s*:\s*(\d+)/g)].map((m) => Number(m[1]));
  if (codes.some((c) => META_AUTH_CODES.has(c))) return "auth";
  if (codes.some((c) => META_RETRY_CODES.has(c))) return "retry";
  if (AUTH_WORDS.test(message)) return "auth";

  const status = /\((\d{3})\)/.exec(message)?.[1];
  if (status) {
    const code = Number(status);
    if (code === 401 || code === 403) return "auth";
    if (code === 504) return "uncertain";
    if (code === 408 || code === 425 || code === 429 || code >= 500) return "retry";
    if (RETRY_WORDS.test(message)) return "retry";
    return "fatal";
  }
  if (NEVER_SENT.test(message)) return "retry";
  if (MAYBE_SENT.test(message)) return "uncertain";
  if (RETRY_WORDS.test(message)) return "retry";
  return "fatal";
}
