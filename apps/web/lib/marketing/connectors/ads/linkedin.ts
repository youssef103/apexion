import "server-only";
import {
  asNumber,
  asRecord,
  asString,
  jsonRequest,
  type AdConnectorFactory,
  type ConnectorAuth,
} from "../types";

const BASE = "https://api.linkedin.com";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Linkedin-Version": "202605",
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

function urnId(value: unknown): string {
  return (asString(value) ?? "").split(":").at(-1) ?? "";
}

function dateParts(date: Date): string {
  return `(year:${date.getUTCFullYear()},month:${date.getUTCMonth() + 1},day:${date.getUTCDate()})`;
}

export const createLinkedInAdConnector: AdConnectorFactory = (
  auth,
): ReturnType<AdConnectorFactory> => ({
  simulated: false,

  async listAccounts() {
    const raw = await jsonRequest(
      "LinkedIn Ads",
      `${BASE}/rest/adAccounts?q=search`,
      {
        method: "GET",
        headers: headers(auth),
      },
    );
    const elements = Array.isArray(raw?.["elements"]) ? raw["elements"] : [];
    return elements.map((item) => {
      const record = asRecord(item);
      return {
        externalId: urnId(record["id"]),
        name: asString(record["name"]) ?? "LinkedIn ad account",
        capabilities: {
          supportsSchedule: false,
          supportsMedia: false,
          supportsInsights: true,
        },
        raw: record,
      };
    });
  },

  async listCampaigns({ accountId }) {
    const id = accountId ?? auth.accountId;
    if (!id) return [];
    const raw = await jsonRequest(
      "LinkedIn Ads",
      `${BASE}/rest/adAccounts/${encodeURIComponent(id)}/adCampaigns`,
      { method: "GET", headers: headers(auth) },
    );
    const elements = Array.isArray(raw?.["elements"]) ? raw["elements"] : [];
    return elements.map((item) => {
      const record = asRecord(item);
      return {
        externalId: urnId(record["id"]),
        name: asString(record["name"]) ?? "Campaign",
        status: asString(record["status"]) ?? "unknown",
        raw: record,
      };
    });
  },

  async getInsights({ accountId, targetId, rangeDays = 7 }) {
    const id = accountId ?? auth.accountId;
    if (!id) {
      throw new Error("Choose a LinkedIn ad account to read performance from.");
    }
    const end = new Date();
    const start = new Date(end.getTime() - rangeDays * 86_400_000);
    const params = new URLSearchParams({
      q: "analytics",
      columns: "impressions,clicks,costInLocalCurrency",
      timeGranularity: "ALL",
      dateRange: `(start:${dateParts(start)},end:${dateParts(end)})`,
      accounts: `List(urn:li:sponsoredAccount:${id})`,
      ...(targetId
        ? { campaigns: `List(urn:li:sponsoredCampaign:${targetId})` }
        : {}),
    });
    const raw = await jsonRequest(
      "LinkedIn Ads",
      `${BASE}/rest/adAnalytics?${params.toString()}`,
      { method: "GET", headers: headers(auth) },
    );
    const elements = Array.isArray(raw?.["elements"]) ? raw["elements"] : [];
    const row = asRecord(elements[0]);
    return {
      simulated: false,
      impressions: asNumber(row["impressions"]),
      clicks: asNumber(row["clicks"]),
      spend: asNumber(row["costInLocalCurrency"]),
      raw: asRecord(raw),
    };
  },
});
