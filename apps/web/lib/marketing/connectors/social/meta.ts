import "server-only";
import {
  asNumber,
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://graph.facebook.com/v27.0";

function headers(auth: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${auth.accessToken}` };
}

function pageId(auth: ConnectorAuth, accountId?: string): string {
  return accountId ?? auth.accountId ?? "me";
}

function insightValue(rows: unknown): number {
  if (!Array.isArray(rows)) return 0;
  const first = asRecord(rows[0]);
  const values = Array.isArray(first["values"]) ? first["values"] : [];
  const latest = asRecord(values[0]);
  const value = latest["value"];
  return typeof value === "number" ? value : asNumber(value);
}

export const createMetaSocialConnector: SocialConnectorFactory = (
  auth,
): SocialConnector => ({
  simulated: false,
  capabilities: {
    supportsSchedule: true,
    supportsMedia: true,
    supportsInsights: true,
  },

  async listAccounts() {
    const raw = await jsonRequest(
      "Meta",
      `${BASE}/me/accounts?fields=id,name`,
      {
        method: "GET",
        headers: headers(auth),
      },
    );
    const items = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    return items.map((item) => {
      const record = asRecord(item);
      return {
        externalId: asString(record["id"]) ?? "",
        name: asString(record["name"]) ?? "Facebook Page",
        capabilities: {
          supportsSchedule: true,
          supportsMedia: true,
          supportsInsights: true,
        },
        raw: record,
      };
    });
  },

  async publishPost({ accountId, content, mediaUrls, scheduledAt }) {
    const body: Record<string, unknown> = { message: content };
    const media = mediaUrls[0];
    if (media) body.link = media;
    if (scheduledAt) {
      const seconds = Math.floor(Date.parse(scheduledAt) / 1000);
      if (!Number.isFinite(seconds)) {
        throw new Error("That Meta publish time isn't valid.");
      }
      body.published = false;
      body.scheduled_publish_time = seconds;
    }
    const raw = await jsonRequest(
      "Meta",
      `${BASE}/${encodeURIComponent(pageId(auth, accountId))}/feed`,
      {
        method: "POST",
        headers: { ...headers(auth), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return {
      simulated: false,
      providerPostId: asString(raw?.["id"]),
      scheduled: Boolean(scheduledAt),
      raw: asRecord(raw),
    };
  },

  async getInsights({ accountId }) {
    const raw = await jsonRequest(
      "Meta",
      `${BASE}/${encodeURIComponent(pageId(auth, accountId))}/insights?metric=page_impressions,page_engaged_users&period=day`,
      { method: "GET", headers: headers(auth) },
    );
    const rows = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    const impressions = insightValue(rows[0]);
    const clicks = insightValue(rows[1]);
    return {
      simulated: false,
      impressions,
      clicks,
      spend: 0,
      raw: asRecord(raw),
    };
  },
});
