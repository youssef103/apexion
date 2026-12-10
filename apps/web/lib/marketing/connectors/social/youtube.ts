import "server-only";
import { safeFetchBytes } from "@/lib/marketing/social/safe-fetch";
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

export type YouTubePrivacy = "private" | "unlisted" | "public";

/** Uploads default to private; operators opt in via YOUTUBE_DEFAULT_PRIVACY. */
export function youtubePrivacy(value = process.env["YOUTUBE_DEFAULT_PRIVACY"]): YouTubePrivacy {
  return value === "public" || value === "unlisted" ? value : "private";
}

export function youtubeTitle(content: string): string {
  const firstLine = content.split("\n").find((line) => line.trim()) ?? "Untitled";
  // Titles reject angle brackets and are capped at 100 characters.
  return firstLine.replace(/[<>]/g, "").trim().slice(0, 100) || "Untitled";
}

async function readVideo(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("That YouTube video URL isn't valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("YouTube uploads need an https video URL.");
  }
  // SSRF-safe: validated, address-pinned and size-capped.
  const { bytes, contentType } = await safeFetchBytes(url, {
    maxBytes: MAX_VIDEO_BYTES,
    timeoutMs: 60_000,
  });
  if (bytes.byteLength === 0) throw new Error("That video is empty.");
  return { bytes, contentType: contentType.startsWith("video/") ? contentType.split(";")[0]! : "video/mp4" };
}

export const createYouTubeSocialConnector: SocialConnectorFactory = (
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
          supportsSchedule: true,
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
    // Resumable upload: metadata first, then the bytes to the session URI.
    const session = await fetch(
      `${UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`,
      {
        method: "POST",
        headers: {
          ...headers(auth),
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(video.bytes.byteLength),
          "X-Upload-Content-Type": video.contentType,
        },
        body: JSON.stringify({
          snippet: { title: youtubeTitle(content), description: content.slice(0, 5000) },
          status: { privacyStatus: youtubePrivacy(), selfDeclaredMadeForKids: false },
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!session.ok) {
      throw new Error(`YouTube request failed (${session.status}).`);
    }
    const location = session.headers.get("location");
    if (!location) throw new Error("YouTube didn't return an upload session.");
    const uploadUrl = new URL(location);
    if (uploadUrl.hostname !== "www.googleapis.com" && !uploadUrl.hostname.endsWith(".googleapis.com")) {
      throw new Error("YouTube returned an unexpected upload address.");
    }
    const uploaded = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        ...headers(auth),
        "Content-Type": video.contentType,
        "Content-Length": String(video.bytes.byteLength),
      },
      body: video.bytes as unknown as BodyInit,
      signal: AbortSignal.timeout(300_000),
    });
    const text = await uploaded.text();
    if (!uploaded.ok) throw new Error(`YouTube upload failed (${uploaded.status}).`);
    let raw: Record<string, unknown> = {};
    try {
      raw = asRecord(JSON.parse(text) as unknown);
    } catch {
      throw new Error("YouTube returned an unreadable response.");
    }
    return {
      simulated: false,
      providerPostId: asString(raw["id"]),
      scheduled: false,
      raw,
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
