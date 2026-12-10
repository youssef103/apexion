import assert from "node:assert/strict";
import test from "node:test";
import {
  activateEmailCampaignSchema,
  assignAbCohorts,
  emailDispatchTag,
  emailModeBlocker,
  emailResendSupported,
  isInsideBatchWindow,
  nextBatchSlot,
  nextRssRun,
  pickAbWinner,
  renderRssItemContent,
  smartSendTimes,
  splitByWeights,
  variantEmailContent,
  withPreheader,
  zonedHour,
} from "./marketing-email-dispatch.ts";
import {
  emailVariantInputSchema,
  saveEmailAbTestSchema,
  variantHtmlIssue,
} from "./marketing-email-ops.ts";

const ID = "0190a8e0-0000-7000-8000-000000000001";

const batch = (over: Record<string, unknown> = {}) =>
  ({
    mode: "batch",
    start: "2026-03-27T00:00:00Z",
    size: 100,
    everyHours: 4,
    days: ["MON", "TUE", "WED", "THU", "FRI"],
    window: { start: "08:00", end: "17:00" },
    timezone: "Europe/Stockholm",
    ...over,
  }) as Parameters<typeof nextBatchSlot>[0];

test("channel capabilities: only per-recipient channels run modes; A/B needs variant stats", () => {
  assert.equal(emailModeBlocker("batch", "mailbox"), null);
  assert.equal(emailModeBlocker("smart", "brevo"), null);
  assert.equal(emailModeBlocker("rss", "mailchimp"), "needs_per_recipient");
  assert.equal(emailModeBlocker("ab", "mailbox"), "needs_variant_stats");
  assert.equal(emailModeBlocker("ab", "brevo"), null);
  assert.equal(emailModeBlocker("track", "loops"), null);
  assert.equal(emailResendSupported("mailbox"), false);
  assert.equal(emailResendSupported("brevo"), true);
  assert.equal(emailResendSupported("mailchimp"), true);
  assert.equal(emailResendSupported("loops"), false);
});

test("activation input: exactly one of mailbox or provider, at least one contact", () => {
  const base = { id: ID, audience: { contactIds: [ID] } };
  assert.equal(activateEmailCampaignSchema.safeParse({ ...base, provider: "brevo" }).success, true);
  assert.equal(activateEmailCampaignSchema.safeParse({ ...base, mailboxId: ID }).success, true);
  assert.equal(activateEmailCampaignSchema.safeParse(base).success, false);
  assert.equal(
    activateEmailCampaignSchema.safeParse({ ...base, mailboxId: ID, provider: "brevo" }).success,
    false,
  );
  assert.equal(
    activateEmailCampaignSchema.safeParse({ id: ID, provider: "brevo", audience: { contactIds: [] } }).success,
    false,
  );
});

test("batch slots: weekday mask and window in the schedule's zone", () => {
  // Friday 2026-03-27 18:00 Stockholm (17:00Z, UTC+1): window closed, weekend next -> Monday 08:00.
  const friEvening = Date.parse("2026-03-27T17:00:00Z");
  const slot = nextBatchSlot(batch(), friEvening);
  // DST starts 2026-03-29, so Monday 08:00 Stockholm is 06:00Z.
  assert.equal(new Date(slot ?? 0).toISOString(), "2026-03-30T06:00:00.000Z");
  // Inside the window an instant is its own slot.
  const friNoon = Date.parse("2026-03-27T11:00:00Z");
  assert.equal(nextBatchSlot(batch(), friNoon), friNoon);
  assert.equal(isInsideBatchWindow(batch(), friNoon), true);
  assert.equal(isInsideBatchWindow(batch(), friEvening), false);
  // Before the start, the start (moved into the window) wins.
  const early = nextBatchSlot(batch({ start: "2026-03-31T12:00:00Z" }), friNoon);
  assert.equal(new Date(early ?? 0).toISOString(), "2026-03-31T12:00:00.000Z");
  // No window: the whole allowed day counts.
  const sat = Date.parse("2026-03-28T10:00:00Z");
  const anyTime = nextBatchSlot(batch({ window: undefined, days: ["SAT"] }), sat);
  assert.equal(anyTime, sat);
});

test("batch slots: America/New_York across the November DST change", () => {
  const schedule = batch({
    start: "2026-10-30T00:00:00Z",
    timezone: "America/New_York",
    days: ["SUN", "MON"],
    window: { start: "09:00", end: "10:00" },
  });
  // Sunday 2026-11-01 is the change day (EDT -> EST): 09:00 local is 14:00Z.
  const slot = nextBatchSlot(schedule, Date.parse("2026-10-31T20:00:00Z"));
  assert.equal(new Date(slot ?? 0).toISOString(), "2026-11-01T14:00:00.000Z");
});

test("RSS runs: daily and weekly at the local time, strictly after now", () => {
  const rss = {
    mode: "rss",
    feedUrl: "https://example.com/feed",
    frequency: "daily",
    time: "09:00",
    maxItems: 3,
    skipIfEmpty: true,
    timezone: "UTC",
  } as Parameters<typeof nextRssRun>[0];
  const at9 = Date.parse("2026-12-10T09:00:00Z");
  assert.equal(new Date(nextRssRun(rss, at9 - 1) ?? 0).toISOString(), "2026-12-10T09:00:00.000Z");
  assert.equal(new Date(nextRssRun(rss, at9) ?? 0).toISOString(), "2026-12-11T09:00:00.000Z");
  const weekly = { ...rss, frequency: "weekly", weekday: "MON" } as Parameters<typeof nextRssRun>[0];
  // 2026-12-10 is a Thursday; next Monday is the 14th.
  assert.equal(new Date(nextRssRun(weekly, at9) ?? 0).toISOString(), "2026-12-14T09:00:00.000Z");
});

test("Smart Send: personal best hour above the threshold, cohort hour below it", () => {
  const schedule = {
    mode: "smart",
    start: "2026-12-10T00:00:00Z",
    windowHours: 24,
    timezone: "UTC",
  } as Parameters<typeof smartSendTimes>[0]["schedule"];
  const histogram = (hour: number, n = 5) => Array.from({ length: 24 }, (_, h) => (h === hour ? n : 0));
  const now = Date.parse("2026-12-10T00:00:00Z");
  const input = {
    schedule,
    recipients: [
      { key: "a", histogram: histogram(15) },
      { key: "b", histogram: histogram(7, 1) },
      { key: "c", histogram: null },
    ],
    cohort: histogram(11, 40),
    minDelivered: 1000,
    now,
  };
  const personal = smartSendTimes({ ...input, delivered60d: 5000 });
  assert.equal(zonedHour(personal.get("a") ?? 0, "UTC"), 15);
  // Too little history: cohort hour.
  assert.equal(zonedHour(personal.get("b") ?? 0, "UTC"), 11);
  assert.equal(zonedHour(personal.get("c") ?? 0, "UTC"), 11);
  const small = smartSendTimes({ ...input, delivered60d: 10 });
  assert.equal(zonedHour(small.get("a") ?? 0, "UTC"), 11);
  // A short window picks the closest available hour.
  const short = smartSendTimes({
    ...input,
    schedule: { ...schedule, start: "2026-12-10T12:00:00Z", windowHours: 2 },
    delivered60d: 5000,
  });
  assert.equal(new Date(short.get("a") ?? 0).toISOString(), "2026-12-10T13:00:00.000Z");
});

test("A/B split: deterministic, weighted test cohort and a holdout", () => {
  assert.deepEqual(splitByWeights(10, [5000, 5000]), [5, 5]);
  assert.deepEqual(splitByWeights(10, [7000, 3000]), [7, 3]);
  assert.deepEqual(splitByWeights(3, [3334, 3333, 3333]), [1, 1, 1]);
  assert.deepEqual(splitByWeights(2, [9998, 1, 1]).reduce((a, b) => a + b, 0), 2);
  const keys = Array.from({ length: 100 }, (_, i) => `user${i}@example.com`);
  const variants = [
    { label: "A" as const, weightBp: 5000 },
    { label: "B" as const, weightBp: 5000 },
  ];
  const first = assignAbCohorts({ seed: "c1", keys, settings: { testPercent: 20 }, variants });
  const again = assignAbCohorts({ seed: "c1", keys: [...keys].reverse(), settings: { testPercent: 20 }, variants });
  assert.ok(first && again);
  assert.deepEqual([...first.entries()].sort(), [...again.entries()].sort());
  const values = [...first.values()];
  assert.equal(values.filter((v) => v.cohort === "test").length, 20);
  assert.equal(values.filter((v) => v.cohort === "test" && v.label === "A").length, 10);
  assert.equal(values.filter((v) => v.cohort === "holdout").length, 80);
  assert.equal(assignAbCohorts({ seed: "c1", keys: ["a", "b"], settings: { testPercent: 20 }, variants }), null);
});

test("A/B winner: rate per send on the chosen metric, then the other, then label", () => {
  const stats = [
    { label: "A" as const, sent: 100, opens: 40, clicks: 5 },
    { label: "B" as const, sent: 50, opens: 10, clicks: 4 },
  ];
  assert.equal(pickAbWinner(stats, "clicks"), "B");
  assert.equal(pickAbWinner(stats, "opens"), "A");
  assert.equal(
    pickAbWinner(
      [
        { label: "A", sent: 10, opens: 1, clicks: 1 },
        { label: "B", sent: 10, opens: 1, clicks: 1 },
      ],
      "clicks",
    ),
    "A",
  );
  assert.equal(pickAbWinner([{ label: "A", sent: 0, opens: 0, clicks: 0 }], "clicks"), null);
  assert.equal(emailDispatchTag("c", { label: "B" }), "apx:c:B");
  assert.equal(emailDispatchTag("c", { round: 1 }), "apx:c:r1");
});

test("variant content: subject/preview always, body only when overridden", () => {
  const campaign = { subject: "Main", previewText: "Pre", html: "<p>main</p>", text: "main" };
  assert.deepEqual(
    variantEmailContent(campaign, { subject: "S", previewText: null, html: null, text: null }),
    { subject: "S", previewText: "Pre", html: "<p>main</p>", text: "main" },
  );
  assert.deepEqual(
    variantEmailContent(campaign, { subject: "S", previewText: "P2", html: "<p>own</p>", text: null }),
    { subject: "S", previewText: "P2", html: "<p>own</p>", text: null },
  );
  assert.equal(variantHtmlIssue("   "), "empty");
  assert.equal(variantHtmlIssue("<div><style>p{}</style>&nbsp;</div>"), "no_content");
  assert.equal(variantHtmlIssue("<img src='x'>"), null);
  assert.equal(
    emailVariantInputSchema.safeParse({ label: "A", subject: "x", weightBp: 5000, html: "<p> </p>" }).success,
    false,
  );
  const parsed = saveEmailAbTestSchema.safeParse({
    id: ID,
    settings: { testPercent: 20, windowHours: 4, metric: "clicks" },
    variants: [
      { label: "A", subject: "One", weightBp: 5000 },
      { label: "B", subject: "Two", weightBp: 5000, html: "<p>Hello</p>" },
    ],
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.variants[0]?.html, null);
});

test("preheader and RSS rendering escape content", () => {
  assert.equal(withPreheader("<p>x</p>", null), "<p>x</p>");
  const html = withPreheader("<html><body><p>x</p></body></html>", "Hi <there>");
  assert.match(html, /<body><div style="display:none[^"]*">Hi &lt;there&gt;<\/div><p>x<\/p>/);
  const item = { title: "A <b>post</b>", link: "javascript:alert(1)", summary: "Sum & more", image: null };
  const placed = renderRssItemContent(
    { subject: "New: {{rss.title}}", html: "<h1>{{ rss.title }}</h1><a href=\"{{rss.link}}\">go</a>", text: null },
    item,
  );
  assert.equal(placed.subject, "New: A <b>post</b>");
  assert.equal(placed.html, '<h1>A &lt;b&gt;post&lt;/b&gt;</h1><a href="">go</a>');
  const appended = renderRssItemContent(
    { subject: "Digest", html: "<html><body><p>Hi</p></body></html>", text: "Hi" },
    { ...item, link: "https://example.com/p" },
  );
  assert.match(appended.html, /<p>Hi<\/p><div[^>]*><h2[^>]*><a href="https:\/\/example.com\/p">A &lt;b&gt;/);
  assert.match(appended.text ?? "", /https:\/\/example.com\/p/);
});
