import assert from "node:assert/strict";
import test from "node:test";
import {
  abTestIssue,
  analyzeDkim,
  analyzeDmarc,
  analyzeSpf,
  emailBatchCount,
  emailFolderNameKey,
  emailResendBlocker,
  emailSendScheduleSchema,
  emailVersionsToPrune,
  emailWeekdayMask,
  evenVariantWeights,
  EMAIL_AUTOSAVE_VERSION_INTERVAL_MS,
  isoToZonedWallTime,
  isPublicFeedUrl,
  normalizeSendingDomain,
  saveEmailAbTestSchema,
  shouldRecordEmailVersion,
  zonedWallTimeToIso,
} from "./marketing-email-ops.ts";

const content = { name: "N", subject: "S", html: "<p>x</p>", text: null };

test("versions: identical content never records, checkpoints always do", () => {
  const latest = { ...content, createdAt: new Date(0).toISOString() };
  const now = 1_000;
  assert.equal(shouldRecordEmailVersion({ latest: null, next: content, now, checkpoint: false }), true);
  assert.equal(shouldRecordEmailVersion({ latest, next: content, now: 1e12, checkpoint: true }), false);
  const changed = { ...content, html: "<p>y</p>" };
  assert.equal(shouldRecordEmailVersion({ latest, next: changed, now, checkpoint: true }), true);
});

test("versions: autosaves record at most every interval", () => {
  const created = Date.parse("2026-12-10T10:00:00Z");
  const latest = { ...content, createdAt: new Date(created).toISOString() };
  const next = { ...content, subject: "Other" };
  const soon = created + EMAIL_AUTOSAVE_VERSION_INTERVAL_MS - 1;
  const later = created + EMAIL_AUTOSAVE_VERSION_INTERVAL_MS;
  assert.equal(shouldRecordEmailVersion({ latest, next, now: soon, checkpoint: false }), false);
  assert.equal(shouldRecordEmailVersion({ latest, next, now: later, checkpoint: false }), true);
});

test("versions: pruning drops oldest autosaves first and never the newest", () => {
  const versions = [
    { id: "1", number: 1, source: "manual" as const },
    { id: "2", number: 2, source: "autosave" as const },
    { id: "3", number: 3, source: "autosave" as const },
    { id: "4", number: 4, source: "manual" as const },
    { id: "5", number: 5, source: "autosave" as const },
  ];
  assert.deepEqual(emailVersionsToPrune(versions, 5), []);
  assert.deepEqual(emailVersionsToPrune(versions, 3), ["2", "3"]);
  assert.deepEqual(emailVersionsToPrune(versions, 1), ["2", "3", "1", "4"]);
});

test("folder names compare case- and space-insensitively", () => {
  assert.equal(emailFolderNameKey("  Spring   Sale "), emailFolderNameKey("spring sale"));
});

test("batch schedule follows the documented limits", () => {
  const ok = {
    mode: "batch",
    start: "2026-12-14T08:00:00+01:00",
    size: 2000,
    everyHours: 4,
    days: ["MON", "TUE", "WED", "THU", "FRI"],
    window: { start: "08:00", end: "17:00" },
    timezone: "Europe/Stockholm",
  };
  assert.equal(emailSendScheduleSchema.safeParse(ok).success, true);
  for (const bad of [
    { ...ok, size: 0 },
    { ...ok, size: 100_001 },
    { ...ok, everyHours: 169 },
    { ...ok, days: [] },
    { ...ok, days: ["MON", "MON"] },
    { ...ok, window: { start: "17:00", end: "08:00" } },
    { ...ok, window: { start: "8:00", end: "17:00" } },
    { ...ok, timezone: "Mars/Olympus" },
    { ...ok, start: "2026-12-14T08:00:00" },
  ]) {
    assert.equal(emailSendScheduleSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("rss schedule needs a public https feed and a weekday when weekly", () => {
  const ok = {
    mode: "rss",
    feedUrl: "https://blog.example.com/feed.xml",
    frequency: "weekly",
    weekday: "FRI",
    time: "09:00",
    maxItems: 5,
    timezone: "America/New_York",
  };
  assert.equal(emailSendScheduleSchema.safeParse(ok).success, true);
  assert.equal(emailSendScheduleSchema.safeParse({ ...ok, weekday: undefined }).success, false);
  assert.equal(emailSendScheduleSchema.safeParse({ ...ok, maxItems: 21 }).success, false);
  for (const url of [
    "http://blog.example.com/feed",
    "https://localhost/feed",
    "https://127.0.0.1/feed",
    "https://[::1]/feed",
    "https://intranet/feed",
    "https://user:pw@example.com/feed",
    "https://printer.local/feed",
  ]) {
    assert.equal(isPublicFeedUrl(url), false, url);
  }
});

test("smart schedule window is 1-48 hours", () => {
  const ok = { mode: "smart", start: "2026-12-14T08:00:00Z", windowHours: 24, timezone: "UTC" };
  assert.equal(emailSendScheduleSchema.safeParse(ok).success, true);
  assert.equal(emailSendScheduleSchema.safeParse({ ...ok, windowHours: 49 }).success, false);
});

test("batch helpers", () => {
  assert.equal(emailBatchCount(2000, 20_000), 10);
  assert.equal(emailBatchCount(2000, 20_001), 11);
  assert.equal(emailBatchCount(2000, 0), 0);
  assert.equal(emailWeekdayMask(["MON", "FRI"]), 0b10001);
  assert.equal(emailWeekdayMask(["SUN"]), 0b1000000);
});

test("wall-clock times convert in the zone, DST-safe", () => {
  // Winter (UTC+1) and summer (UTC+2) in Stockholm.
  assert.equal(zonedWallTimeToIso("2026-01-15T09:00", "Europe/Stockholm"), "2026-01-15T08:00:00.000Z");
  assert.equal(zonedWallTimeToIso("2026-07-15T09:00", "Europe/Stockholm"), "2026-07-15T07:00:00.000Z");
  // 02:30 does not exist on 29 March 2026 in Stockholm: resolves forward to 03:30 CEST.
  assert.equal(zonedWallTimeToIso("2026-03-29T02:30", "Europe/Stockholm"), "2026-03-29T01:30:00.000Z");
  // 02:30 happens twice on 25 October 2026: the first (CEST) occurrence wins.
  assert.equal(zonedWallTimeToIso("2026-10-25T02:30", "Europe/Stockholm"), "2026-10-25T00:30:00.000Z");
  // New York spring-forward.
  assert.equal(zonedWallTimeToIso("2026-03-08T02:30", "America/New_York"), "2026-03-08T07:30:00.000Z");
  assert.equal(zonedWallTimeToIso("2026-01-15T9:00", "UTC"), null);
  assert.equal(zonedWallTimeToIso("2026-01-15T09:00", "Nowhere/Zone"), null);
  assert.equal(isoToZonedWallTime("2026-07-15T07:00:00.000Z", "Europe/Stockholm"), "2026-07-15T09:00");
});

test("A/B rules: 2-3 variants labelled in order, weights sum to 100%", () => {
  const settings = { testPercent: 20, windowHours: 4, metric: "clicks" as const };
  const two = [
    { label: "A", weightBp: 5000 },
    { label: "B", weightBp: 5000 },
  ];
  assert.equal(abTestIssue(settings, two), null);
  assert.equal(abTestIssue(null, []), null);
  assert.equal(abTestIssue(null, two), "variants_without_test");
  assert.equal(abTestIssue(settings, two.slice(0, 1)), "too_few_variants");
  assert.equal(abTestIssue(settings, [two[0]!, { label: "A", weightBp: 5000 }]), "duplicate_labels");
  assert.equal(abTestIssue(settings, [two[0]!, { label: "C", weightBp: 5000 }]), "label_order");
  assert.equal(abTestIssue(settings, [two[0]!, { label: "B", weightBp: 4000 }]), "weights_sum");
  const parsed = saveEmailAbTestSchema.safeParse({
    id: "11111111-1111-4111-8111-111111111111",
    settings,
    variants: [
      { label: "A", subject: "One", weightBp: 3334 },
      { label: "B", subject: "Two", weightBp: 3333 },
      { label: "C", subject: "Three", weightBp: 3333 },
    ],
  });
  assert.equal(parsed.success, true);
  assert.deepEqual(evenVariantWeights(3), [3334, 3333, 3333]);
  assert.equal(evenVariantWeights(3).reduce((a, b) => a + b, 0), 10_000);
});

test("resend to unopened is gated on a sent Mailchimp campaign after 24 h", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const sent = {
    status: "sent",
    provider: "mailchimp",
    providerCampaignId: "abc",
    sentAt: "2026-12-08T12:00:00Z",
    parentCampaignId: null,
  };
  assert.equal(emailResendBlocker(sent, now), null);
  assert.equal(emailResendBlocker({ ...sent, status: "draft" }, now), "not_sent");
  assert.equal(emailResendBlocker({ ...sent, provider: "brevo" }, now), "provider_unsupported");
  assert.equal(emailResendBlocker({ ...sent, provider: "mailbox" }, now), "provider_unsupported");
  assert.equal(emailResendBlocker({ ...sent, providerCampaignId: null }, now), "no_provider_campaign");
  assert.equal(emailResendBlocker({ ...sent, sentAt: "2026-12-10T00:00:00Z" }, now), "too_early");
  assert.equal(emailResendBlocker({ ...sent, parentCampaignId: "x" }, now), "already_resend");
});

test("sending domains normalise from domains or addresses", () => {
  assert.equal(normalizeSendingDomain("News@Mail.Example.COM"), "mail.example.com");
  assert.equal(normalizeSendingDomain("example.com."), "example.com");
  assert.equal(normalizeSendingDomain("localhost"), null);
  assert.equal(normalizeSendingDomain("http://example.com"), null);
  assert.equal(normalizeSendingDomain("exa mple.com"), null);
});

test("SPF analysis", () => {
  assert.deepEqual(analyzeSpf([["google-site-verification=x"]]), { status: "fail", record: null, issue: "missing" });
  assert.equal(analyzeSpf([["v=spf1 include:_spf.google.com ~all"]]).status, "pass");
  assert.equal(analyzeSpf([["v=spf1 include:a.com", " -all"]]).status, "pass");
  assert.equal(analyzeSpf([["v=spf1 a -all"], ["v=spf1 mx -all"]]).issue, "multiple");
  assert.equal(analyzeSpf([["v=spf1 +all"]]).issue, "allows_all");
  assert.equal(analyzeSpf([["v=spf1 include:a.com"]]).issue, "no_all");
  assert.equal(analyzeSpf([["v=spf1 redirect=_spf.example.com"]]).status, "pass");
  assert.equal(analyzeSpf([["v=spf1 ?all"]]).issue, "neutral_all");
  const many = "v=spf1 " + Array.from({ length: 11 }, (_, i) => `include:s${i}.com`).join(" ") + " -all";
  assert.equal(analyzeSpf([[many]]).issue, "too_many_lookups");
});

test("DMARC analysis", () => {
  assert.equal(analyzeDmarc([]).issue, "missing");
  assert.deepEqual(analyzeDmarc([["v=DMARC1; p=reject; rua=mailto:d@example.com"]]), {
    status: "pass",
    record: "v=DMARC1; p=reject; rua=mailto:d@example.com",
    policy: "reject",
    issue: null,
  });
  assert.equal(analyzeDmarc([["v=DMARC1; p=none"]]).issue, "monitor_only");
  assert.equal(analyzeDmarc([["v=DMARC1; rua=mailto:x@y.z"]]).issue, "no_policy");
  assert.equal(analyzeDmarc([["v=DMARC1; p=none"], ["v=DMARC1; p=reject"]]).issue, "multiple");
});

test("DKIM analysis needs a published key", () => {
  const key = "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA";
  assert.equal(analyzeDkim([{ selector: "s1", records: [] }]).status, "fail");
  assert.equal(analyzeDkim([{ selector: "s1", records: [["v=DKIM1; p="]] }]).status, "fail");
  const found = analyzeDkim([
    { selector: "s1", records: [] },
    { selector: "k2", records: [[key.slice(0, 30), key.slice(30)]] },
  ]);
  assert.equal(found.status, "pass");
  assert.deepEqual(found.found.map((f) => f.selector), ["k2"]);
});
