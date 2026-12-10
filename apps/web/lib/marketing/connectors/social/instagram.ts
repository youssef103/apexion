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
import { waitForContainer } from "./container";

const BASE = "https://graph.facebook.com/v27.0";
const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: true };
/** `impressions` was retired for Instagram media; `views` replaces it. */
export const INSTAGRAM_MEDIA_METRICS = "views,reach,likes,comments,shares,saved";

function qs(a: ConnectorAuth, extra: Record<string, string> = {}): string {
  return new URLSearchParams({ access_token: a.accessToken, ...extra }).toString();
}

/** POST with a form body so long captions never hit URL length limits. */
function post(a: ConnectorAuth, path: string, params: Record<string, string>) {
  return jsonRequest("Instagram", `${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ access_token: a.accessToken, ...params }),
  });
}

async function containerStatus(a: ConnectorAuth, id: string): Promise<string | null> {
  const raw = await jsonRequest(
    "Instagram",
    `${BASE}/${encodeURIComponent(id)}?${qs(a, { fields: "status_code" })}`,
    { method: "GET" },
  );
  return asString(raw?.["status_code"]);
}

/** Reads a metric whether the API returns `values[0].value` or `total_value.value`. */
export function metricValue(rows: unknown[], name: string): number {
  const row = rows.map(asRecord).find((r) => r["name"] === name);
  if (!row) return 0;
  const total = asRecord(row["total_value"])["value"];
  if (typeof total === "number") return total;
  const values = Array.isArray(row["values"]) ? row["values"] : [];
  return asNumber(asRecord(values[0])["value"]);
}

/** Instagram Business publishing through the Page's linked IG account. */
export const createInstagramSocialConnector: SocialConnectorFactory = (
  a,
): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,

  async listAccounts() {
    const raw = await jsonRequest(
      "Instagram",
      `${BASE}/me/accounts?${qs(a, { fields: "id,name,access_token,instagram_business_account{id,username}" })}`,
      { method: "GET" },
    );
    const items = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    const out = [];
    for (const item of items) {
      const page = asRecord(item);
      const ig = asRecord(page["instagram_business_account"]);
      const id = asString(ig["id"]);
      if (!id) continue;
      out.push({
        externalId: id,
        name: `@${asString(ig["username"]) ?? asString(page["name"]) ?? "instagram"}`,
        capabilities: CAPS,
        // Instagram publishing uses the linked Page's token.
        raw: { access_token: asString(page["access_token"]) },
      });
    }
    return out;
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const media = mediaUrls.filter(Boolean);
    if (media.length === 0) throw new Error("Instagram posts need an image.");
    const id = encodeURIComponent(accountId);
    let creationId: string | null;
    if (media.length === 1) {
      const created = await post(a, `${id}/media`, { image_url: media[0]!, caption: content });
      creationId = asString(created?.["id"]);
    } else {
      const children: string[] = [];
      for (const url of media.slice(0, 10)) {
        const child = await post(a, `${id}/media`, { image_url: url, is_carousel_item: "true" });
        const childId = asString(child?.["id"]);
        if (!childId) throw new Error("Instagram didn't create a carousel item.");
        await waitForContainer(() => containerStatus(a, childId), "Instagram");
        children.push(childId);
      }
      const created = await post(a, `${id}/media`, {
        media_type: "CAROUSEL",
        children: children.join(","),
        caption: content,
      });
      creationId = asString(created?.["id"]);
    }
    if (!creationId) throw new Error("Instagram didn't create the media container.");
    const container = creationId;
    await waitForContainer(() => containerStatus(a, container), "Instagram");
    const published = await post(a, `${id}/media_publish`, { creation_id: container });
    return {
      simulated: false,
      providerPostId: asString(published?.["id"]),
      scheduled: false,
      raw: asRecord(published),
    };
  },

  async getInsights() {
    return { simulated: false, impressions: 0, clicks: 0, spend: 0, raw: { reason: "Use per-post metrics." } };
  },

  async fetchPostMetrics({ providerPostId }) {
    const raw = await jsonRequest(
      "Instagram",
      `${BASE}/${encodeURIComponent(providerPostId)}/insights?${qs(a, { metric: INSTAGRAM_MEDIA_METRICS })}`,
      { method: "GET" },
    );
    const data = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    return {
      impressions: metricValue(data, "views"),
      clicks: 0,
      likes: metricValue(data, "likes"),
      comments: metricValue(data, "comments"),
      shares: metricValue(data, "shares"),
    };
  },
});
