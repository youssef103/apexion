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

const BASE = "https://graph.threads.net/v1.0";
const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: true };

function q(a: ConnectorAuth, extra: Record<string, string> = {}): string {
  return new URLSearchParams({ access_token: a.accessToken, ...extra }).toString();
}

export const createThreadsSocialConnector: SocialConnectorFactory = (
  a,
): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,

  async listAccounts() {
    const raw = await jsonRequest("Threads", `${BASE}/me?${q(a, { fields: "id,username" })}`, {
      method: "GET",
    });
    const id = asString(raw?.["id"]) ?? "";
    const name = asString(raw?.["username"]);
    return [{ externalId: id, name: name ? `@${name}` : "Threads", capabilities: CAPS, raw: asRecord(raw) }];
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const image = mediaUrls[0];
    const id = encodeURIComponent(accountId);
    // Form body: Threads text can be long and must not ride in the URL.
    const form = (params: Record<string, string>) => ({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: a.accessToken, ...params }),
    });
    const create = await jsonRequest(
      "Threads",
      `${BASE}/${id}/threads`,
      form({
        media_type: image ? "IMAGE" : "TEXT",
        text: content,
        ...(image ? { image_url: image } : {}),
      }),
    );
    const creationId = asString(create?.["id"]);
    if (!creationId) throw new Error("Threads didn't create the post.");
    await waitForContainer(async () => {
      const status = await jsonRequest(
        "Threads",
        `${BASE}/${encodeURIComponent(creationId)}?${q(a, { fields: "status,error_message" })}`,
        { method: "GET" },
      );
      return asString(status?.["status"]);
    }, "Threads");
    const published = await jsonRequest(
      "Threads",
      `${BASE}/${id}/threads_publish`,
      form({ creation_id: creationId }),
    );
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
      "Threads",
      `${BASE}/${encodeURIComponent(providerPostId)}/insights?${q(a, {
        metric: "views,likes,replies,reposts,quotes",
      })}`,
      { method: "GET" },
    );
    const data = Array.isArray(raw?.["data"]) ? raw["data"] : [];
    const by = (name: string) => {
      const row = data.map(asRecord).find((r) => r["name"] === name);
      const values = Array.isArray(row?.["values"]) ? row["values"] : [];
      return asNumber(asRecord(values[0])["value"]);
    };
    return {
      impressions: by("views"),
      clicks: 0,
      likes: by("likes"),
      comments: by("replies"),
      shares: by("reposts") + by("quotes"),
    };
  },
});
