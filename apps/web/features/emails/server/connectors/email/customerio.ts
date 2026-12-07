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
  type EmailStatsResult,
  type SendCampaignInput,
  type UpsertContactInput,
} from "./types";

const CDP = "https://cdp.customer.io/v1";
const APP = "https://api.customer.io";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
}

function seriesFrom(raw: Record<string, unknown>): Record<string, number[]> {
  const source = asRecord(
    asRecord(raw["metric"])["series"] ?? raw["series"] ?? raw["metrics"],
  );
  const result: Record<string, number[]> = {};
  for (const [key, value] of Object.entries(source)) {
    if (Array.isArray(value)) {
      result[key] = value.map((point) =>
        asNumber(asRecord(point)["value"], asNumber(point)),
      );
    }
  }
  return result;
}

function totalFrom(series: Record<string, number[]>): number {
  let total = 0;
  for (const values of Object.values(series)) {
    for (const value of values) total += value;
  }
  return total;
}

export const createCustomerIoConnector: EmailConnectorFactory = (
  auth,
): EmailProviderConnector => ({
  simulated: false,
  ...unsupportedEmailOperations,

  async sendTest() {
    return {
      simulated: false,
      status: "unsupported",
      reason:
        "Customer.io test sends would create a customer profile for the recipient, so they aren't supported.",
      raw: {},
    };
  },

  async upsertContact(input: UpsertContactInput) {
    if (input.attributes !== undefined)
      throw new EmailProviderUnsupportedError();
    const userId = input.userId ?? input.email;
    const raw = await jsonRequest("Customer.io", `${CDP}/identify`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        userId,
        traits: { email: input.email, subscribed: input.subscribed ?? true },
      }),
    });
    return { simulated: false, raw: raw ?? {} };
  },

  async createCampaign(input: CreateCampaignInput) {
    if ("attemptId" in input || "audience" in input)
      throw new EmailProviderUnsupportedError();
    const segmentId = input.listId ?? auth.accountId;
    if (!segmentId) {
      throw new Error(
        "Customer.io needs an audience segment id for this campaign.",
      );
    }
    const raw = await jsonRequest("Customer.io", `${APP}/v1/newsletters`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        type: "email",
        name: input.name,
        subject: input.subject,
        body: input.html || input.text || "",
        ...(input.senderEmail
          ? {
              from: `${input.senderName ?? ""} <${input.senderEmail}>`.trim(),
            }
          : {}),
        recipients: { and: [{ or: [{ segment: { id: segmentId } }] }] },
      }),
    });
    const id = raw?.["id"] ?? asRecord(raw?.["newsletter"])["id"];
    const providerCampaignId =
      typeof id === "string" || typeof id === "number" ? String(id) : "";
    if (!providerCampaignId) {
      throw new Error("Customer.io did not return a newsletter id.");
    }
    return { simulated: false, providerCampaignId, raw: raw ?? {} };
  },

  async sendCampaign(input: SendCampaignInput) {
    const id = encodeURIComponent(input.providerCampaignId);
    if (input.mode === "now") {
      const raw = await jsonRequest(
        "Customer.io",
        `${APP}/v1/newsletters/${id}/send`,
        { method: "POST", headers: headers(auth) },
      );
      return { simulated: false, raw: raw ?? {} };
    }
    if (!input.scheduledAt) {
      throw new Error("Choose when to send this Customer.io newsletter.");
    }
    const seconds = Math.floor(Date.parse(input.scheduledAt) / 1000);
    if (!Number.isFinite(seconds)) {
      throw new Error("That Customer.io send time isn't valid.");
    }
    const raw = await jsonRequest(
      "Customer.io",
      `${APP}/v1/newsletters/${id}/schedule`,
      {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify({ scheduled_at: seconds }),
      },
    );
    return { simulated: false, raw: raw ?? {} };
  },

  async getStats({ providerCampaignId }): Promise<EmailStatsResult> {
    const raw = await jsonRequest(
      "Customer.io",
      `${APP}/v1/newsletters/${encodeURIComponent(providerCampaignId)}/metrics?period=days&steps=7`,
      { method: "GET", headers: headers(auth) },
    );
    const series = seriesFrom(raw ?? {});
    const rawSent = asString(raw?.["sent"]) ?? asString(raw?.["delivered"]);
    return {
      simulated: false,
      sent: rawSent ? asNumber(Number(rawSent)) : totalFrom(series),
      opens: asNumber(raw?.["opens"]),
      clicks: asNumber(raw?.["clicks"]),
      ...(Object.keys(series).length > 0 ? { series } : {}),
      raw: asRecord(raw),
    };
  },
});
