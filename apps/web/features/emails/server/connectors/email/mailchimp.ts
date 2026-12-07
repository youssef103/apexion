import "server-only";
import crypto from "node:crypto";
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

function baseUrl(auth: ConnectorAuth): string {
  const datacenter = auth.accessToken.split("-").at(-1) ?? "";
  if (!/^[a-z0-9]{2,12}$/.test(datacenter)) {
    throw new Error("That Mailchimp API key has no valid datacenter.");
  }
  return `https://${datacenter}.api.mailchimp.com/3.0`;
}

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
}

function audienceId(input: { listId?: string }, auth: ConnectorAuth): string {
  const id = input.listId ?? auth.listId;
  if (!id) throw new Error("Choose a Mailchimp audience for this campaign.");
  return id;
}

export const createMailchimpConnector: EmailConnectorFactory = (
  auth,
): EmailProviderConnector => ({
  simulated: false,
  ...unsupportedEmailOperations,

  renderCampaignToken(input) {
    if (input.fallback !== undefined || input.context === "htmlUrl")
      return null;
    const tag =
      input.namespace === "contact"
        ? (
            {
              email: "EMAIL",
              first_name: "FNAME",
              last_name: "LNAME",
            } as Record<string, string>
          )[input.key]
        : input.providerFieldId;
    return tag && /^[A-Z0-9_]{1,10}$/.test(tag) ? `*|${tag}|*` : null;
  },

  async listContactFields(input) {
    const listId = encodeURIComponent(
      audienceId({ listId: input.audienceId }, auth),
    );
    const fields: { id: string; label: string; type: string }[] = [];
    let offset = 0;
    for (;;) {
      const raw = await jsonRequest(
        "Mailchimp",
        `${baseUrl(auth)}/lists/${listId}/merge-fields?count=1000&offset=${offset}`,
        {
          method: "GET",
          headers: headers(auth),
        },
      );
      const entries = raw?.["merge_fields"];
      const total = raw?.["total_items"];
      if (
        !Array.isArray(entries) ||
        typeof total !== "number" ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        offset + entries.length > total ||
        (entries.length === 0 && offset < total)
      )
        throw new EmailProviderUnsupportedError();
      for (const entry of entries) {
        const field = asRecord(entry);
        const id = asString(field["tag"]);
        const label = asString(field["name"]);
        const type = asString(field["type"]);
        if (!id || !label || !type) throw new EmailProviderUnsupportedError();
        fields.push({ id, label, type });
      }
      offset += entries.length;
      if (offset === total) break;
    }
    return { mode: "catalog", fields };
  },

  async getCampaignStatus({ providerCampaignId }) {
    const raw = await jsonRequest(
      "Mailchimp",
      `${baseUrl(auth)}/campaigns/${encodeURIComponent(providerCampaignId)}`,
      { method: "GET", headers: headers(auth) },
    );
    switch (raw?.["status"]) {
      case "sent":
        return "sent";
      case "schedule":
        return "scheduled";
      case "sending":
        return "sending";
      case "canceled":
        return "failed";
      default:
        return "unknown";
    }
  },

  async sendTest() {
    return {
      simulated: false,
      status: "unsupported",
      reason:
        "Mailchimp can only send tests of saved campaigns; one-off HTML needs a separate transactional product.",
      raw: {},
    };
  },

  async upsertContact(input: UpsertContactInput) {
    if (input.attributes !== undefined)
      throw new EmailProviderUnsupportedError();
    const listId = encodeURIComponent(audienceId({}, auth));
    const hash = crypto
      .createHash("md5")
      .update(input.email.trim().toLowerCase())
      .digest("hex");
    const raw = await jsonRequest(
      "Mailchimp",
      `${baseUrl(auth)}/lists/${listId}/members/${hash}`,
      {
        method: "PUT",
        headers: headers(auth),
        body: JSON.stringify({
          email_address: input.email,
          status_if_new:
            input.subscribed === false ? "unsubscribed" : "subscribed",
        }),
      },
    );
    return { simulated: false, raw: raw ?? {} };
  },

  async createCampaign(input: CreateCampaignInput) {
    if ("attemptId" in input || "audience" in input)
      throw new EmailProviderUnsupportedError();
    const listId = audienceId(input, auth);
    const raw = await jsonRequest("Mailchimp", `${baseUrl(auth)}/campaigns`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        type: "regular",
        recipients: { list_id: listId },
        settings: {
          subject_line: input.subject,
          title: input.name,
          from_name: input.senderName ?? "systemcraft",
          reply_to: input.senderEmail ?? "no-reply@example.com",
        },
      }),
    });
    const id = asString(raw?.["id"]);
    if (!id) throw new Error("Mailchimp did not return a campaign id.");
    await jsonRequest(
      "Mailchimp",
      `${baseUrl(auth)}/campaigns/${encodeURIComponent(id)}/content`,
      {
        method: "PUT",
        headers: headers(auth),
        body: JSON.stringify({
          html: input.html,
          ...(input.text ? { text: input.text } : {}),
        }),
      },
    );
    return { simulated: false, providerCampaignId: id, raw: raw ?? {} };
  },

  async sendCampaign(input: SendCampaignInput) {
    const id = encodeURIComponent(input.providerCampaignId);
    const action = input.mode === "now" ? "send" : "schedule";
    let body: string | undefined;
    if (input.mode === "schedule") {
      if (!input.scheduledAt) {
        throw new Error("Choose when to send this Mailchimp campaign.");
      }
      body = JSON.stringify({ schedule_time: input.scheduledAt });
    }
    const raw = await jsonRequest(
      "Mailchimp",
      `${baseUrl(auth)}/campaigns/${id}/actions/${action}`,
      {
        method: "POST",
        headers: headers(auth),
        ...(body ? { body } : {}),
      },
    );
    return { simulated: false, raw: raw ?? {} };
  },

  async getStats({ providerCampaignId }) {
    const raw = await jsonRequest(
      "Mailchimp",
      `${baseUrl(auth)}/reports/${encodeURIComponent(providerCampaignId)}`,
      { method: "GET", headers: headers(auth) },
    );
    return {
      simulated: false,
      sent: asNumber(raw?.["emails_sent"]),
      opens: asNumber(asRecord(raw?.["opens"])["opens_total"]),
      clicks: asNumber(asRecord(raw?.["clicks"])["clicks_total"]),
      raw: asRecord(raw),
    };
  },
});
