import assert from "node:assert/strict";
import test from "node:test";
import { Temporal } from "temporal-polyfill";
import { parseCsv, readImportRows } from "./csv.ts";
import { classifyPublishError } from "./publish-errors.ts";
import { nextQueueSlot } from "./queue.ts";
import { newItemsSince, parseFeed, renderTemplate } from "./rss.ts";
import { parseRecurrence } from "@systemcraft/shared/social-recurrence";
import { parseDbTimestamp } from "./db-time.ts";
import { nextOccurrence } from "./rrule.ts";
import { assertPublicUrl, isPrivateAddress, safeFetchBytes, UnsafeUrlError } from "./safe-fetch.ts";

test("classifyPublishError separates auth, transient, uncertain and fatal failures", () => {
  assert.equal(classifyPublishError(new Error("Meta request failed (401): bad")), "auth");
  assert.equal(classifyPublishError(new Error("X failed (403).")), "auth");
  assert.equal(classifyPublishError(new Error("X failed (429).")), "retry");
  assert.equal(classifyPublishError(new Error("X failed (503).")), "retry");
  assert.equal(classifyPublishError(new Error("X failed (504).")), "uncertain");
  assert.equal(classifyPublishError(new Error("X failed (400): invalid media")), "fatal");
  assert.equal(classifyPublishError(new Error("Instagram posts need an image.")), "fatal");
  // A request that may have reached the network must never be retried.
  assert.equal(classifyPublishError(new Error("The operation was aborted due to timeout")), "uncertain");
  assert.equal(classifyPublishError(new Error("fetch failed")), "uncertain");
  const refused = new Error("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
  assert.equal(classifyPublishError(refused), "retry");
});

test("classifyPublishError reads Meta and TikTok codes from the provider body", () => {
  const meta = (code: number, status = 400) =>
    new Error(`Meta request failed (${status}): {"error":{"message":"x","code":${code}}}`);
  for (const code of [190, 460, 463, 467]) assert.equal(classifyPublishError(meta(code)), "auth", String(code));
  for (const code of [4, 17, 32, 613]) assert.equal(classifyPublishError(meta(code)), "retry", String(code));
  assert.equal(classifyPublishError(meta(100)), "fatal");
  assert.equal(classifyPublishError(new Error('TikTok failed (400): {"error":{"code":"access_token_invalid"}}')), "auth");
  assert.equal(classifyPublishError(new Error('TikTok failed (400): {"error":{"code":"rate_limit_exceeded"}}')), "retry");
  assert.equal(classifyPublishError(new Error('TikTok failed (400): {"error":{"code":"spam_risk_too_many_posts"}}')), "fatal");
});

const at = (iso: string) => Temporal.Instant.from(iso);

test("nextOccurrence keeps wall-clock time across a DST change (Europe/Stockholm)", () => {
  const first = Temporal.ZonedDateTime.from("2026-03-28T09:00:00+01:00[Europe/Stockholm]").toInstant();
  const next = nextOccurrence("FREQ=DAILY", { anchor: first, after: first, timeZone: "Europe/Stockholm" })!;
  const local = next.toZonedDateTimeISO("Europe/Stockholm");
  assert.equal(local.hour, 9);
  assert.equal(local.toString().includes("+02:00"), true);
  // Weekly across the autumn change too: still 09:00 local.
  const weekly = Temporal.ZonedDateTime.from("2026-10-23T09:00:00+02:00[Europe/Stockholm]").toInstant();
  const after = nextOccurrence("FREQ=WEEKLY", { anchor: weekly, after: weekly.add({ hours: 24 * 4 }), timeZone: "Europe/Stockholm" })!;
  assert.equal(after.toZonedDateTimeISO("Europe/Stockholm").hour, 9);
  assert.equal(after.toZonedDateTimeISO("Europe/Stockholm").toString().includes("+01:00"), true);
});

test("nextOccurrence handles weekly BYDAY, interval, UNTIL and invalid rules", () => {
  const mon = at("2026-12-07T08:00:00Z"); // Monday
  const opts = { anchor: mon, after: mon, timeZone: "UTC" };
  assert.equal(nextOccurrence("FREQ=WEEKLY;BYDAY=MO,WE,FR", opts)!.toString(), "2026-12-09T08:00:00Z");
  assert.equal(nextOccurrence("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", opts)!.toString(), "2026-12-21T08:00:00Z");
  assert.equal(nextOccurrence("FREQ=DAILY;UNTIL=20261207T235959Z", opts), null);
  assert.equal(nextOccurrence("FREQ=YEARLY", opts), null);
  assert.equal(nextOccurrence("garbage", opts), null);
  assert.equal(nextOccurrence("FREQ=DAILY;BYSETPOS=1", opts), null);
});

test("nextOccurrence supports COUNT, DAILY BYDAY and a date-only UNTIL in the series timezone", () => {
  const anchor = at("2026-12-07T08:00:00Z");
  // COUNT=3 on a daily rule: occurrences are Dec 7, 8, 9, so nothing is left after Dec 9.
  assert.equal(nextOccurrence("FREQ=DAILY;COUNT=3", { anchor, after: anchor, timeZone: "UTC" })!.toString(), "2026-12-08T08:00:00Z");
  assert.equal(nextOccurrence("FREQ=DAILY;COUNT=3", { anchor, after: at("2026-12-09T08:00:00Z"), timeZone: "UTC" }), null);
  // Weekdays only: Friday -> Monday.
  const fri = at("2026-12-11T08:00:00Z");
  assert.equal(nextOccurrence("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR", { anchor: fri, after: fri, timeZone: "UTC" })!.toString(), "2026-12-14T08:00:00Z");
  // UNTIL without Z is wall-clock in the series zone: Dec 8 end of day in Tokyo still allows 09:00 JST Dec 8.
  const tokyo = Temporal.ZonedDateTime.from("2026-12-07T09:00:00+09:00[Asia/Tokyo]").toInstant();
  const dec8 = nextOccurrence("FREQ=DAILY;UNTIL=20261208", { anchor: tokyo, after: tokyo, timeZone: "Asia/Tokyo" })!;
  assert.equal(dec8.toString(), "2026-12-08T00:00:00Z");
  assert.equal(nextOccurrence("FREQ=DAILY;UNTIL=20261208", { anchor: tokyo, after: dec8, timeZone: "Asia/Tokyo" }), null);
});

test("nextOccurrence supports MONTHLY ordinals and does not drift after a short month", () => {
  const first = at("2026-12-07T08:00:00Z"); // first Monday of December
  const firstMonday = nextOccurrence("FREQ=MONTHLY;BYDAY=1MO", { anchor: first, after: first, timeZone: "UTC" })!;
  assert.equal(firstMonday.toString(), "2027-01-04T08:00:00Z");
  const lastFriday = nextOccurrence("FREQ=MONTHLY;BYDAY=-1FR", { anchor: first, after: first, timeZone: "UTC" })!;
  assert.equal(lastFriday.toString(), "2026-12-25T08:00:00Z");
  // "The 31st": Jan 31 -> Feb 28 (clamped) -> Mar 31 (back on the 31st, no drift).
  const jan31 = at("2027-01-31T10:00:00Z");
  const feb = nextOccurrence("FREQ=MONTHLY", { anchor: jan31, after: jan31, timeZone: "UTC" })!;
  assert.equal(feb.toString(), "2027-02-28T10:00:00Z");
  assert.equal(nextOccurrence("FREQ=MONTHLY", { anchor: jan31, after: feb, timeZone: "UTC" })!.toString(), "2027-03-31T10:00:00Z");
});

test("parseRecurrence rejects what the scheduler can't honour", () => {
  for (const bad of ["FREQ=YEARLY", "FREQ=WEEKLY;BYMONTH=1", "FREQ=WEEKLY;BYDAY=1MO", "FREQ=DAILY;COUNT=3;UNTIL=20261231", "FREQ=DAILY;INTERVAL=0", "FREQ=DAILY;COUNT=99999", "FREQ=MONTHLY;BYDAY=6MO", "FREQ=DAILY;UNTIL=soon"]) {
    assert.equal(parseRecurrence(bad).ok, false, bad);
  }
  for (const good of ["FREQ=DAILY", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE", "FREQ=MONTHLY;BYDAY=1MO;COUNT=6", "FREQ=DAILY;UNTIL=20261231T235959Z"]) {
    assert.equal(parseRecurrence(good).ok, true, good);
  }
});

test("parseDbTimestamp reads Postgres timestamptz text", () => {
  assert.equal(parseDbTimestamp("2026-12-09 10:00:00+00").toString(), "2026-12-09T10:00:00Z");
  assert.equal(parseDbTimestamp("2026-12-09 10:00:00.123456+05:30").toString(), "2026-12-09T04:30:00.123456Z");
  assert.equal(parseDbTimestamp("2026-12-09 10:00:00+02").toString(), "2026-12-09T08:00:00Z");
});

test("nextQueueSlot picks the earliest free slot and skips taken ones", () => {
  const now = Temporal.Instant.from("2026-12-09T10:00:00Z"); // Wednesday
  const slots = [{ weekday: 3, minuteOfDay: 9 * 60 }, { weekday: 5, minuteOfDay: 9 * 60 }];
  assert.equal(nextQueueSlot(slots, [], now, "UTC")!.toString(), "2026-12-11T09:00:00Z");
  assert.equal(
    nextQueueSlot(slots, ["2026-12-11T09:00:00Z"], now, "UTC")!.toString(),
    "2026-12-16T09:00:00Z",
  );
  assert.equal(nextQueueSlot([], [], now, "UTC"), null);
});

test("parseFeed reads RSS and Atom and newItemsSince respects the marker", () => {
  const rss = `<rss><channel>
    <item><title>B &amp; C</title><link>https://x.test/b</link><guid>b</guid></item>
    <item><title><![CDATA[A]]></title><link>https://x.test/a</link><guid>a</guid></item></channel></rss>`;
  const items = parseFeed(rss);
  assert.deepEqual(items.map((i) => i.guid), ["b", "a"]);
  assert.equal(items[0]!.title, "B & C");
  assert.deepEqual(newItemsSince(items, "a").map((i) => i.guid), ["b"]);
  assert.equal(newItemsSince(items, null).length, 1);
  const atom = `<feed><entry><title>T</title><link href="https://x.test/t"/><id>t1</id></entry></feed>`;
  assert.equal(parseFeed(atom)[0]!.link, "https://x.test/t");
  assert.equal(renderTemplate("{{title}} {{link}}", items[0]!, 12).length <= 12, true);
});

test("parseFeed decodes numeric entities once, keeps CDATA literal and strips escaped HTML", () => {
  const xml = `<rss><channel><item>
    <title>Caf&#233; &#x1F600; &amp;amp; more</title><link>https://x.test/1</link><guid>1</guid>
    <description>&lt;p&gt;Hello &lt;b&gt;world&lt;/b&gt; &amp;amp; friends&lt;/p&gt;</description></item>
    <item><title><![CDATA[Fish &amp; Chips]]></title><link>https://x.test/2</link><guid>2</guid>
    <description><![CDATA[<p>Hi <a href="https://x.test">there</a> &amp; bye</p>]]></description></item></channel></rss>`;
  const [one, two] = parseFeed(xml);
  assert.equal(one!.title, "Café 😀 &amp; more"); // "&amp;amp;" is the literal text "&amp;", not "&"
  assert.equal(one!.summary, "Hello world & friends");
  assert.equal(two!.title, "Fish &amp; Chips"); // CDATA is taken verbatim
  assert.equal(two!.summary, "Hi there & bye");
});

test("parseFeed uses the Atom alternate link and finds media for image-only networks", () => {
  const atom = `<feed><entry><title>T</title>
    <link rel="self" href="https://x.test/feed/self"/><link rel="alternate" href="https://x.test/post"/>
    <id>t1</id><media:thumbnail url="https://cdn.test/a.jpg"/></entry></feed>`;
  const [entry] = parseFeed(atom);
  assert.equal(entry!.link, "https://x.test/post");
  assert.equal(entry!.image, "https://cdn.test/a.jpg");
  const rss = `<rss><channel><item><title>P</title><link>https://x.test/p</link><guid>p</guid>
    <enclosure url="https://cdn.test/p.png" type="image/png" length="1"/></item>
    <item><title>Q</title><link>https://x.test/q</link><guid>q</guid><enclosure url="http://cdn.test/q.png" type="image/png"/></item>
    <item><title>R</title><link>https://x.test/r</link><guid>r</guid></item></channel></rss>`;
  const [p, q, r] = parseFeed(rss);
  assert.equal(p!.image, "https://cdn.test/p.png");
  assert.equal(q!.image, null); // not https
  assert.equal(r!.image, null);
});

test("renderTemplate treats $ sequences in titles literally", () => {
  const item = { guid: "g", title: "Save $& and $$ now", link: "https://x.test", summary: "", image: null };
  assert.equal(renderTemplate("{{title}} {{link}}", item, 100), "Save $& and $$ now https://x.test");
});

test("parseCsv and readImportRows validate headers, dates and quoting", () => {
  const parsed = parseCsv('content,platform\r\n"Hello, ""world""",bluesky\r\n');
  assert.equal(parsed.rows[0]![0], 'Hello, "world"');
  const now = new Date("2026-12-09T00:00:00Z");
  const ok = readImportRows("content,platform,scheduled_at\nHi,bluesky,2026-12-10T09:00:00Z", { now });
  assert.equal(ok.candidates[0]!.error, null);
  const past = readImportRows("content,platform,scheduled_at\nHi,bluesky,2020-01-01", { now });
  assert.match(past.candidates[0]!.error ?? "", /past/);
  const missing = readImportRows("content\nHi", { now });
  assert.match(missing.headerError ?? "", /platform/);
  const bad = readImportRows("content,platform,scheduled_at\nHi,bluesky,nope", { now });
  assert.match(bad.candidates[0]!.error ?? "", /valid date/);
});

test("readImportRows reads local scheduled_at in the workspace timezone", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  const row = (value: string, timeZone: string) =>
    readImportRows(`content,platform,scheduled_at\nHi,bluesky,${value}`, { now, timeZone }).candidates[0]!;
  assert.equal(row("2026-12-10 09:00", "Asia/Tokyo").scheduledAt, "2026-12-10T00:00:00Z");
  assert.equal(row("2026-12-10T09:00", "America/New_York").scheduledAt, "2026-12-10T14:00:00Z");
  assert.equal(row("2026-12-10", "Asia/Tokyo").scheduledAt, "2026-12-09T15:00:00Z");
  // An explicit offset or Z is exact, whatever the workspace zone is.
  assert.equal(row("2026-12-10T09:00:00+01:00", "Asia/Tokyo").scheduledAt, "2026-12-10T08:00:00Z");
  assert.equal(row("2026-12-10T09:00:00+0100", "Asia/Tokyo").scheduledAt, "2026-12-10T08:00:00Z");
  assert.equal(row("2026-12-10T09:00:00Z", "Asia/Tokyo").scheduledAt, "2026-12-10T09:00:00Z");
});

test("readImportRows validates media links", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  const run = (media: string) =>
    readImportRows(`content,platform,media_urls\nHi,bluesky,"${media}"`, { now }).candidates[0]!;
  assert.equal(run("https://cdn.test/a.jpg | https://cdn.test/b.jpg").error, null);
  assert.equal(run("https://cdn.test/a.jpg | https://cdn.test/b.jpg").mediaUrls.length, 2);
  assert.match(run("http://cdn.test/a.jpg").error ?? "", /https/);
  assert.match(run("javascript:alert(1)").error ?? "", /https/);
  assert.match(run(Array.from({ length: 11 }, (_, i) => `https://cdn.test/${i}.jpg`).join(" ")).error ?? "", /at most 10/);
});

test("isPrivateAddress and assertPublicUrl block internal targets", async () => {
  for (const a of ["127.0.0.1", "10.1.2.3", "192.168.0.5", "172.16.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateAddress(a), true, a);
  }
  assert.equal(isPrivateAddress("93.184.216.34"), false);
  const publicResolver = async () => ["93.184.216.34"];
  const privateResolver = async () => ["10.0.0.9"];
  await assert.rejects(assertPublicUrl("http://localhost/x", publicResolver), UnsafeUrlError);
  await assert.rejects(assertPublicUrl("file:///etc/passwd", publicResolver), UnsafeUrlError);
  await assert.rejects(assertPublicUrl("https://user:pw@example.com", publicResolver), UnsafeUrlError);
  await assert.rejects(assertPublicUrl("https://evil.example/", privateResolver), UnsafeUrlError);
  await assert.doesNotReject(assertPublicUrl("https://example.com/feed", publicResolver));
});

test("safeFetchBytes re-validates redirects and enforces the size cap", async () => {
  const resolver = async (host: string) => (host === "internal.example" ? ["10.0.0.1"] : ["93.184.216.34"]);
  const redirectToInternal: typeof fetch = async () =>
    new Response(null, { status: 302, headers: { location: "http://internal.example/secret" } });
  await assert.rejects(
    safeFetchBytes("https://ok.example/a", { resolver, fetchImpl: redirectToInternal }),
    UnsafeUrlError,
  );
  const big: typeof fetch = async () => new Response(new Uint8Array(2000));
  await assert.rejects(safeFetchBytes("https://ok.example/a", { resolver, fetchImpl: big, maxBytes: 1000 }), /too large/);
  const fine: typeof fetch = async () => new Response("hello");
  const out = await safeFetchBytes("https://ok.example/a", { resolver, fetchImpl: fine });
  assert.equal(new TextDecoder().decode(out.bytes), "hello");
});
