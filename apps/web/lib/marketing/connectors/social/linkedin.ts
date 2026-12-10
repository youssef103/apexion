import "server-only";
import { safeFetchBytes } from "@/lib/marketing/social/safe-fetch";
import {
  asRecord,
  asString,
  jsonRequest,
  jsonRequestWithHeaders,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://api.linkedin.com";
/** Monthly API version (YYYYMM). LinkedIn keeps each for ~12 months; bump with the docs. */
export const LINKEDIN_VERSION = "202611";
/** The Posts API publishes a single image per post here; multi-image needs a different content shape. */
const MAX_IMAGES = 1;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * Posts API `commentary` is "little text": these characters are markup and
 * truncate the post unless escaped. `#` is left alone so hashtags still work.
 */
export function escapeLinkedInText(text: string): string {
  return text.replace(/[\\|{}@[\]()<>*_~]/g, (c) => `\\${c}`);
}

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Linkedin-Version": LINKEDIN_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

export function organizationUrn(auth: ConnectorAuth, accountId?: string): string {
  const id = accountId ?? auth.accountId ?? "";
  if (/^\d+$/.test(id)) return `urn:li:organization:${id}`;
  if (!id.startsWith("urn:li:organization:")) {
    throw new Error("That LinkedIn organization isn't valid.");
  }
  return id;
}

async function organizationName(auth: ConnectorAuth, id: string): Promise<string> {
  try {
    const raw = await jsonRequest(
      "LinkedIn",
      `${BASE}/rest/organizations/${encodeURIComponent(id)}`,
      { method: "GET", headers: headers(auth) },
    );
    return (
      asString(raw?.["localizedName"]) ?? `LinkedIn organization ${id}`
    );
  } catch {
    return `LinkedIn organization ${id}`;
  }
}

/** Uploads one image through the Images API and returns its `urn:li:image:…`. */
async function uploadImage(
  auth: ConnectorAuth,
  owner: string,
  url: string,
): Promise<string> {
  const { bytes, contentType } = await safeFetchBytes(url, {
    maxBytes: MAX_IMAGE_BYTES,
  });
  const init = await jsonRequest(
    "LinkedIn",
    `${BASE}/rest/images?action=initializeUpload`,
    {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({ initializeUploadRequest: { owner } }),
    },
  );
  const value = asRecord(init?.["value"]);
  const uploadUrl = asString(value["uploadUrl"]);
  const image = asString(value["image"]);
  if (!uploadUrl || !image) throw new Error("LinkedIn didn't return an upload URL.");
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": contentType || "application/octet-stream",
    },
    body: bytes as unknown as BodyInit,
    signal: AbortSignal.timeout(30_000),
  });
  if (!put.ok) throw new Error(`LinkedIn image upload failed (${put.status}).`);
  return image;
}

export const createLinkedInSocialConnector: SocialConnectorFactory = (
  auth,
): SocialConnector => ({
  simulated: false,
  capabilities: {
    supportsSchedule: true,
    supportsMedia: true,
    supportsInsights: false,
  },

  async listAccounts() {
    // Only organizations the member can actually post for.
    const raw = await jsonRequest(
      "LinkedIn",
      `${BASE}/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED`,
      { method: "GET", headers: headers(auth) },
    );
    const elements = Array.isArray(raw?.["elements"]) ? raw["elements"] : [];
    const out = [];
    const seen = new Set<string>();
    for (const item of elements) {
      const record = asRecord(item);
      if (record["state"] !== undefined && record["state"] !== "APPROVED") continue;
      if (record["role"] !== undefined && record["role"] !== "ADMINISTRATOR") continue;
      const urn = asString(record["organization"]) ?? "";
      const id = urn.split(":").at(-1) ?? "";
      if (!/^\d+$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      out.push({
        externalId: id,
        name: await organizationName(auth, id),
        capabilities: {
          supportsSchedule: true,
          supportsMedia: true,
          supportsInsights: false,
        },
        raw: record,
      });
    }
    return out;
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const author = organizationUrn(auth, accountId);
    const body: Record<string, unknown> = {
      author,
      commentary: escapeLinkedInText(content),
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    const first = mediaUrls.find((url) => url.length > 0);
    if (first && MAX_IMAGES >= 1) {
      body["content"] = { media: { id: await uploadImage(auth, author, first) } };
    }
    const { headers: responseHeaders, body: responseBody } =
      await jsonRequestWithHeaders("LinkedIn", `${BASE}/rest/posts`, {
        method: "POST",
        headers: headers(auth),
        body: JSON.stringify(body),
      });
    return {
      simulated: false,
      providerPostId:
        responseHeaders.get("x-restli-id") ?? asString(responseBody["id"]),
      scheduled: false,
      raw: responseBody,
    };
  },

  async getInsights() {
    return {
      simulated: false,
      impressions: 0,
      clicks: 0,
      spend: 0,
      raw: {
        reason: "LinkedIn post insights aren't available in this connector.",
      },
    };
  },
});
