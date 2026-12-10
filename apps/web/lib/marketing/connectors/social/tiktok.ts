import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  sleep,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://open.tiktokapis.com/v2";
/** Caption limit is 2200 UTF-16 code units. */
const TITLE_LIMIT = 2200;
/** Bounded status polling; the queue's retry handles anything still processing. */
export const tiktokPolling = { attempts: 8, intervalMs: 3000 };
const PRIVACY_PREFERENCE = [
  "PUBLIC_TO_EVERYONE",
  "FOLLOWER_OF_CREATOR",
  "MUTUAL_FOLLOW_FRIENDS",
  "SELF_ONLY",
];

export function pickPrivacyLevel(options: unknown): string {
  const allowed = Array.isArray(options) ? options.map(String) : [];
  const chosen = PRIVACY_PREFERENCE.find((level) => allowed.includes(level));
  if (!chosen) throw new Error("TikTok offered no privacy option for this account.");
  return chosen;
}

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
    supportsSchedule: true,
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
          supportsSchedule: true,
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
    // Privacy must be one of the options this creator is currently allowed
    // (unaudited apps are limited to SELF_ONLY).
    const creator = await jsonRequest("TikTok", `${BASE}/post/publish/creator_info/query/`, {
      method: "POST",
      headers: headers(auth),
      body: "{}",
    });
    const privacy = pickPrivacyLevel(asRecord(creator?.["data"])["privacy_level_options"]);
    const started = await jsonRequest("TikTok", `${BASE}/post/publish/video/init/`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        post_info: {
          title: content.slice(0, TITLE_LIMIT),
          privacy_level: privacy,
        },
        source_info: { source: "PULL_FROM_URL", video_url: videoUrl },
      }),
    });
    const publishId = asString(asRecord(started?.["data"])["publish_id"]);
    if (!publishId) {
      throw new Error("TikTok did not return a publish id.");
    }
    let status: Record<string, unknown> = {};
    let state = "";
    for (let attempt = 0; attempt < tiktokPolling.attempts; attempt++) {
      status = asRecord(
        await jsonRequest("TikTok", `${BASE}/post/publish/status/fetch/`, {
          method: "POST",
          headers: headers(auth),
          body: JSON.stringify({ publish_id: publishId }),
        }),
      );
      state = asString(asRecord(status["data"])["status"]) ?? "";
      if (state === "FAILED") {
        const reason = asString(asRecord(status["data"])["fail_reason"]) ?? "unknown";
        throw new Error(`TikTok couldn't publish the video (${reason}).`);
      }
      if (state === "PUBLISH_COMPLETE" || state === "SEND_TO_USER_INBOX") break;
      await sleep(tiktokPolling.intervalMs);
    }
    const ids = asRecord(status["data"])["publicaly_available_post_id"];
    const postId = Array.isArray(ids) && ids.length > 0 ? String(ids[0]) : null;
    return {
      simulated: false,
      providerPostId: postId ?? publishId,
      scheduled: false,
      raw: { started: asRecord(started), status, state },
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
