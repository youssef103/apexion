import "server-only";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: false };

function h(a: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${a.accessToken}`, "Content-Type": "application/json" };
}

async function listAllAccounts(a: ConnectorAuth): Promise<string[]> {
  const names: string[] = [];
  let pageToken = "";
  do {
    const page = await jsonRequest(
      "Google Business Profile",
      `https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      { method: "GET", headers: h(a) },
    );
    for (const item of Array.isArray(page?.["accounts"]) ? page["accounts"] : []) {
      const name = asString(asRecord(item)["name"]);
      if (name) names.push(name);
    }
    pageToken = asString(page?.["nextPageToken"]) ?? "";
  } while (pageToken);
  return names;
}

/** Google Business Profile local posts. Account id is `accounts/X/locations/Y`. */
export const createGbpSocialConnector: SocialConnectorFactory = (
  a,
): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,

  async listAccounts() {
    const out = [];
    for (const accountName of await listAllAccounts(a)) {
      let pageToken = "";
      do {
        const locations = await jsonRequest(
          "Google Business Profile",
          `https://mybusinessbusinessinformation.googleapis.com/v1/${accountName}/locations?readMask=name,title,languageCode&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
          { method: "GET", headers: h(a) },
        );
        for (const loc of Array.isArray(locations?.["locations"]) ? locations["locations"] : []) {
          const r = asRecord(loc);
          const name = asString(r["name"]);
          if (!name) continue;
          out.push({
            externalId: `${accountName}/${name}`,
            name: asString(r["title"]) ?? "Business location",
            capabilities: CAPS,
            raw: r,
          });
        }
        pageToken = asString(locations?.["nextPageToken"]) ?? "";
      } while (pageToken);
    }
    return out;
  },

  async publishPost({ accountId, content, mediaUrls }) {
    const image = mediaUrls[0];
    const raw = await jsonRequest(
      "Google Business Profile",
      `https://mybusiness.googleapis.com/v4/${accountId}/localPosts`,
      {
        method: "POST",
        headers: h(a),
        body: JSON.stringify({
          languageCode: await locationLanguage(a, accountId),
          summary: content,
          topicType: "STANDARD",
          ...(image ? { media: [{ mediaFormat: "PHOTO", sourceUrl: image }] } : {}),
        }),
      },
    );
    return {
      simulated: false,
      providerPostId: asString(raw?.["name"]),
      scheduled: false,
      raw: asRecord(raw),
    };
  },

  async getInsights() {
    return { simulated: false, impressions: 0, clicks: 0, spend: 0, raw: { reason: "Business Profile post insights aren't available." } };
  },
});

/** Posts must carry the location's own language; fall back to en-US if it can't be read. */
export async function locationLanguage(a: ConnectorAuth, accountId: string): Promise<string> {
  const location = accountId.split("/").slice(-2).join("/");
  try {
    const raw = await jsonRequest(
      "Google Business Profile",
      `https://mybusinessbusinessinformation.googleapis.com/v1/${location}?readMask=languageCode`,
      { method: "GET", headers: h(a) },
    );
    return asString(raw?.["languageCode"]) ?? "en-US";
  } catch {
    return "en-US";
  }
}
