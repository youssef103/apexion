import type { MailboxRecord } from "@systemcraft/db";
import type { MailboxCredentials, MailboxFolder } from "@systemcraft/shared";
import type { InboundEmail, OutgoingEmail } from "../mime";

export type JsonState = { [key: string]: string | number | boolean | null };

/** What every provider call gets: the mailbox, its opened credentials and a way to save refreshed ones. */
export type ProviderContext = {
  mailbox: MailboxRecord;
  credentials: MailboxCredentials;
  saveCredentials: (next: MailboxCredentials) => Promise<void>;
  /**
   * The credentials as saved right now. Lets a refresh that lost a race with
   * another process (whose refresh rotated the token) pick up the new one.
   */
  loadSavedCredentials?: () => Promise<MailboxCredentials | null>;
  fetch: typeof fetch;
};

/**
 * Why a provider call failed. `auth` means the owner must reconnect;
 * `rate_limit` and `temporary` are worth retrying later; `permanent` is not.
 */
export type ProviderFailure = "auth" | "rate_limit" | "temporary" | "permanent";

export class MailboxProviderError extends Error {
  readonly kind: ProviderFailure;

  constructor(kind: ProviderFailure, message: string) {
    super(message);
    this.name = "MailboxProviderError";
    this.kind = kind;
  }
}

export type FetchedEmail = InboundEmail & { providerMessageId: string };

export type SyncResult = {
  messages: FetchedEmail[];
  /** Saved as the mailbox's new cursor once the messages are stored. */
  syncState: JsonState;
};

export type MailboxAdapter = {
  /** Folders or labels the Inbox can read; empty for a send-only mailbox. */
  listFolders(context: ProviderContext): Promise<MailboxFolder[]>;
  /** Sends one message and returns its RFC Message-ID. */
  send(context: ProviderContext, email: OutgoingEmail): Promise<string>;
  /**
   * New mail in the chosen folder since the stored cursor. With no cursor it
   * only records "now", so connecting never imports old mail.
   */
  sync(context: ProviderContext, state: JsonState | null): Promise<SyncResult>;
  /** Creates or renews push notifications; returns the state to keep. */
  ensurePush?(
    context: ProviderContext,
    state: JsonState | null,
  ): Promise<JsonState | null>;
  /** Stops push notifications before the credentials are forgotten. */
  stopPush?(context: ProviderContext, state: JsonState | null): Promise<void>;
};

export function statusFailure(status: number, detail = ""): ProviderFailure {
  // Google and Microsoft answer 403 for quota and rate limits too; those are
  // not a revoked login and must not ask the owner to reconnect.
  if (
    (status === 403 || status === 429) &&
    /rate ?limit|quota|limitExceeded|throttl/i.test(detail)
  ) {
    return "rate_limit";
  }
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  if (status >= 500) return "temporary";
  return "permanent";
}

/**
 * Turns a failed provider response into an owner-readable error: the status
 * and the provider's error code, never its raw body.
 */
export async function failFromResponse(
  response: Response,
  what: string,
): Promise<never> {
  const body = await response.text().catch(() => "");
  let code = "";
  try {
    const json: unknown = JSON.parse(body);
    const error =
      json && typeof json === "object" && "error" in json ? json.error : null;
    const candidate =
      typeof error === "string"
        ? error
        : error && typeof error === "object"
          ? (("code" in error ? error.code : null) ??
            ("status" in error ? error.status : null))
          : null;
    const reason =
      error &&
      typeof error === "object" &&
      "errors" in error &&
      Array.isArray(error.errors) &&
      error.errors[0] &&
      typeof error.errors[0] === "object" &&
      "reason" in error.errors[0]
        ? error.errors[0].reason
        : null;
    code = [candidate, reason]
      .filter(
        (part): part is string | number =>
          typeof part === "string" || typeof part === "number",
      )
      .map((part) =>
        String(part)
          .replace(/[^\w.-]/g, "")
          .slice(0, 60),
      )
      .filter(Boolean)
      .join(", ");
  } catch {
    code = "";
  }
  throw new MailboxProviderError(
    statusFailure(response.status, `${code} ${body.slice(0, 500)}`),
    `${what} failed (${response.status}${code ? `: ${code}` : ""}).`,
  );
}

export function stringState(
  state: JsonState | null,
  key: string,
): string | null {
  const value = state?.[key];
  return typeof value === "string" && value ? value : null;
}

export function numberState(
  state: JsonState | null,
  key: string,
): number | null {
  const value = state?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
