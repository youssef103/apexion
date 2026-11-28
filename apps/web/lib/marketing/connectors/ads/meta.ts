import "server-only";
import {
  asNumber,
  asRecord,
  asString,
  jsonRequest,
  type AdConnectorFactory,
  type ConnectorAuth,
} from "../types";

const BASE = "https://graph.facebook.com/v27.0";

function headers(auth: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${auth.accessToken}` };
}

function accountId(auth: ConnectorAuth, given?: string): string {
  return given ?? auth.accountId ?? "me";
}

export const createMetaAdConnector: AdConnectorFactory = (
  auth,
): ReturnType<AdConnectorFactory> => ({
  simulated: false,

  async listAccounts() {
    const raw = await jsonRequest(
      "Meta Ads",
      `${BASE}/me/adaccounts?fields=id,name,account_status`,
      { method: "GET", headers: headers(auth) },
    );
    const items = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    return items.map((item) => {
      const record = asRecord(item);
      return {
        externalId: asString(record["id"]) ?? "",
        name: asString(record["name"]) ?? "Meta ad account",
        capabilities: {
          supportsSchedule: false,
          supportsMedia: false,
          supportsInsights: true,
        },
        raw: record,
      };
    });
  },

  async listCampaigns({ accountId: given }) {
    const raw = await jsonRequest(
      "Meta Ads",
      `${BASE}/${encodeURIComponent(accountId(auth, given))}/campaigns?fields=id,name,status`,
      { method: "GET", headers: headers(auth) },
    );
    const items = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    return items.map((item) => {
      const record = asRecord(item);
      return {
        externalId: asString(record["id"]) ?? "",
        name: asString(record["name"]) ?? "Campaign",
        status: asString(record["status"]) ?? "unknown",
        raw: record,
      };
    });
  },

  async getInsights({ accountId: given, targetId, rangeDays = 7 }) {
    const since = new Date(Date.now() - rangeDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const until = new Date().toISOString().slice(0, 10);
    const params = new URLSearchParams({
      level: targetId ? "campaign" : "account",
      fields: "impressions,clicks,spend",
      time_range: JSON.stringify({ since, until }),
    });
    const path = targetId ?? accountId(auth, given);
    const raw = await jsonRequest(
      "Meta Ads",
      `${BASE}/${encodeURIComponent(path)}/insights?${params.toString()}`,
      { method: "GET", headers: headers(auth) },
    );
    const items = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    const row = asRecord(items[0]);
    return {
      simulated: false,
      impressions: asNumber(row["impressions"]),
      clicks: asNumber(row["clicks"]),
      // Graph returns spend as a decimal string (e.g. "12.34").
      spend: Number.isFinite(Number(row["spend"])) ? Number(row["spend"]) : 0,
      raw: asRecord(raw),
    };
  },
});
