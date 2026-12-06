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
  type SendTestEmailInput,
  type UpsertContactInput,
} from "./types";

const BASE = "https://api.brevo.com/v3";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    "api-key": auth.accessToken,
    "Content-Type": "application/json",
  };
}

function listIds(input: { listId?: string }, auth: ConnectorAuth): number[] {
  const value = input.listId ?? auth.listId;
  if (!value) return [];
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error("Brevo needs a numeric list id for this campaign.");
  }
  return [parsed];
}

/** Brevo only sends from a verified sender, so use the first active one. */
async function verifiedSender(
  auth: ConnectorAuth,
): Promise<{ name: string; email: string }> {
  const raw = await jsonRequest("Brevo", `${BASE}/senders`, {
    method: "GET",
    headers: headers(auth),
  });
  const senders = Array.isArray(raw?.["senders"]) ? raw["senders"] : [];
  for (const entry of senders) {
    const sender = asRecord(entry);
    const email = asString(sender["email"]);
    if (email && sender["active"] === true) {
      return { name: asString(sender["name"]) || "systemcraft", email };
    }
  }
  throw new Error("Add and verify a sender in Brevo before sending a test.");
}

export const createBrevoConnector: EmailConnectorFactory = (
  auth,
): EmailProviderConnector => ({
  simulated: false,
  ...unsupportedEmailOperations,

  renderCampaignToken(input) {
    if (input.fallback !== undefined || input.context === "htmlUrl")
      return null;
    let name: string | undefined;
    if (input.namespace === "contact") {
      switch (input.key) {
        case "email":
          name = "EMAIL";
          break;
        case "first_name":
          name = "FIRSTNAME";
          break;
        case "last_name":
          name = "LASTNAME";
          break;
      }
    } else {
      name = input.providerFieldId;
    }
    return name && /^[A-Z][A-Z0-9_]*$/.test(name)
      ? `{{ contact.${name} }}`
      : null;
  },

  async listContactFields() {
    const raw = await jsonRequest("Brevo", `${BASE}/contacts/attributes`, {
      method: "GET",
      headers: headers(auth),
    });
    if (!Array.isArray(raw?.["attributes"]))
      throw new EmailProviderUnsupportedError();
    const fields: { id: string; label: string; type: string }[] = [];
    for (const entry of raw["attributes"]) {
      const field = asRecord(entry);
      const name = asString(field["name"]);
      const category = asString(field["category"]);
      const type = asString(field["type"]);
      if (!name || !category || !type)
        throw new EmailProviderUnsupportedError();
      if (
        category === "normal" &&
        ["text", "float", "boolean", "date"].includes(type)
      ) {
        fields.push({ id: name, label: name, type });
      }
    }
    return { mode: "catalog", fields };
  },

  async getCampaignStatus({ providerCampaignId }) {
    const raw = await jsonRequest(
      "Brevo",
      `${BASE}/emailCampaigns/${encodeURIComponent(providerCampaignId)}`,
      { method: "GET", headers: headers(auth) },
    );
    switch (raw?.["status"]) {
      case "sent":
        return "sent";
      case "queued":
        return "scheduled";
      case "in_process":
        return "sending";
      case "cancelled":
        return "failed";
      default:
        return "unknown";
    }
  },

  async sendTest(input: SendTestEmailInput) {
    const sender = await verifiedSender(auth);
    const raw = await jsonRequest("Brevo", `${BASE}/smtp/email`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        sender,
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        ...(input.text ? { textContent: input.text } : {}),
      }),
    });
    return { simulated: false, status: "sent" as const, raw: raw ?? {} };
  },

  async upsertContact(input: UpsertContactInput) {
    if (input.attributes !== undefined)
      throw new EmailProviderUnsupportedError();
    const body: Record<string, unknown> = {
      email: input.email,
      updateEnabled: true,
    };
    if (auth.listId) {
      const parsed = Number(auth.listId);
      if (Number.isFinite(parsed)) body.listIds = [parsed];
    }
    const raw = await jsonRequest("Brevo", `${BASE}/contacts`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify(body),
    });
    return { simulated: false, raw: raw ?? {} };
  },

  async createCampaign(input: CreateCampaignInput) {
    if ("attemptId" in input || "audience" in input)
      throw new EmailProviderUnsupportedError();
    if (!input.senderEmail) {
      throw new Error("Add a sender email before sending with Brevo.");
    }
    const recipients = listIds(input, auth);
    const raw = await jsonRequest("Brevo", `${BASE}/emailCampaigns`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        name: input.name,
        sender: {
          name: input.senderName ?? "systemcraft",
          email: input.senderEmail,
        },
        subject: input.subject,
        htmlContent: input.html,
        ...(recipients.length > 0
          ? { recipients: { listIds: recipients } }
          : {}),
      }),
    });
    const id = raw?.["id"];
    const providerCampaignId =
      typeof id === "string" || typeof id === "number" ? String(id) : "";
    if (!providerCampaignId) {
      throw new Error("Brevo did not return a campaign id.");
    }
    return { simulated: false, providerCampaignId, raw: raw ?? {} };
  },

  async sendCampaign(input: SendCampaignInput) {
    const id = encodeURIComponent(input.providerCampaignId);
    if (input.mode === "now") {
      const raw = await jsonRequest(
        "Brevo",
        `${BASE}/emailCampaigns/${id}/sendNow`,
        { method: "POST", headers: headers(auth) },
      );
      return { simulated: false, raw: raw ?? {} };
    }
    if (!input.scheduledAt) {
      throw new Error("Choose when to send this Brevo campaign.");
    }
    const raw = await jsonRequest("Brevo", `${BASE}/emailCampaigns/${id}`, {
      method: "PUT",
      headers: headers(auth),
      body: JSON.stringify({ scheduledAt: input.scheduledAt }),
    });
    return { simulated: false, raw: raw ?? {} };
  },

  async getStats({ providerCampaignId }) {
    const raw = await jsonRequest(
      "Brevo",
      `${BASE}/emailCampaigns/${encodeURIComponent(providerCampaignId)}?statistics=globalStats`,
      { method: "GET", headers: headers(auth) },
    );
    const stats = asRecord(raw?.["globalStats"]);
    const sent = asNumber(stats["sent"]);
    const opensRate = asNumber(stats["opensRate"]);
    const bounces =
      asNumber(stats["hardBounces"]) + asNumber(stats["softBounces"]);
    return {
      simulated: false,
      sent,
      ...(stats["delivered"] !== undefined
        ? { delivered: asNumber(stats["delivered"]) }
        : {}),
      opens: Math.round((sent * opensRate) / 100),
      clicks: asNumber(stats["clickers"]),
      ...(bounces > 0 ? { bounces } : {}),
      ...(stats["unsubscriptions"] !== undefined
        ? { unsubscribes: asNumber(stats["unsubscriptions"]) }
        : {}),
      raw: asRecord(raw),
    };
  },
});
