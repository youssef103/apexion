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

const BASE = "https://api.pinterest.com/v5";
const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: true };

function h(a: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${a.accessToken}`, "Content-Type": "application/json" };
}

export const createPinterestSocialConnector: SocialConnectorFactory = (
  a,
): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,

  /** Every board is a publishing target, so each becomes an account. */
  async listAccounts() {
    const raw = await jsonRequest("Pinterest", `${BASE}/boards?page_size=100`, {
      method: "GET",
      headers: h(a),
    });
    const items = Array.isArray(raw?.["items"]) ? raw["items"] : [];
    return items.map((item) => {
      const r = asRecord(item);
      return {
        externalId: asString(r["id"]) ?? "",
        name: asString(r["name"]) ?? "Pinterest board",
        capabilities: CAPS,
        raw: r,
      };
    });
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const image = mediaUrls[0];
    if (!image) throw new Error("Pinterest pins need an image.");
    const raw = await jsonRequest("Pinterest", `${BASE}/pins`, {
      method: "POST",
      headers: h(a),
      body: JSON.stringify({
        board_id: accountId,
        title: content.slice(0, 100),
        description: content.slice(0, 500),
        media_source: { source_type: "image_url", url: image },
      }),
    });
    return {
      simulated: false,
      providerPostId: asString(raw?.["id"]),
      scheduled: false,
      raw: asRecord(raw),
    };
  },

  async getInsights() {
    return { simulated: false, impressions: 0, clicks: 0, spend: 0, raw: { reason: "Use per-pin metrics." } };
  },

  async fetchPostMetrics({ providerPostId }) {
    const end = new Date();
    const start = new Date(end.getTime() - 89 * 86_400_000);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const raw = await jsonRequest(
      "Pinterest",
      `${BASE}/pins/${encodeURIComponent(providerPostId)}/analytics?start_date=${day(start)}&end_date=${day(end)}&metric_types=IMPRESSION,PIN_CLICK,SAVE`,
      { method: "GET", headers: h(a) },
    );
    return readPinterestMetrics(raw);
  },
});

/**
 * Pin analytics are keyed by app type (`ALL`, `ORGANIC`, `PAID`…), each with
 * `lifetime_metrics` and `daily_metrics`. Prefer the lifetime totals of `ALL`,
 * falling back to summing daily values.
 */
export function readPinterestMetrics(raw: Record<string, unknown> | null) {
  const root = asRecord(raw);
  const block = asRecord(root["ALL"] ?? root["ORGANIC"] ?? Object.values(root).map(asRecord)[0]);
  const lifetime = asRecord(block["lifetime_metrics"]);
  const daily = Array.isArray(block["daily_metrics"]) ? block["daily_metrics"] : [];
  const read = (key: string) => {
    if (typeof lifetime[key] === "number") return lifetime[key] as number;
    return daily.reduce<number>(
      (sum, day) => sum + asNumber(asRecord(asRecord(day)["metrics"])[key]),
      0,
    );
  };
  return {
    impressions: read("IMPRESSION"),
    clicks: read("PIN_CLICK"),
    likes: 0,
    comments: 0,
    shares: read("SAVE"),
  };
}
