import "server-only";
import {
  asNumber,
  asRecord,
  asString,
  jsonRequest,
  type AdConnectorFactory,
  type ConnectorAuth,
} from "../types";

const BASE = "https://googleads.googleapis.com/v26";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
}

function searchRows(raw: unknown): Record<string, unknown>[] {
  const streams = Array.isArray(raw) ? raw : [asRecord(raw)];
  const rows: Record<string, unknown>[] = [];
  for (const stream of streams) {
    const results = Array.isArray(asRecord(stream)["results"])
      ? (asRecord(stream)["results"] as unknown[])
      : [];
    for (const result of results) rows.push(asRecord(result));
  }
  return rows;
}

export const createGoogleAdConnector: AdConnectorFactory = (
  auth,
): ReturnType<AdConnectorFactory> => ({
  simulated: false,

  async listAccounts() {
    const raw = await jsonRequest(
      "Google Ads",
      `${BASE}/customers:listAccessibleCustomers`,
      { method: "GET", headers: headers(auth) },
    );
    const names = Array.isArray(raw?.["resourceNames"])
      ? raw["resourceNames"]
      : [];
    return names.map((entry) => {
      const id = asString(entry)?.split("/").at(-1) ?? "";
      return {
        externalId: id,
        name: `Google Ads customer ${id}`,
        capabilities: {
          supportsSchedule: false,
          supportsMedia: false,
          supportsInsights: true,
        },
        raw: { resourceName: entry },
      };
    });
  },

  async listCampaigns({ accountId }) {
    const id = accountId ?? auth.accountId;
    if (!id) return [];
    const raw = await jsonRequest(
      "Google Ads",
      `${BASE}/customers/${encodeURIComponent(id)}/googleAds:searchStream`,
      {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify({
          query:
            "SELECT campaign.id, campaign.name, campaign.status FROM campaign ORDER BY campaign.id",
        }),
      },
    );
    return searchRows(raw).map((row) => {
      const campaign = asRecord(row["campaign"]);
      const cid = asString(campaign["id"]) ?? "";
      return {
        externalId: cid,
        name: asString(campaign["name"]) ?? "Campaign",
        status: asString(campaign["status"])?.toLowerCase() ?? "unknown",
        raw: campaign,
      };
    });
  },

  async getInsights({ targetId, rangeDays = 7 }) {
    const id = targetId ?? auth.accountId;
    if (!id) {
      throw new Error("Choose a Google Ads account to read performance from.");
    }
    const where = targetId
      ? ` WHERE campaign.id = ${targetId.replace(/[^0-9]/g, "")}`
      : "";
    const raw = await jsonRequest(
      "Google Ads",
      `${BASE}/customers/${encodeURIComponent(id)}/googleAds:searchStream`,
      {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify({
          query: `SELECT metrics.impressions, metrics.clicks, metrics.cost_micros FROM campaign${where} DURING LAST_${Math.max(1, Math.min(90, rangeDays))}_DAYS`,
        }),
      },
    );
    const row = searchRows(raw)[0] ?? {};
    const metrics = asRecord(row["metrics"]);
    return {
      simulated: false,
      impressions: asNumber(metrics["impressions"]),
      clicks: asNumber(metrics["clicks"]),
      spend: asNumber(metrics["cost_micros"]) / 1_000_000,
      raw: asRecord(raw),
    };
  },
});
