import { isAuthError } from "@/platform/auth/provider-errors";
import type { useTranslations } from "next-intl";

type Translator = ReturnType<typeof useTranslations>;

export type AuthErrorKind =
  | "invalid-credentials"
  | "email-not-verified"
  | "invalid-code"
  | "expired-code"
  | "too-many-attempts"
  | "rate-limited"
  | "network"
  | "unknown";

// The Neon SDK renames Better Auth codes it knows (INVALID_EMAIL_OR_PASSWORD
// becomes invalid_credentials). Codes it doesn't know, including all three
// code errors, lose their code and keep only Better Auth's message.
const MESSAGE_KINDS: Record<string, AuthErrorKind> = {
  "Invalid OTP": "invalid-code",
  "OTP expired": "expired-code",
  "Too many attempts": "too-many-attempts",
};

export function classifyAuthError(error: unknown): AuthErrorKind {
  if (error instanceof TypeError) {
    return "network";
  }
  if (!isAuthError(error)) {
    return "unknown";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "invalid-credentials";
    case "email_not_confirmed":
      return "email-not-verified";
    case "over_request_rate_limit":
      return "rate-limited";
  }
  return MESSAGE_KINDS[error.message] ?? "unknown";
}

export function authErrorMessage(error: unknown, t: Translator): string {
  const kind = classifyAuthError(error);
  switch (kind) {
    case "invalid-credentials":
      return t("errors.invalidCredentials");
    case "email-not-verified":
      return t("errors.emailNotVerified");
    case "invalid-code":
      return t("errors.invalidCode");
    case "expired-code":
      return t("errors.expiredCode");
    case "too-many-attempts":
      return t("errors.tooManyAttempts");
    case "rate-limited":
      return t("errors.rateLimited");
    case "network":
      return t("errors.network");
    case "unknown":
      return t("errors.unknown");
    default: {
      const unhandled: never = kind;
      throw new Error(`Unhandled auth error kind: ${String(unhandled)}`);
    }
  }
}

/**
 * Runs an auth client call and returns its error, or null on success. The Neon
 * SDK's fetch wrapper throws for failed responses, so both paths are handled.
 */
export async function authRequest(
  request: () => Promise<{ error: unknown }>,
): Promise<unknown> {
  try {
    const { error } = await request();
    return error ?? null;
  } catch (error) {
    return error ?? new Error("Unknown auth error");
  }
}
