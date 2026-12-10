import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
} from "@/lib/marketing/connectors/types";

/** Mailchimp keys end in `-<datacenter>`, which picks the API host. */
export function mailchimpBaseUrl(auth: ConnectorAuth): string {
  const datacenter = auth.accessToken.split("-").at(-1) ?? "";
  if (!/^[a-z0-9]{2,12}$/.test(datacenter)) {
    throw new Error("That Mailchimp API key has no valid datacenter.");
  }
  return `https://${datacenter}.api.mailchimp.com/3.0`;
}

export type ResendSendFn = typeof fetch;

/**
 * Mailchimp's resend to non-openers: `POST /campaigns/{id}/actions/create-resend`
 * (shortcut `to_non_openers`) creates a child campaign; an optional new
 * subject is applied before `actions/send` dispatches it.
 * Returns the child campaign id. Errors propagate with the provider message.
 */
export async function mailchimpResendToNonOpeners(
  auth: ConnectorAuth,
  input: { providerCampaignId: string; subject: string | null },
): Promise<{ providerCampaignId: string; sent: boolean; error: string | null }> {
  const base = mailchimpBaseUrl(auth);
  const headers = {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
  const created = await jsonRequest(
    "Mailchimp",
    `${base}/campaigns/${encodeURIComponent(input.providerCampaignId)}/actions/create-resend`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ shortcut_type: "to_non_openers" }),
    },
  );
  const record = asRecord(created);
  const childId = asString(record["id"]);
  if (!childId) throw new Error("Mailchimp did not return the resend campaign id.");
  const id = encodeURIComponent(childId);
  try {
    if (input.subject) {
      const settings = asRecord(record["settings"]);
      await jsonRequest("Mailchimp", `${base}/campaigns/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          settings: {
            subject_line: input.subject,
            from_name: asString(settings["from_name"]) ?? undefined,
            reply_to: asString(settings["reply_to"]) ?? undefined,
          },
        }),
      });
    }
    await jsonRequest("Mailchimp", `${base}/campaigns/${id}/actions/send`, {
      method: "POST",
      headers,
    });
    return { providerCampaignId: childId, sent: true, error: null };
  } catch (error) {
    // The child exists in Mailchimp as a draft; record it so it is not lost.
    return {
      providerCampaignId: childId,
      sent: false,
      error: error instanceof Error ? error.message.slice(0, 500) : "Mailchimp send failed.",
    };
  }
}

// ---------------------------------------------------------------------------
// Per-recipient sending through Brevo (transactional email)

const BREVO_BASE = "https://api.brevo.com/v3";
const BREVO_TIMEOUT_MS = 15_000;
/** Opens are read in pages of this size, at most `BREVO_EVENT_PAGES` pages. */
const BREVO_EVENT_PAGE = 2500;
const BREVO_EVENT_PAGES = 40;

type BrevoMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  tag: string;
  idempotencyKey: string;
  senderName: string | null;
  senderEmail: string | null;
};

export type BrevoSendResult =
  | { status: "sent"; messageId: string | null }
  | { status: "failed" | "unknown" | "deferred" | "down"; error: string };

function brevoError(status: number, body: string): string {
  let message = "";
  try {
    message = asString(asRecord(JSON.parse(body) as unknown)["message"]) ?? "";
  } catch {
    message = "";
  }
  return `Brevo ${status}${message ? `: ${message.slice(0, 200)}` : ""}`;
}

/**
 * Brevo's transactional API as a recipient channel: one message per call,
 * tagged so per-variant statistics and opens can be read back. Every outcome
 * is classified so the ledger never re-sends something that may have gone out:
 * 4xx = refused (not sent), 429 = try later, 401/403 = key broken,
 * 5xx / network / timeout = unknown.
 */
export function createBrevoRecipientChannel(
  auth: ConnectorAuth,
  options: { fetch?: typeof fetch } = {},
) {
  const doFetch = options.fetch ?? fetch;
  const headers = { "api-key": auth.accessToken, "Content-Type": "application/json", Accept: "application/json" };
  let credits: number | null = null;
  let fallbackSender: { name: string; email: string } | null = null;

  async function getJson(path: string): Promise<Record<string, unknown>> {
    const response = await doFetch(`${BREVO_BASE}${path}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(brevoError(response.status, body));
    try {
      return asRecord(JSON.parse(body || "{}") as unknown);
    } catch {
      throw new Error("Brevo returned an unreadable response.");
    }
  }

  async function sender(message: BrevoMessage): Promise<{ name: string; email: string }> {
    if (message.senderEmail) {
      return { name: message.senderName || message.senderEmail, email: message.senderEmail };
    }
    if (fallbackSender) return fallbackSender;
    const raw = await getJson("/senders");
    const senders = Array.isArray(raw["senders"]) ? raw["senders"] : [];
    for (const entry of senders) {
      const record = asRecord(entry);
      const email = asString(record["email"]);
      if (email && record["active"] === true) {
        fallbackSender = { name: message.senderName || asString(record["name"]) || email, email };
        return fallbackSender;
      }
    }
    throw new Error("Add a sender email to the campaign or verify a sender in Brevo.");
  }

  return {
    channel: "brevo" as const,

    /** Remaining email credits from the account's plan (`creditsType: sendLimit`). */
    async remaining(): Promise<number> {
      if (credits === null) {
        try {
          const account = await getJson("/account");
          const plans = Array.isArray(account["plan"]) ? account["plan"] : [];
          const limits = plans
            .map((entry) => asRecord(entry))
            .filter((plan) => asString(plan["creditsType"]) === "sendLimit")
            .map((plan) => Number(plan["credits"]))
            .filter((value) => Number.isFinite(value));
          // No send-limit plan entry: Brevo reports none, so only the tick's own caps apply.
          credits = limits.length > 0 ? Math.max(0, Math.floor(Math.min(...limits))) : Number.MAX_SAFE_INTEGER;
        } catch {
          credits = 0;
        }
      }
      return credits;
    },

    async send(message: BrevoMessage): Promise<BrevoSendResult> {
      let from: { name: string; email: string };
      try {
        from = await sender(message);
      } catch (error) {
        return { status: "down", error: error instanceof Error ? error.message : "No Brevo sender." };
      }
      let response: Response;
      try {
        response = await doFetch(`${BREVO_BASE}/smtp/email`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
          body: JSON.stringify({
            sender: from,
            to: [{ email: message.to }],
            subject: message.subject,
            htmlContent: message.html,
            textContent: message.text,
            tags: [message.tag],
            headers: { "X-Mailin-custom": message.idempotencyKey },
          }),
        });
      } catch (error) {
        return {
          status: "unknown",
          error: `Brevo did not answer: ${error instanceof Error ? error.message.slice(0, 200) : "network error"}`,
        };
      }
      const body = await response.text().catch(() => "");
      if (response.ok) {
        if (credits !== null && credits !== Number.MAX_SAFE_INTEGER) credits = Math.max(0, credits - 1);
        let messageId: string | null = null;
        try {
          messageId = asString(asRecord(JSON.parse(body || "{}") as unknown)["messageId"]);
        } catch {
          messageId = null;
        }
        return { status: "sent", messageId };
      }
      if (response.status === 429) {
        credits = 0;
        return { status: "deferred", error: brevoError(429, body) };
      }
      if (response.status === 401 || response.status === 403) {
        return { status: "down", error: `${brevoError(response.status, body)}. Check the Brevo API key.` };
      }
      if (response.status >= 400 && response.status < 500) {
        return { status: "failed", error: brevoError(response.status, body) };
      }
      return { status: "unknown", error: brevoError(response.status, body) };
    },

    /** Unique opens and clicks per tag from Brevo's aggregated transactional report. */
    async variantStats(tags: readonly string[], sinceDays: number) {
      const result = new Map<string, { sent: number; opens: number; clicks: number }>();
      for (const tag of tags) {
        const report = await getJson(
          `/smtp/statistics/aggregatedReport?days=${sinceDays}&tag=${encodeURIComponent(tag)}`,
        );
        const n = (key: string) => {
          const value = Number(report[key]);
          return Number.isFinite(value) ? value : 0;
        };
        result.set(tag, {
          sent: n("delivered") || n("requests"),
          opens: n("uniqueOpens"),
          clicks: n("uniqueClicks"),
        });
      }
      return result;
    },

    /** Addresses with an `opened` event for the tag (Brevo reports proxy loads separately). */
    async openedEmails(tag: string, sinceDays: number): Promise<Set<string>> {
      const opened = new Set<string>();
      for (let page = 0; page < BREVO_EVENT_PAGES; page += 1) {
        const raw = await getJson(
          `/smtp/statistics/events?event=opened&days=${sinceDays}&tags=${encodeURIComponent(tag)}&limit=${BREVO_EVENT_PAGE}&offset=${page * BREVO_EVENT_PAGE}`,
        );
        const events = Array.isArray(raw["events"]) ? raw["events"] : [];
        for (const event of events) {
          const email = asString(asRecord(event)["email"]);
          if (email) opened.add(email.trim().toLowerCase());
        }
        if (events.length < BREVO_EVENT_PAGE) break;
      }
      return opened;
    },
  };
}
