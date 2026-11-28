import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://www.googleapis.com/youtube/v3";
const UPLOAD_BASE = "https://www.googleapis.com/upload/youtube/v3";
const MAX_VIDEO_BYTES = 64 * 1024 * 1024;

function headers(auth: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${auth.accessToken}` };
}

async function readVideo(url: string): Promise<Blob> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("That YouTube video URL isn't valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("YouTube uploads need an https video URL.");
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`The video URL responded with ${response.status}.`);
  }
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_VIDEO_BYTES) {
    throw new Error("That video is too large for a YouTube upload.");
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_VIDEO_BYTES) {
    throw new Error("That video is too large for a YouTube upload.");
  }
  return new Blob([bytes], { type: "video/mp4" });
}

export const createYouTubeSocialConnector: SocialConnectorFactory = (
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
      "YouTube",
      `${BASE}/channels?part=snippet&mine=true`,
      { method: "GET", headers: headers(auth) },
    );
    const items = Array.isArray(raw?.["items"]) ? raw["items"] : [];
    return items.map((item) => {
      const record = asRecord(item);
      const snippet = asRecord(record["snippet"]);
      return {
        externalId: asString(record["id"]) ?? "",
        name: asString(snippet["title"]) ?? "YouTube channel",
        capabilities: {
          supportsSchedule: false,
          supportsMedia: true,
          supportsInsights: false,
        },
        raw: record,
      };
    });
  },

  async publishPost({ content, mediaUrls, scheduledAt }) {
    if (scheduledAt) {
      throw new Error("This YouTube connector can't schedule uploads.");
    }
    const videoUrl = mediaUrls[0];
    if (!videoUrl) {
      throw new Error("YouTube uploads need a hosted video URL.");
    }
    const video = await readVideo(videoUrl);
    const form = new FormData();
    form.append(
      "snippet",
      new Blob(
        [
          JSON.stringify({
            title: content.slice(0, 100),
            description: content,
          }),
        ],
        { type: "application/json" },
      ),
    );
    form.append(
      "status",
      new Blob([JSON.stringify({ privacyStatus: "private" })], {
        type: "application/json",
      }),
    );
    form.append("file", video, "video.mp4");
    const raw = await jsonRequest(
      "YouTube",
      `${UPLOAD_BASE}/videos?part=snippet,status&uploadType=multipart`,
      { method: "POST", headers: headers(auth), body: form },
    );
    return {
      simulated: false,
      providerPostId: asString(raw?.["id"]),
      scheduled: false,
      raw: asRecord(raw),
    };
  },

  async getInsights() {
    return {
      simulated: false,
      impressions: 0,
      clicks: 0,
      spend: 0,
      raw: {
        reason: "YouTube video insights aren't available in this connector.",
      },
    };
  },
});
