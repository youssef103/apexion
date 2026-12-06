import {
  GENERIC_MERGE_CONTACT,
  resolveMergeTokens,
  resolveMergeTokensInHtml,
  type MarketingEmailProvider,
  type MarketingTestEmailResult,
  type MergeContext,
} from "@systemcraft/shared";
import type { EmailProviderConnector } from "./connectors/types";

const HOUR_MS = 60 * 60 * 1000;

/**
 * A test send leaves the platform's sending reputation, so it is capped per
 * workspace and per recipient address (the latter across workspaces).
 */
export const TEST_SEND_LIMITS = {
  workspace: { limit: 10, windowMs: HOUR_MS },
  recipient: { limit: 5, windowMs: HOUR_MS },
} as const;

export const TEST_SUBJECT_PREFIX = "[Test] ";

type LimitCheck = (input: {
  key: string;
  limit: number;
  windowMs: number;
}) => Promise<{ allowed: boolean; retryAfterMs: number }>;

export type TestSendDeps = {
  workspaceId: string;
  /** The signed-in user's verified address. The only allowed recipient. */
  accountEmail: string;
  checkLimit: LimitCheck;
  hashKey: (value: string) => string;
  getConnector: (
    provider: MarketingEmailProvider,
  ) => Promise<EmailProviderConnector>;
  /**
   * Data for merge fields. Receives the optional sample contact id; absent, a
   * generic sample contact is used. Only ever consulted after the recipient
   * and rate-limit checks have passed.
   */
  loadMergeContext?: (sampleContactId?: string) => Promise<MergeContext>;
};

export type TestSendInput = {
  provider: MarketingEmailProvider;
  to: string;
  subject: string;
  html: string;
  text: string | null;
  sampleContactId?: string;
};

export function normalizeAddress(value: string): string {
  return value.trim().toLowerCase();
}

/** Always `[Test] ` once, with control characters (header injection) removed. */
export function testSubject(subject: string): string {
  const clean = subject.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return clean
    .toLowerCase()
    .startsWith(TEST_SUBJECT_PREFIX.trim().toLowerCase())
    ? clean
    : `${TEST_SUBJECT_PREFIX}${clean}`;
}

function readableError(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message.slice(0, 500)
    : "The provider request failed.";
}

function retrySeconds(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 1000));
}

/**
 * Sends one `[Test]` copy of a design. Order matters: the recipient is checked
 * first, then both windows are consumed, and only then is a connector built, so
 * a rejected or throttled request never reaches a provider. Merge fields are
 * resolved against a sample contact (never the recipient: the recipient is
 * always the signed-in user), with values escaped for their position in the
 * HTML. The connector receives only the fields below.
 */
export async function sendTestEmail(
  deps: TestSendDeps,
  input: TestSendInput,
): Promise<MarketingTestEmailResult> {
  const to = normalizeAddress(input.to);
  if (to !== normalizeAddress(deps.accountEmail)) {
    return { status: "recipient_not_allowed" };
  }

  const workspace = await deps.checkLimit({
    key: `marketing-test-send:ws:${deps.workspaceId}`,
    ...TEST_SEND_LIMITS.workspace,
  });
  if (!workspace.allowed) {
    return {
      status: "rate_limited",
      retryAfterSeconds: retrySeconds(workspace.retryAfterMs),
    };
  }
  const recipient = await deps.checkLimit({
    key: `marketing-test-send:to:${deps.hashKey(to)}`,
    ...TEST_SEND_LIMITS.recipient,
  });
  if (!recipient.allowed) {
    return {
      status: "rate_limited",
      retryAfterSeconds: retrySeconds(recipient.retryAfterMs),
    };
  }

  try {
    const merge = deps.loadMergeContext
      ? await deps.loadMergeContext(input.sampleContactId)
      : { contact: GENERIC_MERGE_CONTACT };
    const connector = await deps.getConnector(input.provider);
    const result = await connector.sendTest({
      to,
      subject: testSubject(
        resolveMergeTokens(input.subject, { ...merge, singleLine: true }),
      ),
      html: resolveMergeTokensInHtml(input.html, merge),
      text: input.text === null ? null : resolveMergeTokens(input.text, merge),
    });
    if (result.status === "unsupported") {
      return { status: "unsupported", message: result.reason.slice(0, 500) };
    }
    return { status: result.status };
  } catch (error) {
    return { status: "failed", message: readableError(error) };
  }
}
