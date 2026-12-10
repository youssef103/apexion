import "server-only";
import { safeFetchBytes } from "@/lib/marketing/social/safe-fetch";
import {
  asRecord,
  asString,
  jsonRequest,
  type ConnectorAuth,
  type RefreshedTokens,
  type SocialConnector,
  type SocialConnectorFactory,
} from "../types";

const BASE = "https://bsky.social/xrpc";

const PUBLIC_API = "https://public.api.bsky.app/xrpc";
const MAX_GRAPHEMES = 300;

export function graphemeLength(text: string): number {
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  return Array.from(segmenter.segment(text)).length;
}

export type BlueskyFacet = {
  index: { byteStart: number; byteEnd: number };
  features: Record<string, string>[];
};

const URL_RE = /https?:\/\/[^\s<>()\[\]{}"']+[^\s<>()\[\]{}"'.,;:!?]/g;
const MENTION_RE = /(^|\s)@([a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+)/gi;
const TAG_RE = /(^|\s)#([^\s#.,;:!?'"()]{1,64})/gu;

/**
 * Links, mentions and hashtags only render as such with explicit facets whose
 * offsets are UTF-8 byte positions (not UTF-16 indexes).
 */
export async function buildFacets(
  text: string,
  resolveHandle: (handle: string) => Promise<string | null>,
): Promise<BlueskyFacet[]> {
  const encoder = new TextEncoder();
  const byteOffset = (charIndex: number) => encoder.encode(text.slice(0, charIndex)).byteLength;
  const facets: BlueskyFacet[] = [];
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    facets.push({
      index: { byteStart: byteOffset(start), byteEnd: byteOffset(start + match[0].length) },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: match[0] }],
    });
  }
  for (const match of text.matchAll(MENTION_RE)) {
    const handle = match[2]!;
    const start = (match.index ?? 0) + match[1]!.length;
    const did = await resolveHandle(handle.toLowerCase());
    if (!did) continue;
    facets.push({
      index: { byteStart: byteOffset(start), byteEnd: byteOffset(start + handle.length + 1) },
      features: [{ $type: "app.bsky.richtext.facet#mention", did }],
    });
  }
  for (const match of text.matchAll(TAG_RE)) {
    const tag = match[2]!;
    if (/^\d+$/.test(tag)) continue;
    const start = (match.index ?? 0) + match[1]!.length;
    facets.push({
      index: { byteStart: byteOffset(start), byteEnd: byteOffset(start + tag.length + 1) },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag }],
    });
  }
  return facets.sort((x, y) => x.index.byteStart - y.index.byteStart);
}

const pdsCache = new Map<string, string>();

/** Finds the account's own PDS from its DID document; falls back to the default host. */
export async function resolvePds(did: string): Promise<string> {
  const cached = pdsCache.get(did);
  if (cached) return cached;
  let docUrl: string | null = null;
  if (did.startsWith("did:plc:")) docUrl = `https://plc.directory/${encodeURIComponent(did)}`;
  else if (did.startsWith("did:web:")) {
    docUrl = `https://${decodeURIComponent(did.slice(8))}/.well-known/did.json`;
  }
  if (docUrl) {
    try {
      const { bytes } = await safeFetchBytes(docUrl, { maxBytes: 200_000, timeoutMs: 8_000 });
      const doc = asRecord(JSON.parse(new TextDecoder().decode(bytes)) as unknown);
      const services = Array.isArray(doc["service"]) ? doc["service"] : [];
      const pds = services
        .map(asRecord)
        .find((svc) => svc["type"] === "AtprotoPersonalDataServer");
      const endpoint = asString(pds?.["serviceEndpoint"]);
      if (endpoint && endpoint.startsWith("https://")) {
        const base = `${endpoint.replace(/\/+$/, "")}/xrpc`;
        pdsCache.set(did, base);
        return base;
      }
    } catch {
      // fall through to the default host
    }
  }
  return BASE;
}

async function resolveHandleToDid(handle: string): Promise<string | null> {
  try {
    const raw = await jsonRequest(
      "Bluesky",
      `${PUBLIC_API}/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`,
      { method: "GET" },
    );
    return asString(raw?.["did"]);
  } catch {
    return null;
  }
}

const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: true };

export type BlueskySession = {
  accessJwt: string;
  refreshJwt: string;
  did: string;
  handle: string;
};

/** App-password sign-in. The password is exchanged once and never stored. */
export async function createBlueskySession(
  identifier: string,
  appPassword: string,
): Promise<BlueskySession> {
  const raw = await jsonRequest("Bluesky", `${BASE}/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password: appPassword }),
  });
  const accessJwt = asString(raw?.["accessJwt"]);
  const refreshJwt = asString(raw?.["refreshJwt"]);
  const did = asString(raw?.["did"]);
  if (!accessJwt || !refreshJwt || !did) {
    throw new Error("Bluesky didn't accept those details.");
  }
  return { accessJwt, refreshJwt, did, handle: asString(raw?.["handle"]) ?? identifier };
}

export async function refreshBlueskySession(
  refreshJwt: string,
): Promise<RefreshedTokens> {
  const raw = await jsonRequest("Bluesky", `${BASE}/com.atproto.server.refreshSession`, {
    method: "POST",
    headers: { Authorization: `Bearer ${refreshJwt}` },
  });
  const accessToken = asString(raw?.["accessJwt"]);
  if (!accessToken) throw new Error("Bluesky refused to refresh the session.");
  const next = asString(raw?.["refreshJwt"]);
  return { accessToken, ...(next ? { refreshToken: next } : {}), expiresIn: 60 * 90 };
}

function auth(a: ConnectorAuth): Record<string, string> {
  return { Authorization: `Bearer ${a.accessToken}`, "Content-Type": "application/json" };
}

async function uploadImage(a: ConnectorAuth, url: string, base: string) {
  const { bytes, contentType } = await safeFetchBytes(url, { maxBytes: 950_000 });
  const response = await fetch(`${base}/com.atproto.repo.uploadBlob`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${a.accessToken}`,
      "Content-Type": contentType || "image/jpeg",
    },
    body: bytes as unknown as BodyInit,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Bluesky upload failed (${response.status}).`);
  const body = asRecord((await response.json()) as unknown);
  return asRecord(body["blob"]);
}

export const createBlueskySocialConnector: SocialConnectorFactory = (
  a,
): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,

  async listAccounts() {
    const did = a.accountId;
    const raw = await jsonRequest(
      "Bluesky",
      `${BASE}/app.bsky.actor.getProfile?actor=${encodeURIComponent(did ?? "")}`,
      { method: "GET", headers: auth(a) },
    );
    const handle = asString(raw?.["handle"]) ?? did ?? "Bluesky";
    return [{ externalId: did ?? "", name: `@${handle}`, capabilities: CAPS, raw: asRecord(raw) }];
  },

  async publishPost({ accountId, content, mediaUrls }) {
    if (graphemeLength(content) > MAX_GRAPHEMES) {
      throw new Error(`Bluesky posts are limited to ${MAX_GRAPHEMES} characters.`);
    }
    const base = await resolvePds(accountId);
    const record: Record<string, unknown> = {
      $type: "app.bsky.feed.post",
      text: content,
      createdAt: new Date().toISOString(),
    };
    const facets = await buildFacets(content, resolveHandleToDid);
    if (facets.length > 0) record["facets"] = facets;
    const images = [];
    for (const url of mediaUrls.slice(0, 4)) {
      images.push({ alt: "", image: await uploadImage(a, url, base) });
    }
    if (images.length > 0) {
      record["embed"] = { $type: "app.bsky.embed.images", images };
    }
    const raw = await jsonRequest("Bluesky", `${base}/com.atproto.repo.createRecord`, {
      method: "POST",
      headers: auth(a),
      body: JSON.stringify({
        repo: accountId,
        collection: "app.bsky.feed.post",
        record,
      }),
    });
    return {
      simulated: false,
      providerPostId: asString(raw?.["uri"]),
      scheduled: false,
      raw: asRecord(raw),
    };
  },

  async getInsights() {
    return { simulated: false, impressions: 0, clicks: 0, spend: 0, raw: { reason: "Bluesky exposes no account insights." } };
  },

  async fetchPostMetrics({ providerPostId }) {
    const raw = await jsonRequest(
      "Bluesky",
      `${BASE}/app.bsky.feed.getPosts?uris=${encodeURIComponent(providerPostId)}`,
      { method: "GET", headers: auth(a) },
    );
    const post = asRecord((Array.isArray(raw?.["posts"]) ? raw["posts"] : [])[0]);
    const n = (key: string) => (typeof post[key] === "number" ? (post[key] as number) : 0);
    return {
      impressions: 0,
      clicks: 0,
      likes: n("likeCount"),
      comments: n("replyCount"),
      shares: n("repostCount") + n("quoteCount"),
    };
  },
});
