import type { MarketingTestEmailResult } from "@systemcraft/shared";

export type TestSendOutcome =
  | { ok: true }
  | {
      ok: false;
      key:
        | "emails.builder.testSendOnlyOwn"
        | "emails.builder.testSendRateLimited"
        | "emails.builder.testSendSimulated"
        | "emails.builder.testSendUnsupported"
        | "emails.builder.testSendProviderFailed";
      values: Record<string, string | number>;
    };

/** Maps the server's typed result to a translation key plus its values. */
export function describeTestSend(
  result: MarketingTestEmailResult,
): TestSendOutcome {
  switch (result.status) {
    case "sent":
      return { ok: true };
    case "recipient_not_allowed":
      return {
        ok: false,
        key: "emails.builder.testSendOnlyOwn",
        values: {},
      };
    case "rate_limited":
      return {
        ok: false,
        key: "emails.builder.testSendRateLimited",
        values: {
          minutes: Math.max(
            1,
            Math.ceil((result.retryAfterSeconds ?? 60) / 60),
          ),
        },
      };
    case "simulated":
      return { ok: false, key: "emails.builder.testSendSimulated", values: {} };
    case "unsupported":
      return {
        ok: false,
        key: "emails.builder.testSendUnsupported",
        values: {},
      };
    case "failed":
      return {
        ok: false,
        key: "emails.builder.testSendProviderFailed",
        values: { message: result.message ?? "" },
      };
  }
}

/**
 * The address a test is sent to. The server only accepts the signed-in
 * account's own email, so when that is known it always wins over what was typed.
 */
export function testSendRecipient(
  accountEmail: string | null | undefined,
  typed: string,
): { address: string; locked: boolean } {
  const account = accountEmail?.trim();
  return account
    ? { address: account, locked: true }
    : { address: typed.trim(), locked: false };
}
