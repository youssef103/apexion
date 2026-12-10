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
/** `*_impressions` metrics were retired in favour of media views. */
export const FACEBOOK_POST_METRICS = "post_media_view,post_clicks";
export const FACEBOOK_PAGE_METRICS = "page_media_view,page_post_engagements";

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
      `${BASE}/me/accounts?fields=id,name,access_token`,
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

  async publishPost({ accountId, content, mediaUrls, scheduledAt, firstComment }) {
    const body: Record<string, unknown> = { message: content };
    const media = mediaUrls[0];
    // A photo post when there is media; the queue publishes at due time.
    const edge = media ? "photos" : "feed";
    if (media) body.url = media;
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
      `${BASE}/${encodeURIComponent(pageId(auth, accountId))}/${edge}`,
      {
        method: "POST",
        headers: { ...headers(auth), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const postId = asString(raw?.["post_id"]) ?? asString(raw?.["id"]);
    if (firstComment && postId && !scheduledAt) {
      await jsonRequest("Meta", `${BASE}/${encodeURIComponent(postId)}/comments`, {
        method: "POST",
        headers: { ...headers(auth), "Content-Type": "application/json" },
        body: JSON.stringify({ message: firstComment }),
      });
    }
    return {
      simulated: false,
      providerPostId: postId,
      scheduled: Boolean(scheduledAt),
      raw: asRecord(raw),
    };
  },

  async fetchPostMetrics({ providerPostId }) {
    const base = `${BASE}/${encodeURIComponent(providerPostId)}`;
    const raw = await jsonRequest(
      "Meta",
      `${base}?fields=reactions.summary(true),comments.summary(true),shares`,
      { method: "GET", headers: headers(auth) },
    );
    // Insights are fetched separately so a retired or unavailable metric
    // can't hide the engagement counts above.
    let rows: unknown[] = [];
    try {
      const insights = await jsonRequest(
        "Meta",
        `${base}/insights?metric=${FACEBOOK_POST_METRICS}`,
        { method: "GET", headers: headers(auth) },
      );
      rows = Array.isArray(insights?.["data"]) ? insights["data"] : [];
    } catch {
      rows = [];
    }
    const metric = (name: string) => {
      const row = rows.map(asRecord).find((r) => r["name"] === name);
      const values = Array.isArray(row?.["values"]) ? row["values"] : [];
      return asNumber(asRecord(values[0])["value"]);
    };
    const total = (key: string) =>
      asNumber(asRecord(asRecord(raw?.[key])["summary"])["total_count"]);
    return {
      impressions: metric("post_media_view"),
      clicks: metric("post_clicks"),
      likes: total("reactions"),
      comments: total("comments"),
      shares: asNumber(asRecord(raw?.["shares"])["count"]),
    };
  },

  async getInsights({ accountId }) {
    const raw = await jsonRequest(
      "Meta",
      `${BASE}/${encodeURIComponent(pageId(auth, accountId))}/insights?metric=${FACEBOOK_PAGE_METRICS}&period=day`,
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
