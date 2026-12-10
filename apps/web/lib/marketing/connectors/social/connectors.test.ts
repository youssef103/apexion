import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { UnsafeUrlError } from "@/lib/marketing/social/safe-fetch";
import { buildFacets, graphemeLength } from "./bluesky.ts";
import { containerPolling } from "./container.ts";
import { createInstagramSocialConnector, metricValue } from "./instagram.ts";
import { createLinkedInSocialConnector, escapeLinkedInText, LINKEDIN_VERSION, organizationUrn } from "./linkedin.ts";
import { createMetaSocialConnector } from "./meta.ts";
import { readPinterestMetrics } from "./pinterest.ts";
import { createThreadsSocialConnector } from "./threads.ts";
import { createTikTokSocialConnector, pickPrivacyLevel, tiktokPolling } from "./tiktok.ts";
import { createYouTubeSocialConnector, youtubePrivacy, youtubeTitle } from "./youtube.ts";
import { createGbpSocialConnector } from "./gbp.ts";

type Call = { url: string; init: RequestInit };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Replaces global fetch; each handler gets the call and returns a Response. */
function mockFetch(handler: (call: Call, index: number) => Response | Promise<Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: String(input), init };
    calls.push(call);
    return handler(call, calls.length - 1);
  }) as typeof fetch;
  return calls;
}
const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, ...init });
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- provider payloads are asserted field by field
const bodyOf = (call: Call) => JSON.parse(String(call.init.body)) as Record<string, any>;
const form = (call: Call) => Object.fromEntries(new URLSearchParams(String(call.init.body)));

containerPolling.intervalMs = 0;
tiktokPolling.intervalMs = 0;

// ---------------------------------------------------------------- LinkedIn
test("LinkedIn publishes a Posts API text post and reads the id from x-restli-id", async () => {
  const calls = mockFetch(() => new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:123" } }));
  const result = await createLinkedInSocialConnector({ accessToken: "tok" }).publishPost({
    accountId: "5515715",
    content: "Hello (world) #launch @team",
    mediaUrls: [],
  });
  assert.equal(result.providerPostId, "urn:li:share:123");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "https://api.linkedin.com/rest/posts");
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers["Linkedin-Version"], LINKEDIN_VERSION);
  assert.match(LINKEDIN_VERSION, /^\d{6}$/);
  assert.equal(headers["X-Restli-Protocol-Version"], "2.0.0");
  const body = bodyOf(calls[0]!);
  assert.equal(body.author, "urn:li:organization:5515715");
  assert.equal(body.lifecycleState, "PUBLISHED");
  assert.equal(body.visibility, "PUBLIC");
  assert.equal(body.distribution.feedDistribution, "MAIN_FEED");
  assert.equal(body.commentary, "Hello \\(world\\) #launch \\@team");
  assert.equal(body.specificContent, undefined);
  assert.equal(body.content, undefined);
});

test("LinkedIn text escaping and URN validation", () => {
  assert.equal(escapeLinkedInText("a_b*c~d|e{f}[g]<h>"), "a\\_b\\*c\\~d\\|e\\{f\\}\\[g\\]\\<h\\>");
  assert.throws(() => organizationUrn({ accessToken: "t" }, "urn:li:person:1"), /isn't valid/);
  assert.throws(() => organizationUrn({ accessToken: "t" }, ""), /isn't valid/);
});

test("LinkedIn lists only approved administrator organizations with their real names", async () => {
  const calls = mockFetch((call) => {
    if (call.url.includes("organizationAcls")) {
      return json({
        elements: [
          { organization: "urn:li:organization:11", role: "ADMINISTRATOR", state: "APPROVED" },
          { organization: "urn:li:organization:12", role: "ADMINISTRATOR", state: "REQUESTED" },
          { organization: "urn:li:organization:13", role: "ANALYST", state: "APPROVED" },
          { organization: "urn:li:organization:11", role: "ADMINISTRATOR", state: "APPROVED" },
        ],
      });
    }
    return json({ localizedName: "Acme Inc" });
  });
  const accounts = await createLinkedInSocialConnector({ accessToken: "t" }).listAccounts();
  assert.deepEqual(accounts.map((a) => [a.externalId, a.name]), [["11", "Acme Inc"]]);
  assert.match(calls[0]!.url, /role=ADMINISTRATOR&state=APPROVED/);
});

// ------------------------------------------------------------------ TikTok
test("TikTok queries creator privacy, inits PULL_FROM_URL and polls status", async () => {
  const statuses = ["PROCESSING_DOWNLOAD", "PUBLISH_COMPLETE"];
  const calls = mockFetch((call) => {
    if (call.url.endsWith("/post/publish/creator_info/query/")) {
      return json({ data: { privacy_level_options: ["SELF_ONLY", "MUTUAL_FOLLOW_FRIENDS"] } });
    }
    if (call.url.endsWith("/post/publish/video/init/")) return json({ data: { publish_id: "p1" } });
    if (call.url.endsWith("/post/publish/status/fetch/")) {
      const status = statuses.shift()!;
      return json({ data: { status, publicaly_available_post_id: status === "PUBLISH_COMPLETE" ? [777] : [] } });
    }
    return json({}, { status: 404 });
  });
  const result = await createTikTokSocialConnector({ accessToken: "t" }).publishPost({
    accountId: "o",
    content: "x".repeat(3000),
    mediaUrls: ["https://cdn.example.com/v.mp4"],
  });
  assert.equal(result.providerPostId, "777");
  const init = bodyOf(calls.find((c) => c.url.endsWith("/video/init/"))!);
  assert.equal(init.source_info.source, "PULL_FROM_URL");
  assert.equal(init.source_info.video_url, "https://cdn.example.com/v.mp4");
  assert.equal(init.post_info.privacy_level, "MUTUAL_FOLLOW_FRIENDS");
  assert.equal(init.post_info.title.length, 2200);
  assert.equal(calls.filter((c) => c.url.endsWith("/status/fetch/")).length, 2);
  assert.ok(!calls.some((c) => c.url.endsWith("/video/publish/")), "legacy endpoint is gone");
});

test("TikTok surfaces a FAILED publish and picks the most public allowed privacy", async () => {
  mockFetch((call) => {
    if (call.url.includes("creator_info")) return json({ data: { privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] } });
    if (call.url.includes("video/init")) return json({ data: { publish_id: "p2" } });
    return json({ data: { status: "FAILED", fail_reason: "file_format_check_failed" } });
  });
  await assert.rejects(
    createTikTokSocialConnector({ accessToken: "t" }).publishPost({ accountId: "o", content: "c", mediaUrls: ["https://cdn.example.com/v.mp4"] }),
    /file_format_check_failed/,
  );
  assert.equal(pickPrivacyLevel(["SELF_ONLY", "PUBLIC_TO_EVERYONE"]), "PUBLIC_TO_EVERYONE");
  assert.throws(() => pickPrivacyLevel([]), /no privacy option/);
});

// ----------------------------------------------------------------- YouTube
test("YouTube privacy defaults to private and titles are sanitised", () => {
  assert.equal(youtubePrivacy(undefined), "private");
  assert.equal(youtubePrivacy("public"), "public");
  assert.equal(youtubePrivacy("unlisted"), "unlisted");
  assert.equal(youtubePrivacy("bogus"), "private");
  assert.equal(youtubeTitle("\n  <b>Big launch</b>\nmore"), "bBig launch/b");
  assert.equal(youtubeTitle("x".repeat(300)).length, 100);
});

test("YouTube never fetches an internal video URL (SSRF) and truthfully reports no insights", async () => {
  const calls = mockFetch(() => json({}));
  const connector = createYouTubeSocialConnector({ accessToken: "t" });
  await assert.rejects(
    connector.publishPost({ accountId: "c", content: "t", mediaUrls: ["https://169.254.169.254/latest/meta-data"] }),
    UnsafeUrlError,
  );
  await assert.rejects(
    connector.publishPost({ accountId: "c", content: "t", mediaUrls: ["https://[::ffff:10.0.0.1]/v.mp4"] }),
    UnsafeUrlError,
  );
  assert.equal(calls.length, 0);
  assert.equal(connector.capabilities.supportsInsights, false);
});

// -------------------------------------------------------- Instagram / Meta
test("Instagram waits for the container to be FINISHED before media_publish", async () => {
  const statuses = ["IN_PROGRESS", "FINISHED"];
  const calls = mockFetch((call) => {
    if (call.url.endsWith("/ig1/media")) return json({ id: "c1" });
    if (call.url.includes("/c1?")) return json({ status_code: statuses.shift() });
    if (call.url.endsWith("/ig1/media_publish")) return json({ id: "m1" });
    return json({}, { status: 404 });
  });
  const result = await createInstagramSocialConnector({ accessToken: "t" }).publishPost({
    accountId: "ig1",
    content: "caption",
    mediaUrls: ["https://cdn.example.com/a.jpg"],
  });
  assert.equal(result.providerPostId, "m1");
  const order = calls.map((c) => new URL(c.url).pathname.split("/").pop());
  assert.deepEqual(order, ["media", "c1", "c1", "media_publish"]);
  assert.equal(form(calls[0]!).caption, "caption");
});

test("Instagram aborts when the container errors", async () => {
  mockFetch((call) => (call.url.endsWith("/media") ? json({ id: "c2" }) : json({ status_code: "ERROR" })));
  await assert.rejects(
    createInstagramSocialConnector({ accessToken: "t" }).publishPost({ accountId: "ig1", content: "c", mediaUrls: ["https://cdn.example.com/a.jpg"] }),
    /couldn't process the media/,
  );
});

test("Instagram media metrics use views/reach/saved and read total_value or values", async () => {
  const calls = mockFetch(() =>
    json({ data: [
      { name: "views", values: [{ value: 90 }] },
      { name: "likes", total_value: { value: 7 } },
      { name: "comments", values: [{ value: 2 }] },
      { name: "shares", values: [{ value: 1 }] },
    ] }),
  );
  const m = await createInstagramSocialConnector({ accessToken: "t" }).fetchPostMetrics!({ accountId: "ig1", providerPostId: "m1" });
  assert.deepEqual(m, { impressions: 90, clicks: 0, likes: 7, comments: 2, shares: 1 });
  assert.match(decodeURIComponent(calls[0]!.url), /metric=views,reach,likes,comments,shares,saved/);
  assert.doesNotMatch(calls[0]!.url, /impressions/);
  assert.equal(metricValue([], "views"), 0);
});

test("Facebook metrics survive a retired insight metric and use media views", async () => {
  mockFetch((call) => {
    if (call.url.includes("/insights")) return json({ error: { message: "bad metric" } }, { status: 400 });
    return json({ reactions: { summary: { total_count: 5 } }, comments: { summary: { total_count: 2 } }, shares: { count: 1 } });
  });
  const m = await createMetaSocialConnector({ accessToken: "t" }).fetchPostMetrics!({ accountId: "p", providerPostId: "p_1" });
  assert.deepEqual(m, { impressions: 0, clicks: 0, likes: 5, comments: 2, shares: 1 });
  const calls = mockFetch(() => json({ data: [] }));
  await createMetaSocialConnector({ accessToken: "t" }).getInsights({ accountId: "p" });
  assert.match(calls[0]!.url, /page_media_view/);
  assert.doesNotMatch(calls[0]!.url, /page_impressions/);
});

// ----------------------------------------------------------------- Threads
test("Threads posts via form body and waits for the container", async () => {
  const calls = mockFetch((call) => {
    if (call.url.endsWith("/t1/threads")) return json({ id: "tc" });
    if (call.url.includes("/tc?")) return json({ status: "FINISHED" });
    if (call.url.endsWith("/t1/threads_publish")) return json({ id: "tp" });
    return json({}, { status: 404 });
  });
  const result = await createThreadsSocialConnector({ accessToken: "t" }).publishPost({ accountId: "t1", content: "hello", mediaUrls: [] });
  assert.equal(result.providerPostId, "tp");
  assert.equal(form(calls[0]!).media_type, "TEXT");
  assert.equal(form(calls[0]!).text, "hello");
  assert.doesNotMatch(calls[0]!.url, /text=/);
});

// ---------------------------------------------------------------- Pinterest
test("Pinterest metrics come from the per-app-type object", () => {
  assert.deepEqual(
    readPinterestMetrics({ ALL: { lifetime_metrics: { IMPRESSION: 100, PIN_CLICK: 4, SAVE: 3 }, daily_metrics: [] } }),
    { impressions: 100, clicks: 4, likes: 0, comments: 0, shares: 3 },
  );
  assert.deepEqual(
    readPinterestMetrics({ ALL: { daily_metrics: [{ metrics: { IMPRESSION: 5, SAVE: 1 } }, { metrics: { IMPRESSION: 6 } }] } }),
    { impressions: 11, clicks: 0, likes: 0, comments: 0, shares: 1 },
  );
  assert.equal(readPinterestMetrics(null).impressions, 0);
});

// ------------------------------------------------------------------ Bluesky
test("Bluesky facets use UTF-8 byte offsets and graphemes are counted properly", async () => {
  const text = "héllo 👋 https://example.com/a?b=1, #tag @alice.test";
  const facets = await buildFacets(text, async (h) => (h === "alice.test" ? "did:plc:alice" : null));
  const bytes = new TextEncoder().encode(text);
  const slice = (f: { index: { byteStart: number; byteEnd: number } }) =>
    new TextDecoder().decode(bytes.slice(f.index.byteStart, f.index.byteEnd));
  assert.deepEqual(facets.map(slice), ["https://example.com/a?b=1", "#tag", "@alice.test"]);
  assert.equal(facets[0]!.features[0]!["$type"], "app.bsky.richtext.facet#link");
  assert.equal(facets[2]!.features[0]!.did, "did:plc:alice");
  assert.equal(graphemeLength("👨‍👩‍👧‍👦a"), 2);
  assert.equal((await buildFacets("@ghost.test", async () => null)).length, 0);
});

// --------------------------------------------------------------------- GBP
test("GBP paginates locations and posts in the location's language", async () => {
  const calls = mockFetch((call) => {
    if (call.url.includes("accountmanagement")) return json({ accounts: [{ name: "accounts/1" }] });
    if (call.url.includes("/locations?") && !call.url.includes("pageToken")) return json({ locations: [{ name: "locations/10", title: "A" }], nextPageToken: "n2" });
    if (call.url.includes("pageToken=n2")) return json({ locations: [{ name: "locations/11", title: "B" }] });
    if (call.url.includes("readMask=languageCode")) return json({ languageCode: "ar" });
    return json({ name: "accounts/1/locations/10/localPosts/9" });
  });
  const gbp = createGbpSocialConnector({ accessToken: "t" });
  const accounts = await gbp.listAccounts();
  assert.deepEqual(accounts.map((a) => a.externalId), ["accounts/1/locations/10", "accounts/1/locations/11"]);
  await gbp.publishPost({ accountId: "accounts/1/locations/10", content: "مرحبا", mediaUrls: [] });
  const post = calls.at(-1)!;
  assert.equal(bodyOf(post).languageCode, "ar");
});
