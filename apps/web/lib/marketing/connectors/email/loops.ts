import "server-only";
import {
  EmailProviderUnsupportedError,
  unsupportedEmailOperations,
  asNumber,
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type CreateCampaignInput,
  type EmailConnectorFactory,
  type EmailProviderConnector,
  type SendCampaignInput,
  type UpsertContactInput,
} from "./types";

const BASE = "https://app.loops.so/api";

/** Loops content is LMX, not HTML. Render simple HTML bodies into paragraphs. */
function htmlToLmx(html: string): string {
  const withoutBlocks = html
    .replace(/<(script|style|head|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(
      /<\/?(?:div|section|body|html|table|tr|td|span|ul|ol|blockquote)[^>]*>/gi,
      "\n",
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|li)>/gi, "\n");
  const lines = withoutBlocks
    .split("\n")
    .map((line) =>
      line
        .replace(/<[^>]+>/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/[{}]/g, "")
        .trim(),
    )
    .filter(Boolean);
  return lines.length
    ? lines.map((line) => `<Paragraph>${line}</Paragraph>`).join("\n")
    : "<Paragraph></Paragraph>";
}

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
}

export const createLoopsConnector: EmailConnectorFactory = (
  auth,
): EmailProviderConnector => ({
  simulated: false,
  ...unsupportedEmailOperations,

  async sendTest() {
    return {
      simulated: false,
      status: "unsupported",
      reason:
        "Loops only sends one-off emails from saved transactional templates, not custom HTML.",
      raw: {},
    };
  },

  async upsertContact(input: UpsertContactInput) {
    if (input.attributes !== undefined)
      throw new EmailProviderUnsupportedError();
    const body: Record<string, unknown> = { email: input.email };
    if (input.subscribed !== undefined) body.subscribed = input.subscribed;
    const raw = await jsonRequest("Loops", `${BASE}/v1/contacts/update`, {
      method: "PUT",
      headers: headers(auth),
      body: JSON.stringify(body),
    });
    return { simulated: false, raw: raw ?? {} };
  },

  async createCampaign(input: CreateCampaignInput) {
    if ("attemptId" in input || "audience" in input)
      throw new EmailProviderUnsupportedError();
    const raw = await jsonRequest("Loops", `${BASE}/v1/campaigns`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({ name: input.name }),
    });
    const providerCampaignId = asString(raw?.["id"]) ?? "";
    const emailMessageId = asString(raw?.["emailMessageId"]) ?? "";
    const revisionId = asString(raw?.["emailMessageContentRevisionId"]) ?? "";
    if (!providerCampaignId || !emailMessageId || !revisionId) {
      throw new Error("Loops did not return a campaign and message id.");
    }
    await jsonRequest(
      "Loops",
      `${BASE}/v1/email-messages/${encodeURIComponent(emailMessageId)}`,
      {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify({
          expectedRevisionId: revisionId,
          subject: input.subject,
          fromName: input.senderName || undefined,
          fromEmail: input.senderEmail || undefined,
          emailFormat: "styled",
          lmx: htmlToLmx(input.html || input.text || ""),
        }),
      },
    );
    return { simulated: false, providerCampaignId, raw: raw ?? {} };
  },

  async sendCampaign(input: SendCampaignInput) {
    if (input.mode === "schedule" && !input.scheduledAt) {
      throw new Error("Choose when to send this Loops campaign.");
    }
    const scheduling =
      input.mode === "now"
        ? { method: "now" }
        : { method: "schedule", timestamp: input.scheduledAt };
    const raw = await jsonRequest(
      "Loops",
      `${BASE}/v1/campaigns/${encodeURIComponent(input.providerCampaignId)}`,
      {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify({ scheduling }),
      },
    );
    return { simulated: false, raw: raw ?? {} };
  },

  async getStats({ providerCampaignId }) {
    const raw = await jsonRequest(
      "Loops",
      `${BASE}/v1/campaigns/${encodeURIComponent(providerCampaignId)}/metrics`,
      { method: "GET", headers: headers(auth) },
    );
    return {
      simulated: false,
      sent: asNumber(raw?.["sends"]),
      opens: asNumber(raw?.["opens"]),
      clicks: asNumber(raw?.["clicks"]),
      bounces: asNumber(raw?.["hardBounces"]) + asNumber(raw?.["softBounces"]),
      ...(raw?.["unsubscribes"] !== undefined
        ? { unsubscribes: asNumber(raw["unsubscribes"]) }
        : {}),
      raw: asRecord(raw),
    };
  },
});
