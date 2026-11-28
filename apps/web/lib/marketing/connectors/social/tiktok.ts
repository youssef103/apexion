import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://open.tiktokapis.com/v2";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Content-Type": "application/json",
  };
}

export const createTikTokSocialConnector: SocialConnectorFactory = (
  auth,
): SocialConnector => ({
  simulated: false,
  capabilities: {
    supportsSchedule: false,
    supportsMedia: true,
    supportsInsights: false,
  },

  async listAccounts() {
    const raw = await jsonRequest(
      "TikTok",
      `${BASE}/user/info/?fields=open_id,display_name`,
      {
        method: "GET",
        headers: headers(auth),
      },
    );
    const user = asRecord(raw?.["data"]);
    const openId = asString(user["open_id"]);
    if (!openId) return [];
    return [
      {
        externalId: openId,
        name: asString(user["display_name"]) ?? "TikTok account",
        capabilities: {
          supportsSchedule: false,
          supportsMedia: true,
          supportsInsights: false,
        },
        raw: user,
      },
    ];
  },

  async publishPost({ content, mediaUrls }) {
    const videoUrl = mediaUrls[0];
    if (!videoUrl) {
      throw new Error("TikTok posts need a hosted video URL.");
    }
    const started = await jsonRequest("TikTok", `${BASE}/video/publish/`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        video: { url: videoUrl },
        metadata: {
          title: content.slice(0, 150),
          privacy_level: "PUBLIC_TO_EVERYONE",
        },
      }),
    });
    const data = asRecord(started?.["data"]);
    const publishId = asString(data["publish_id"]);
    if (!publishId) {
      throw new Error("TikTok did not return a publish id.");
    }
    const status = await jsonRequest(
      "TikTok",
      `${BASE}/video/publish/?publish_id=${encodeURIComponent(publishId)}`,
      { method: "GET", headers: headers(auth) },
    );
    return {
      simulated: false,
      providerPostId: publishId,
      scheduled: false,
      raw: { started: asRecord(started), status: asRecord(status) },
    };
  },

  async getInsights() {
    return {
      simulated: false,
      impressions: 0,
      clicks: 0,
      spend: 0,
      raw: {
        reason: "TikTok post insights aren't available in this connector.",
      },
    };
  },
});
