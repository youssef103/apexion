import assert from "node:assert/strict";
import test from "node:test";
import type { EmailSendSchedule } from "@systemcraft/shared";
import { runEmailDispatchTick } from "./engine.ts";
import type {
  CampaignBundle,
  ChannelMessage,
  ChannelSendResult,
  ClaimedSend,
  DispatchDeps,
  DispatchPatch,
  DispatchRecord,
  DispatchStore,
  FeedItemLike,
  LedgerRow,
  RecipientChannel,
  RssChildInput,
  SendCounts,
  SendOutcome,
  VariantStats,
} from "./types.ts";

/*
 * The tick against an in-memory store that keeps Postgres's claim rules
 * (a row is claimed by one caller at a time, writes need the claim token) and
 * mock channels that only record messages. Nothing is ever sent.
 */

const HOUR = 3_600_000;
const WS = "ws-1";

type Row = LedgerRow & {
  id: string;
  campaignId: string;
  round: number;
  state: "pending" | "held" | "claimed" | "sent" | "failed" | "skipped" | "unknown";
  token: string | null;
  claimedAt: number | null;
  error: string | null;
};

type Dispatch = DispatchRecord & { claimedUntil: number | null; token: string | null };

class MemoryStore implements DispatchStore {
  dispatches: Dispatch[] = [];
  rows: Row[] = [];
  campaigns = new Map<string, CampaignBundle>();
  suppressedIds = new Set<string>();
  rssSeen = new Set<string>();
  providerResends: string[] = [];
  winners = new Map<string, string>();
  campaignErrors = new Map<string, string | null>();
  private seq = 0;

  private readonly clock: () => number;

  constructor(clock: () => number) {
    this.clock = clock;
  }

  id(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  addCampaign(bundle: CampaignBundle): void {
    this.campaigns.set(bundle.campaign.id, bundle);
  }

  addDispatch(dispatch: Partial<Dispatch> & { campaignId: string; mode: string; channel: string }): Dispatch {
    const record: Dispatch = {
      id: this.id("d"),
      workspaceId: WS,
      mailboxId: null,
      phase: "active",
      audience: [],
      state: {},
      nextRunAt: new Date(this.clock()).toISOString(),
      claimToken: "",
      resendState: "none",
      resendDueAt: null,
      lastError: null,
      claimedUntil: null,
      token: null,
      ...dispatch,
    };
    this.dispatches.push(record);
    return record;
  }

  addRows(campaignId: string, rows: LedgerRow[], round = 0): void {
    for (const row of rows) {
      if (this.rows.some((r) => r.campaignId === campaignId && r.round === round && r.email === row.email)) continue;
      this.rows.push({ ...row, id: this.id("s"), campaignId, round, state: row.status, token: null, claimedAt: null, error: null });
    }
  }

  async sweep() {
    let sends = 0;
    for (const row of this.rows) {
      if (row.state === "claimed" && (row.claimedAt ?? 0) < this.clock() - 15 * 60_000) {
        row.state = "unknown";
        row.token = null;
        sends += 1;
      }
    }
    return { sends, resends: [] };
  }

  private claim(filter: (d: Dispatch) => boolean, limit: number, lease: number): DispatchRecord[] {
    const now = this.clock();
    const due = this.dispatches
      .filter((d) => filter(d) && (d.claimedUntil === null || d.claimedUntil < now))
      .slice(0, limit);
    return due.map((d) => {
      d.token = this.id("tok");
      d.claimedUntil = now + lease * 1000;
      return { ...structuredClone(d), claimToken: d.token };
    });
  }

  async claimDispatches(limit: number, lease: number) {
    const now = this.clock();
    return this.claim(
      (d) =>
        ["active", "testing", "waiting", "winner", "resending"].includes(d.phase) &&
        d.nextRunAt !== null &&
        Date.parse(d.nextRunAt) <= now,
      limit,
      lease,
    );
  }

  async claimResends(limit: number, lease: number) {
    const now = this.clock();
    return this.claim(
      (d) => d.resendState === "pending" && d.phase === "done" && !!d.resendDueAt && Date.parse(d.resendDueAt) <= now,
      limit,
      lease,
    );
  }

  async release(dispatch: DispatchRecord, patch: DispatchPatch) {
    const stored = this.dispatches.find((d) => d.id === dispatch.id);
    if (!stored || stored.token !== dispatch.claimToken) return false;
    Object.assign(stored, patch, { token: null, claimedUntil: null });
    return true;
  }

  async markResendRunning(dispatch: DispatchRecord) {
    const stored = this.dispatches.find((d) => d.id === dispatch.id);
    if (!stored || stored.token !== dispatch.claimToken || stored.resendState !== "pending") return false;
    stored.resendState = "running";
    return true;
  }

  async loadCampaign(_ws: string, campaignId: string) {
    const bundle = this.campaigns.get(campaignId);
    return bundle ? structuredClone(bundle) : null;
  }

  async patchCampaign(_ws: string, campaignId: string, patch: { status?: string; lastError?: string | null; sentAt?: string | null }) {
    const bundle = this.campaigns.get(campaignId);
    if (!bundle) return;
    if (patch.status) bundle.campaign.status = patch.status;
    if (patch.sentAt !== undefined) bundle.campaign.sentAt = patch.sentAt;
    if (patch.lastError !== undefined) {
      bundle.campaign.lastError = patch.lastError;
      this.campaignErrors.set(campaignId, patch.lastError);
    }
  }

  async claimSends(campaignId: string, input: { round: number; cohort: string | null; limit: number }) {
    const now = this.clock();
    const token = this.id("st");
    const picked = this.rows
      .filter(
        (r) =>
          r.campaignId === campaignId &&
          r.round === input.round &&
          r.state === "pending" &&
          Date.parse(r.dueAt) <= now &&
          (!input.cohort || r.cohort === input.cohort),
      )
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
      .slice(0, input.limit);
    return picked.map((r): ClaimedSend => {
      r.state = "claimed";
      r.token = token;
      r.claimedAt = now;
      return { id: r.id, contactId: r.contactId, email: r.email, cohort: r.cohort, variantLabel: r.variantLabel, claimToken: token };
    });
  }

  async finishSend(send: ClaimedSend, outcome: SendOutcome) {
    const row = this.rows.find((r) => r.id === send.id);
    if (!row || row.token !== send.claimToken || row.state !== "claimed") return;
    row.state = outcome.status;
    row.token = null;
    row.error = "error" in outcome ? outcome.error : null;
  }

  async counts(campaignId: string, round: number): Promise<SendCounts> {
    const counts: SendCounts = { total: 0, pending: 0, held: 0, claimed: 0, sent: 0, failed: 0, skipped: 0, unknown: 0 };
    for (const row of this.rows) {
      if (row.campaignId !== campaignId || row.round !== round) continue;
      counts.total += 1;
      counts[row.state] += 1;
    }
    return counts;
  }

  async nextDueAt(campaignId: string, round: number) {
    const due = this.rows
      .filter((r) => r.campaignId === campaignId && r.round === round && r.state === "pending")
      .map((r) => Date.parse(r.dueAt));
    return due.length ? new Date(Math.min(...due)).toISOString() : null;
  }

  async suppressed(_ws: string, ids: readonly string[]) {
    return new Set(ids.filter((id) => this.suppressedIds.has(id)));
  }

  async releaseHoldout(campaignId: string, label: string) {
    let n = 0;
    for (const row of this.rows) {
      if (row.campaignId === campaignId && row.cohort === "holdout" && row.state === "held") {
        row.state = "pending";
        row.variantLabel = label as "A";
        row.dueAt = new Date(this.clock()).toISOString();
        n += 1;
      }
    }
    return n;
  }

  async setWinner(_ws: string, campaignId: string, label: string) {
    this.winners.set(campaignId, label);
    const bundle = this.campaigns.get(campaignId);
    for (const variant of bundle?.variants ?? []) variant.winner = variant.label === label;
  }

  async insertSends(_ws: string, campaignId: string, round: number, rows: readonly LedgerRow[]) {
    const before = this.rows.length;
    this.addRows(campaignId, [...rows], round);
    return this.rows.length - before;
  }

  async sentRecipients(campaignId: string, round: number) {
    return this.rows
      .filter((r) => r.campaignId === campaignId && r.round === round && r.state === "sent")
      .map((r) => ({ email: r.email, contactId: r.contactId }));
  }

  audience = new Map<string, string>();
  async audienceRecipients(_ws: string, ids: readonly string[]) {
    return ids
      .filter((id) => this.audience.has(id) && !this.suppressedIds.has(id))
      .map((id) => ({ contactId: id, email: this.audience.get(id) ?? "" }));
  }

  async createRssChild(_ws: string, input: RssChildInput) {
    const key = `${input.parentCampaignId}:${input.itemGuid}`;
    if (this.rssSeen.has(key)) return null;
    this.rssSeen.add(key);
    const childId = this.id("rss-child");
    const parent = this.campaigns.get(input.parentCampaignId);
    assert.ok(parent);
    this.addCampaign({
      ...structuredClone(parent),
      campaign: { ...parent.campaign, id: childId, name: input.name, subject: input.subject, html: input.html, text: input.text, status: "scheduled" },
      schedule: null,
    });
    this.addDispatch({ campaignId: childId, mode: "now", channel: input.channel });
    this.addRows(childId, input.sends);
    return childId;
  }

  async hasProviderResend(_ws: string, campaignId: string) {
    return this.providerResends.includes(campaignId);
  }

  async recordProviderResend(_ws: string, campaignId: string) {
    this.providerResends.push(campaignId);
  }

  statesOf(campaignId: string, round = 0) {
    return this.rows.filter((r) => r.campaignId === campaignId && r.round === round).map((r) => r.state);
  }
}

type MockOptions = {
  channel?: "mailbox" | "brevo";
  capacity?: number;
  result?: (message: ChannelMessage) => ChannelSendResult;
  stats?: Map<string, VariantStats>;
  opened?: Set<string>;
  delayMs?: number;
};

function mockChannel(options: MockOptions = {}) {
  const sent: ChannelMessage[] = [];
  let capacity = options.capacity ?? Number.MAX_SAFE_INTEGER;
  const channel: RecipientChannel = {
    channel: options.channel ?? "brevo",
    async remaining() {
      return capacity;
    },
    async send(message) {
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      const result = options.result?.(message) ?? { status: "sent", messageId: `m-${sent.length}` };
      if (result.status === "sent") {
        sent.push(message);
        capacity -= 1;
      }
      return result;
    },
    ...(options.stats ? { variantStats: async () => options.stats ?? new Map() } : {}),
    ...(options.opened ? { openedEmails: async () => new Set(options.opened) } : {}),
  };
  return { channel, sent };
}

function setup(
  options: MockOptions & { start?: number; feed?: FeedItemLike[]; personalize?: DispatchDeps["personalize"] } = {},
) {
  let now = options.start ?? Date.parse("2026-12-07T10:00:00Z"); // Monday
  const clock = () => now;
  const store = new MemoryStore(clock);
  const mock = mockChannel(options);
  const providerResends: string[] = [];
  const deps: DispatchDeps = {
    store,
    channelFor: async () => mock.channel,
    prepareContent: async (_ws, content) => ({
      ok: true,
      content: { subject: content.subject, html: content.html, text: content.text ?? "text" },
    }),
    ...(options.personalize ? { personalize: options.personalize } : {}),
    fetchFeed: async () => options.feed ?? [],
    providerResend: async (_ws, campaign) => {
      providerResends.push(campaign.id);
      return { providerCampaignId: `mc-${providerResends.length}`, sent: true, error: null };
    },
    now: clock,
  };
  return {
    store,
    deps,
    sent: mock.sent,
    providerResends,
    tick: () => runEmailDispatchTick(deps),
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

function bundle(id: string, over: Partial<CampaignBundle> = {}): CampaignBundle {
  return {
    campaign: {
      id,
      name: "Newsletter",
      subject: "Main subject",
      html: "<p>main</p>",
      text: null,
      previewText: null,
      senderName: null,
      senderEmail: "news@example.com",
      status: "scheduled",
      folderId: null,
      provider: "brevo",
      providerCampaignId: null,
      sentAt: null,
      lastError: null,
    },
    schedule: null,
    abTest: null,
    variants: [],
    resend: null,
    ...over,
  };
}

function rows(count: number, dueAt: number, extra: Partial<LedgerRow> = {}): LedgerRow[] {
  return Array.from({ length: count }, (_, i) => ({
    email: `user${i}@example.com`,
    contactId: `contact-${i}`,
    cohort: "main" as const,
    variantLabel: null,
    status: "pending" as const,
    dueAt: new Date(dueAt).toISOString(),
    ...extra,
  }));
}

const tally = (messages: ChannelMessage[]) => {
  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.to, (counts.get(m.to) ?? 0) + 1);
  return counts;
};

test("batch: size per batch, waits the interval, then completes", async () => {
  const t = setup({ channel: "mailbox" });
  const schedule: EmailSendSchedule = {
    mode: "batch",
    start: "2026-12-07T00:00:00Z",
    size: 2,
    everyHours: 4,
    days: ["MON", "TUE", "WED", "THU", "FRI"],
    window: { start: "08:00", end: "17:00" },
    timezone: "UTC",
  };
  t.store.addCampaign(bundle("c1", { schedule }));
  const d = t.store.addDispatch({ campaignId: "c1", mode: "batch", channel: "mailbox" });
  t.store.addRows("c1", rows(5, t.now()));

  await t.tick();
  assert.equal(t.sent.length, 2);
  await t.tick(); // same instant: next batch isn't due
  assert.equal(t.sent.length, 2);
  assert.equal(d.nextRunAt, "2026-12-07T14:00:00.000Z");
  t.advance(4 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 4);
  // 18:00 is outside the window: the last one waits for Tuesday 08:00.
  t.advance(4 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 4);
  assert.equal(d.nextRunAt, "2026-12-08T08:00:00.000Z");
  t.advance(14 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 5);
  assert.equal(d.phase, "done");
  assert.equal(t.store.campaigns.get("c1")?.campaign.status, "sent");
  assert.ok([...tally(t.sent).values()].every((n) => n === 1));
});

test("double tick: concurrent and repeated ticks never send a recipient twice", async () => {
  const t = setup({ delayMs: 2 });
  t.store.addCampaign(bundle("c2"));
  t.store.addDispatch({ campaignId: "c2", mode: "now", channel: "brevo" });
  t.store.addRows("c2", rows(60, t.now()));
  await Promise.all([t.tick(), t.tick(), t.tick()]);
  await t.tick();
  t.advance(HOUR);
  await t.tick();
  assert.equal(t.sent.length, 60);
  assert.ok([...tally(t.sent).values()].every((n) => n === 1));
  assert.deepEqual(new Set(t.store.statesOf("c2")), new Set(["sent"]));
});

test("a claim whose worker died becomes unknown and is never re-sent", async () => {
  const t = setup();
  t.store.addCampaign(bundle("c3"));
  t.store.addDispatch({ campaignId: "c3", mode: "now", channel: "brevo" });
  t.store.addRows("c3", rows(3, t.now()));
  // A previous worker claimed one row and died mid-send.
  const [lost] = await t.store.claimSends("c3", { round: 0, cohort: null, limit: 1 });
  t.advance(20 * 60_000);
  await t.tick();
  assert.equal(t.sent.length, 2);
  assert.ok(lost && !t.sent.some((m) => m.to === lost.email));
  assert.equal(t.store.rows.find((r) => r.id === lost?.id)?.state, "unknown");
  assert.match(t.store.campaigns.get("c3")?.campaign.lastError ?? "", /1 of 3/);
});

test("ambiguous and refused provider results are never retried; limits defer", async () => {
  const t = setup({
    capacity: 3,
    result: (m) =>
      m.to === "user0@example.com"
        ? { status: "unknown", error: "timeout" }
        : m.to === "user1@example.com"
          ? { status: "failed", error: "invalid address" }
          : { status: "sent", messageId: null },
  });
  t.store.addCampaign(bundle("c4"));
  const d = t.store.addDispatch({ campaignId: "c4", mode: "now", channel: "brevo" });
  t.store.addRows("c4", rows(6, t.now()));
  await t.tick();
  // capacity 3 counts only real sends; 2 attempts were not sends.
  assert.equal(t.sent.length, 3);
  assert.match(d.lastError ?? "", /limit/);
  const states = t.store.statesOf("c4");
  assert.equal(states.filter((s) => s === "unknown").length, 1);
  assert.equal(states.filter((s) => s === "failed").length, 1);
  assert.equal(states.filter((s) => s === "pending").length, 1);
});

test("unsubscribed contacts are skipped at send time", async () => {
  const t = setup();
  t.store.addCampaign(bundle("c5"));
  t.store.addDispatch({ campaignId: "c5", mode: "now", channel: "brevo" });
  t.store.addRows("c5", rows(3, t.now()));
  t.store.suppressedIds.add("contact-1");
  await t.tick();
  assert.deepEqual(t.sent.map((m) => m.to).sort(), ["user0@example.com", "user2@example.com"]);
  assert.equal(t.store.rows.find((r) => r.email === "user1@example.com")?.state, "skipped");
});

test("each recipient's own copy goes out, filled in just before sending", async () => {
  const t = setup({
    personalize: async (_ws, recipient, content) => ({ ...content, subject: `${content.subject} for ${recipient.email}` }),
  });
  t.store.addCampaign(bundle("c-personal"));
  t.store.addDispatch({ campaignId: "c-personal", mode: "now", channel: "brevo" });
  t.store.addRows("c-personal", rows(2, t.now()));
  await t.tick();
  assert.equal(t.sent.length, 2);
  for (const message of t.sent) assert.ok(message.subject.endsWith(` for ${message.to}`));
});

test("a failed personalize sends nothing and puts the recipient back", async () => {
  const t = setup({
    personalize: async () => {
      throw new Error("db unavailable");
    },
  });
  t.store.addCampaign(bundle("c-fail"));
  t.store.addDispatch({ campaignId: "c-fail", mode: "now", channel: "brevo" });
  t.store.addRows("c-fail", rows(2, t.now()));
  await t.tick();
  assert.equal(t.sent.length, 0);
  assert.ok(t.store.rows.every((row) => row.state === "pending"));
});

test("a channel that can't run the mode fails the campaign without sending", async () => {
  const t = setup({ channel: "mailbox" });
  t.store.addCampaign(bundle("c6", { abTest: { testPercent: 20, windowHours: 4, metric: "clicks" } }));
  const d = t.store.addDispatch({ campaignId: "c6", mode: "ab", channel: "mailbox", phase: "testing" });
  t.store.addRows("c6", rows(10, t.now()));
  await t.tick();
  assert.equal(t.sent.length, 0);
  assert.equal(d.phase, "failed");
  assert.match(t.store.campaigns.get("c6")?.campaign.lastError ?? "", /A\/B tests need opens and clicks/);
  assert.equal(t.store.campaigns.get("c6")?.campaign.status, "failed");
});

test("A/B: test cohort by variant, winner from provider stats, winner body to the rest", async () => {
  const stats = new Map<string, VariantStats>([
    ["apx:c7:A", { sent: 2, opens: 2, clicks: 0 }],
    ["apx:c7:B", { sent: 2, opens: 1, clicks: 1 }],
  ]);
  const t = setup({ stats });
  t.store.addCampaign(
    bundle("c7", {
      abTest: { testPercent: 20, windowHours: 4, metric: "clicks" },
      variants: [
        { label: "A", subject: "Subject A", previewText: null, html: null, text: null, weightBp: 5000, winner: false },
        { label: "B", subject: "Subject B", previewText: null, html: "<p>variant B body</p>", text: null, weightBp: 5000, winner: false },
      ],
    }),
  );
  const d = t.store.addDispatch({ campaignId: "c7", mode: "ab", channel: "brevo", phase: "testing" });
  const testRows = rows(4, t.now(), { cohort: "test" }).map((r, i) => ({ ...r, variantLabel: (i % 2 ? "B" : "A") as "A" | "B" }));
  const holdout = rows(20, t.now(), { cohort: "holdout", status: "held" }).slice(4);
  t.store.addRows("c7", [...testRows, ...holdout]);

  await t.tick();
  assert.equal(t.sent.length, 4);
  assert.deepEqual(t.sent.map((m) => m.subject).sort(), ["Subject A", "Subject A", "Subject B", "Subject B"]);
  assert.equal(t.sent.find((m) => m.subject === "Subject B")?.html, "<p>variant B body</p>");
  assert.equal(t.sent.find((m) => m.subject === "Subject A")?.html, "<p>main</p>");
  assert.equal(d.phase, "waiting");
  await t.tick(); // the window hasn't passed
  assert.equal(t.sent.length, 4);
  t.advance(4 * HOUR);
  await Promise.all([t.tick(), t.tick()]);
  assert.equal(t.store.winners.get("c7"), "B");
  assert.equal(t.sent.length, 20);
  assert.ok(t.sent.slice(4).every((m) => m.subject === "Subject B" && m.tag === "apx:c7:B"));
  assert.equal(d.phase, "done");
  assert.ok([...tally(t.sent).values()].every((n) => n === 1));
});

test("A/B: no provider stats yet retries, then gives up without mailing the holdout", async () => {
  const t = setup({ stats: new Map() });
  t.store.addCampaign(
    bundle("c8", {
      abTest: { testPercent: 20, windowHours: 1, metric: "opens" },
      variants: [
        { label: "A", subject: "A", previewText: null, html: null, text: null, weightBp: 5000, winner: false },
        { label: "B", subject: "B", previewText: null, html: null, text: null, weightBp: 5000, winner: false },
      ],
    }),
  );
  const d = t.store.addDispatch({
    campaignId: "c8",
    mode: "ab",
    channel: "brevo",
    phase: "waiting",
    state: { testEndsAt: t.now() },
  });
  t.store.addRows("c8", rows(5, t.now(), { cohort: "holdout", status: "held" }));
  await t.tick();
  assert.equal(d.phase, "waiting");
  assert.match(d.lastError ?? "", /no delivery data/);
  t.advance(25 * HOUR);
  await t.tick();
  assert.equal(d.phase, "failed");
  assert.equal(t.sent.length, 0);
});

test("RSS: new items become one campaign each, deduped by guid across ticks", async () => {
  const feed = [
    { guid: "g3", title: "Third", link: "https://example.com/3", summary: "s3", image: null },
    { guid: "g2", title: "Second", link: "https://example.com/2", summary: "s2", image: null },
    { guid: "g1", title: "First", link: "https://example.com/1", summary: "s1", image: null },
  ];
  const t = setup({ feed, start: Date.parse("2026-12-07T09:00:00Z") });
  t.store.addCampaign(
    bundle("c9", {
      campaign: { ...bundle("c9").campaign, subject: "New: {{rss.title}}" },
      schedule: {
        mode: "rss",
        feedUrl: "https://example.com/feed",
        frequency: "daily",
        time: "09:00",
        maxItems: 5,
        skipIfEmpty: true,
        timezone: "UTC",
      },
    }),
  );
  t.store.audience.set("contact-a", "a@example.com");
  t.store.audience.set("contact-b", "b@example.com");
  t.store.rssSeen.add("c9:g1"); // in the feed at activation
  const d = t.store.addDispatch({ campaignId: "c9", mode: "rss", channel: "brevo", audience: ["contact-a", "contact-b"] });
  await Promise.all([t.tick(), t.tick()]);
  await t.tick();
  assert.equal(d.nextRunAt, "2026-12-08T09:00:00.000Z");
  assert.deepEqual(t.sent.map((m) => m.subject).sort(), ["New: Second", "New: Second", "New: Third", "New: Third"]);
  t.advance(24 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 4);
  assert.ok([...tally(t.sent).values()].every((n) => n === 2));
});

test("resend to unopened: due after the delay, only non-openers, once", async () => {
  const t = setup({ opened: new Set(["user0@example.com"]) });
  t.store.addCampaign(bundle("c10", { resend: { enabled: true, afterHours: 48, subject: "Did you miss this?" } }));
  const d = t.store.addDispatch({ campaignId: "c10", mode: "now", channel: "brevo" });
  t.store.addRows("c10", rows(3, t.now()));
  await t.tick();
  assert.equal(t.sent.length, 3);
  assert.equal(d.resendState, "pending");
  assert.equal(d.resendDueAt, new Date(t.now() + 48 * HOUR).toISOString());
  t.advance(47 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 3);
  t.advance(HOUR);
  await Promise.all([t.tick(), t.tick()]);
  await t.tick();
  const resent = t.sent.slice(3);
  assert.deepEqual(resent.map((m) => m.to).sort(), ["user1@example.com", "user2@example.com"]);
  assert.ok(resent.every((m) => m.subject === "Did you miss this?" && m.tag === "apx:c10:r1"));
  assert.equal(d.resendState, "done");
  t.advance(100 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 5);
});

test("resend on a mailbox is unsupported: marked, nothing re-sent", async () => {
  const t = setup({ channel: "mailbox" });
  t.store.addCampaign(bundle("c11", { resend: { enabled: true, afterHours: 24, subject: null } }));
  const d = t.store.addDispatch({ campaignId: "c11", mode: "now", channel: "mailbox" });
  t.store.addRows("c11", rows(2, t.now()));
  await t.tick();
  assert.equal(d.resendState, "unsupported");
  assert.match(d.lastError ?? "", /open tracking/);
});

test("Mailchimp native resend runs once even with overlapping ticks", async () => {
  const t = setup();
  t.store.addCampaign(
    bundle("c12", {
      campaign: { ...bundle("c12").campaign, provider: "mailchimp", providerCampaignId: "mc-1", status: "sent" },
      resend: { enabled: true, afterHours: 24, subject: null },
    }),
  );
  t.store.addDispatch({
    campaignId: "c12",
    mode: "track",
    channel: "mailchimp",
    phase: "done",
    nextRunAt: null,
    resendState: "pending",
    resendDueAt: new Date(t.now()).toISOString(),
  });
  await Promise.all([t.tick(), t.tick()]);
  t.advance(HOUR);
  await t.tick();
  assert.deepEqual(t.providerResends, ["c12"]);
  assert.deepEqual(t.store.providerResends, ["c12"]);
});

test("Smart Send rows go out only when each is due", async () => {
  const t = setup();
  t.store.addCampaign(bundle("c13"));
  const d = t.store.addDispatch({ campaignId: "c13", mode: "smart", channel: "brevo" });
  t.store.addRows("c13", [...rows(1, t.now()), ...rows(3, t.now() + 3 * HOUR).slice(1)]);
  await t.tick();
  assert.equal(t.sent.length, 1);
  assert.equal(d.nextRunAt, new Date(t.now() + 3 * HOUR).toISOString());
  t.advance(3 * HOUR);
  await t.tick();
  assert.equal(t.sent.length, 3);
  assert.equal(d.phase, "done");
});

test("repeated refusals with nothing sent stop the campaign instead of burning the audience", async () => {
  const t = setup({ result: () => ({ status: "failed", error: "Brevo 400: sender not valid" }) });
  t.store.addCampaign(bundle("c14"));
  const d = t.store.addDispatch({ campaignId: "c14", mode: "now", channel: "brevo" });
  t.store.addRows("c14", rows(40, t.now()));
  await t.tick();
  const states = t.store.statesOf("c14");
  assert.equal(states.filter((s) => s === "failed").length, 5);
  assert.equal(states.filter((s) => s === "pending").length, 35);
  assert.match(d.lastError ?? "", /5 emails in a row were refused: Brevo 400: sender not valid/);
  // Paused, not retried: a retry would only mark more recipients failed.
  assert.equal(d.phase, "paused");
  assert.equal(d.state["pausedFrom"], "active");
  t.advance(HOUR);
  await t.tick();
  assert.equal(t.store.statesOf("c14").filter((s) => s === "failed").length, 5);
});
