import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://api.linkedin.com";

function headers(auth: ConnectorAuth): Record<string, string> {
  return {
    Authorization: `Bearer ${auth.accessToken}`,
    "Linkedin-Version": "202605",
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

function organizationUrn(auth: ConnectorAuth, accountId?: string): string {
  const id = accountId ?? auth.accountId ?? "";
  if (/^\d+$/.test(id)) return `urn:li:organization:${id}`;
  return id || "urn:li:organization:0";
}

function nameFromAcl(record: Record<string, unknown>): string {
  const organization = asString(record["organization"]) ?? "";
  const id = organization.split(":").at(-1) ?? "";
  return `LinkedIn organization ${id || "account"}`;
}

export const createLinkedInSocialConnector: SocialConnectorFactory = (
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
      "LinkedIn",
      `${BASE}/rest/organizationAcls?q=roleAssignee`,
      { method: "GET", headers: headers(auth) },
    );
    const elements = Array.isArray(raw?.["elements"]) ? raw["elements"] : [];
    return elements.map((item) => {
      const record = asRecord(item);
      const urn = asString(record["organization"]) ?? "";
      return {
        externalId: urn.split(":").at(-1) ?? "",
        name: nameFromAcl(record),
        capabilities: {
          supportsSchedule: false,
          supportsMedia: true,
          supportsInsights: false,
        },
        raw: record,
      };
    });
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const media = mediaUrls.filter((url) => url.length > 0);
    const shareContent: Record<string, unknown> = {
      shareCommentary: { text: content },
      shareMediaCategory: media.length > 0 ? "IMAGE" : "NONE",
    };
    if (media.length > 0) {
      shareContent["media"] = media.slice(0, 5).map((url) => ({
        status: "READY",
        originalUrl: url,
      }));
    }
    const raw = await jsonRequest("LinkedIn", `${BASE}/rest/posts`, {
      method: "POST",
      headers: headers(auth),
      body: JSON.stringify({
        author: organizationUrn(auth, accountId),
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": shareContent,
        },
        visibility: {
          "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
        },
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
