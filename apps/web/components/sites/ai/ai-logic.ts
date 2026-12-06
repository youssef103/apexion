import {
  SITE_AI_LIMITS,
  SITE_AI_TONES,
  type SiteAiTone,
} from "@systemcraft/shared";

/**
 * Pure helpers shared by every Sites AI surface: idempotency keys, mapping the
 * backend's typed failures to something a person can act on, and small input
 * rules. Nothing here touches React, so it is unit tested.
 */

export { SITE_AI_LIMITS, SITE_AI_TONES };
export type { SiteAiTone };

// ---------------------------------------------------------------------------
// Request ids

/** The backend's idempotency key format. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

export function isValidRequestId(value: string): boolean {
  return REQUEST_ID_PATTERN.test(value);
}

/** A new idempotency key: one per user action, reused only to retry a failure. */
export function createRequestId(): string {
  const raw =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random()
          .toString(36)
          .slice(2)}`;
  return `ai_${raw.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 80);
}

// ---------------------------------------------------------------------------
// Error mapping

export type AiErrorKind =
  | "disabled"
  | "quota"
  | "rateLimited"
  | "unavailable"
  | "invalidOutput"
  | "providerError"
  | "timeout"
  | "duplicate"
  | "generic";

export type AiErrorInfo = {
  kind: AiErrorKind;
  /** Offer a "Try again" action. Quota and a disabled feature are not retryable. */
  retryable: boolean;
  /** The failed request id must not be reused; retrying needs a new one. */
  freshId: boolean;
  used?: number;
  limit?: number;
  resetsAt?: string;
  retryAfterSeconds?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

/** Reads the `code` and `data` of an oRPC error without importing its classes. */
export function describeAiError(error: unknown): AiErrorInfo {
  const code =
    isRecord(error) && typeof error["code"] === "string" ? error["code"] : "";
  const data = isRecord(error) && isRecord(error["data"]) ? error["data"] : {};
  switch (code) {
    case "FEATURE_DISABLED":
      return { kind: "disabled", retryable: false, freshId: false };
    case "SITE_AI_QUOTA_EXHAUSTED":
      return {
        kind: "quota",
        retryable: false,
        freshId: false,
        used: finiteNumber(data["used"]),
        limit: finiteNumber(data["limit"]),
        resetsAt:
          typeof data["resetsAt"] === "string" ? data["resetsAt"] : undefined,
      };
    case "SITE_AI_RATE_LIMITED":
      return {
        kind: "rateLimited",
        retryable: true,
        freshId: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil(finiteNumber(data["retryAfterSeconds"]) ?? 30),
        ),
      };
    case "SITE_AI_FAILED": {
      switch (data["reason"]) {
        case "unavailable":
          return { kind: "unavailable", retryable: false, freshId: false };
        case "invalid_output":
          return { kind: "invalidOutput", retryable: true, freshId: true };
        case "timeout":
          return { kind: "timeout", retryable: true, freshId: false };
        case "duplicate_request":
          return { kind: "duplicate", retryable: true, freshId: true };
        default:
          return { kind: "providerError", retryable: true, freshId: false };
      }
    }
    default:
      return { kind: "generic", retryable: true, freshId: false };
  }
}

/** The translation key (under `sites.ai.errors`) for each error kind. */
export function aiErrorMessageKey(kind: AiErrorKind): string {
  return `ai.errors.${kind}`;
}

// ---------------------------------------------------------------------------
// Usage

export function usagePercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}

export function usageRemaining(used: number, limit: number): number {
  return Math.max(0, limit - used);
}

// ---------------------------------------------------------------------------
// Prompt rules

export const PROMPT_MIN = 3;
export const PROMPT_MAX = SITE_AI_LIMITS.prompt;

export type PromptState = "empty" | "short" | "ok" | "long";

/** Mirrors the backend's `trim().min(3).max(1000)` so the button never sends a doomed request. */
export function promptState(prompt: string): PromptState {
  const length = prompt.trim().length;
  if (length === 0) return "empty";
  if (length < PROMPT_MIN) return "short";
  if (length > PROMPT_MAX) return "long";
  return "ok";
}

export function isTone(value: unknown): value is SiteAiTone {
  return (
    typeof value === "string" &&
    (SITE_AI_TONES as readonly string[]).includes(value)
  );
}

/** Context fields are capped at 200 characters by the backend. */
export function clampContextField(
  value: string | undefined,
): string | undefined {
  const trimmed = (value ?? "").trim().slice(0, SITE_AI_LIMITS.contextField);
  return trimmed ? trimmed : undefined;
}

/** Keeps the SEO suggestion inside the backend's and the search result's limits. */
export function clampSeoSuggestion(suggestion: {
  title: string;
  description: string;
}): {
  title: string;
  description: string;
} {
  return {
    title: suggestion.title
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, SITE_AI_LIMITS.seoTitle),
    description: suggestion.description
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, SITE_AI_LIMITS.seoDescription),
  };
}
