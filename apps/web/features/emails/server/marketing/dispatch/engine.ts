import {
  AB_STATS_GIVE_UP_MS,
  EMAIL_MODE_BLOCKER_MESSAGES,
  emailChannelCapabilities,
  emailDispatchChannelSchema,
  emailDispatchTag,
  emailModeBlocker,
  isInsideBatchWindow,
  nextBatchSlot,
  nextRssRun,
  pickAbWinner,
  renderRssItemContent,
  statsWindowDays,
  variantEmailContent,
  type AbVariantStats,
  type EmailDispatchChannel,
  type EmailDispatchMode,
} from "@systemcraft/shared";
import type {
  CampaignBundle,
  ClaimedSend,
  DispatchDeps,
  DispatchPatch,
  DispatchRecord,
  LedgerRow,
  PreparedContent,
  RecipientChannel,
  SendCounts,
} from "./types";

/** The whole tick stays inside this, so it ends well before the 60 s route limit. */
export const EMAIL_DISPATCH_BUDGET_MS = 45_000;
/** A claimed dispatch is held this long; longer than one tick, so no overlap. */
export const EMAIL_DISPATCH_LEASE_SECONDS = 120;
/** Ledger claims older than this belonged to a dead worker and become `unknown`. */
export const EMAIL_SEND_STALE_MINUTES = 15;
/** Ledger rows claimed per round trip. */
const SEND_CHUNK = 25;
/** Sends one dispatch may make per tick, so one big campaign can't starve the rest. */
const PER_DISPATCH_MAX = 500;
/**
 * This many refusals in a row with nothing sent means the problem is the
 * campaign or the account (an unverified sender, a bad key), not the
 * addresses: stop instead of burning through the whole audience.
 */
const MAX_FAILURE_STREAK = 5;
/** Stop starting new work when less than this is left of the budget. */
const RESERVE_MS = 5_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const RETRY_LATER_MS = 15 * MINUTE;

export type DispatchTickReport = {
  dispatches: number;
  resends: number;
  sent: number;
  failed: number;
  skipped: number;
  unknown: number;
  deferred: number;
  rssItems: number;
  sweptSends: number;
  errors: number;
};

type Clock = { now: () => number; left: () => number };

type SendTotals = {
  sent: number;
  failed: number;
  skipped: number;
  unknown: number;
  deferred: number;
  /** Why sending stopped early (channel limit, channel down, content error). */
  stop: string | null;
  /** The stop is a hard error the owner must fix (not a limit). */
  hardStop: boolean;
  /** Refusals since the last successful send. */
  streak: number;
  /** Pause until the owner resumes: retrying would only burn more recipients. */
  pause: boolean;
};

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function patchOf(dispatch: DispatchRecord, change: Partial<DispatchPatch>): DispatchPatch {
  return {
    phase: dispatch.phase,
    nextRunAt: dispatch.nextRunAt,
    state: dispatch.state,
    lastError: dispatch.lastError,
    resendState: dispatch.resendState,
    resendDueAt: dispatch.resendDueAt,
    ...change,
  };
}

function channelOf(dispatch: DispatchRecord): EmailDispatchChannel | null {
  const parsed = emailDispatchChannelSchema.safeParse(dispatch.channel);
  return parsed.success ? parsed.data : null;
}

function modeOf(dispatch: DispatchRecord): EmailDispatchMode | null {
  const modes: readonly string[] = ["batch", "rss", "smart", "ab", "now", "track"];
  return modes.includes(dispatch.mode) ? (dispatch.mode as EmailDispatchMode) : null;
}

class Runner {
  private readonly report: DispatchTickReport = {
    dispatches: 0,
    resends: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    unknown: 0,
    deferred: 0,
    rssItems: 0,
    sweptSends: 0,
    errors: 0,
  };
  private readonly content = new Map<string, Promise<{ ok: true; content: PreparedContent } | { ok: false; error: string }>>();

  private readonly deps: DispatchDeps;
  private readonly clock: Clock;

  constructor(deps: DispatchDeps, clock: Clock) {
    this.deps = deps;
    this.clock = clock;
  }

  result(): DispatchTickReport {
    return this.report;
  }

  async run(): Promise<void> {
    const swept = await this.deps.store.sweep();
    this.report.sweptSends = swept.sends;
    for (const stopped of swept.resends) {
      await this.deps.store.patchCampaign(stopped.workspaceId, stopped.campaignId, {
        lastError:
          "The automatic resend was interrupted and may already exist at the provider. Check it there.",
      });
    }
    // Resends first: each is one short step (a provider call or queuing rows).
    while (this.clock.left() > RESERVE_MS) {
      const claimed = await this.deps.store.claimResends(5, EMAIL_DISPATCH_LEASE_SECONDS);
      if (claimed.length === 0) break;
      for (const dispatch of claimed) {
        if (this.clock.left() <= RESERVE_MS) {
          await this.deps.store.release(dispatch, patchOf(dispatch, {}));
          continue;
        }
        this.report.resends += 1;
        await this.guard(dispatch, () => this.resend(dispatch));
      }
    }
    while (this.clock.left() > RESERVE_MS) {
      const claimed = await this.deps.store.claimDispatches(3, EMAIL_DISPATCH_LEASE_SECONDS);
      if (claimed.length === 0) break;
      for (const dispatch of claimed) {
        if (this.clock.left() <= RESERVE_MS) {
          // Out of time before starting: hand it back untouched for the next tick.
          await this.deps.store.release(dispatch, patchOf(dispatch, {}));
          continue;
        }
        this.report.dispatches += 1;
        await this.guard(dispatch, () => this.dispatch(dispatch));
      }
    }
  }

  /** An unexpected error releases the claim with the error and a later retry. */
  private async guard(dispatch: DispatchRecord, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.report.errors += 1;
      const message = error instanceof Error ? error.message.slice(0, 300) : "Sending failed.";
      this.deps.log?.("email_dispatch.error", { dispatchId: dispatch.id, message });
      await this.deps.store
        .release(
          dispatch,
          patchOf(dispatch, {
            lastError: message,
            nextRunAt: dispatch.phase === "done" ? dispatch.nextRunAt : iso(this.clock.now() + RETRY_LATER_MS),
          }),
        )
        .catch(() => undefined);
    }
  }

  private async fail(dispatch: DispatchRecord, message: string): Promise<void> {
    await this.deps.store.release(
      dispatch,
      patchOf(dispatch, { phase: "failed", nextRunAt: null, lastError: message }),
    );
    await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, {
      status: "failed",
      lastError: message,
    });
  }

  private async retryLater(dispatch: DispatchRecord, message: string, delayMs = RETRY_LATER_MS) {
    await this.deps.store.release(
      dispatch,
      patchOf(dispatch, { nextRunAt: iso(this.clock.now() + delayMs), lastError: message }),
    );
    await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, {
      lastError: message,
    });
  }

  // -------------------------------------------------------------------------
  // Main dispatch

  private async dispatch(dispatch: DispatchRecord): Promise<void> {
    const { store } = this.deps;
    const mode = modeOf(dispatch);
    const channelName = channelOf(dispatch);
    if (!mode || !channelName) return this.fail(dispatch, "This campaign's send settings are no longer valid.");
    const blocker = emailModeBlocker(mode, channelName);
    if (blocker) return this.fail(dispatch, EMAIL_MODE_BLOCKER_MESSAGES[blocker]);
    const bundle = await store.loadCampaign(dispatch.workspaceId, dispatch.campaignId);
    if (!bundle) {
      await store.release(dispatch, patchOf(dispatch, { phase: "failed", nextRunAt: null }));
      return;
    }
    const channel = await this.deps.channelFor(dispatch);
    if ("error" in channel) return this.retryLater(dispatch, channel.error);

    if (dispatch.phase === "resending") return this.sendRound(dispatch, bundle, channel, 1);
    switch (mode) {
      case "batch":
        return this.batch(dispatch, bundle, channel);
      case "smart":
      case "now":
        return this.sendRound(dispatch, bundle, channel, 0);
      case "ab":
        return this.abTest(dispatch, bundle, channel);
      case "rss":
        return this.rss(dispatch, bundle);
      case "track":
        await store.release(dispatch, patchOf(dispatch, { phase: "done", nextRunAt: null }));
        return;
    }
  }

  private async markSending(dispatch: DispatchRecord, bundle: CampaignBundle): Promise<void> {
    if (bundle.campaign.status === "scheduled") {
      await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, {
        status: "sending",
        lastError: null,
      });
      bundle.campaign.status = "sending";
    }
  }

  /** Sends due rows of one round (and cohort) until done, limited or out of time. */
  private async sendDue(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    channel: RecipientChannel,
    input: { round: number; cohort: string | null; max: number },
  ): Promise<SendTotals> {
    const { store } = this.deps;
    const totals: SendTotals = {
      sent: 0,
      failed: 0,
      skipped: 0,
      unknown: 0,
      deferred: 0,
      stop: null,
      hardStop: false,
      streak: 0,
      pause: false,
    };
    let budget = Math.min(input.max, PER_DISPATCH_MAX);
    while (budget > 0 && !totals.stop && this.clock.left() > RESERVE_MS) {
      const capacity = await channel.remaining();
      if (capacity <= 0) {
        totals.stop = "The sending limit for today is reached; sending continues when it resets.";
        break;
      }
      const rows = await store.claimSends(dispatch.campaignId, {
        round: input.round,
        cohort: input.cohort,
        limit: Math.min(SEND_CHUNK, budget, capacity),
      });
      if (rows.length === 0) break;
      const suppressed = await store.suppressed(
        dispatch.workspaceId,
        rows.flatMap((row) => (row.contactId ? [row.contactId] : [])),
      );
      for (const row of rows) {
        if (totals.stop || this.clock.left() <= RESERVE_MS) {
          // Never attempted: back to the queue as it was.
          await store.finishSend(row, { status: "pending" });
          continue;
        }
        if (row.contactId && suppressed.has(row.contactId)) {
          await store.finishSend(row, {
            status: "skipped",
            error: "The contact unsubscribed from email or was deleted.",
          });
          totals.skipped += 1;
          continue;
        }
        budget -= 1;
        await this.sendOne(dispatch, bundle, channel, row, input.round, totals);
      }
    }
    this.report.sent += totals.sent;
    this.report.failed += totals.failed;
    this.report.skipped += totals.skipped;
    this.report.unknown += totals.unknown;
    this.report.deferred += totals.deferred;
    return totals;
  }

  private contentFor(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    round: number,
    label: string | null,
  ) {
    const key = `${dispatch.campaignId}:${round}:${label ?? ""}`;
    let cached = this.content.get(key);
    if (!cached) {
      const variant =
        (label ? bundle.variants.find((v) => v.label === label) : null) ??
        (round > 0 ? (bundle.variants.find((v) => v.winner) ?? null) : null);
      const base = variantEmailContent(bundle.campaign, variant);
      const subject = round > 0 ? (bundle.resend?.subject?.trim() || base.subject) : base.subject;
      cached = this.deps.prepareContent(dispatch.workspaceId, { ...base, subject });
      this.content.set(key, cached);
    }
    return cached;
  }

  private async sendOne(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    channel: RecipientChannel,
    row: ClaimedSend,
    round: number,
    totals: SendTotals,
  ): Promise<void> {
    const { store } = this.deps;
    const prepared = await this.contentFor(dispatch, bundle, round, row.variantLabel);
    if (!prepared.ok) {
      await store.finishSend(row, { status: "pending" });
      totals.stop = prepared.error;
      totals.hardStop = true;
      return;
    }
    let content = prepared.content;
    if (this.deps.personalize) {
      try {
        content = await this.deps.personalize(dispatch.workspaceId, { contactId: row.contactId, email: row.email }, content);
      } catch (error) {
        // Nothing was sent: put it back and try again on the next tick.
        await store.finishSend(row, { status: "pending" });
        totals.deferred += 1;
        totals.stop = error instanceof Error ? error.message.slice(0, 300) : "The recipient's merge fields couldn't be loaded.";
        return;
      }
    }
    let result;
    try {
      result = await channel.send({
        to: row.email,
        ...content,
        tag: emailDispatchTag(dispatch.campaignId, { round, label: row.variantLabel }),
        idempotencyKey: `email-dispatch:${row.id}`,
        senderName: bundle.campaign.senderName,
        senderEmail: bundle.campaign.senderEmail,
      });
    } catch (error) {
      // A thrown send is ambiguous: it may have reached the provider.
      result = {
        status: "unknown" as const,
        error: error instanceof Error ? error.message.slice(0, 300) : "The send did not complete.",
      };
    }
    switch (result.status) {
      case "sent":
        await store.finishSend(row, { status: "sent", providerMessageId: result.messageId });
        totals.sent += 1;
        totals.streak = 0;
        return;
      case "failed":
        await store.finishSend(row, { status: "failed", error: result.error });
        totals.failed += 1;
        totals.streak += 1;
        if (totals.streak >= MAX_FAILURE_STREAK && totals.sent === 0) {
          totals.stop = `Paused after ${totals.streak} emails in a row were refused: ${result.error}. Fix the cause, then resume.`;
          totals.hardStop = true;
          totals.pause = true;
        }
        return;
      case "unknown":
        await store.finishSend(row, { status: "unknown", error: result.error });
        totals.unknown += 1;
        return;
      case "deferred":
        await store.finishSend(row, { status: "pending" });
        totals.deferred += 1;
        totals.stop = result.error;
        return;
      case "down":
        await store.finishSend(row, { status: "pending" });
        totals.stop = result.error;
        totals.hardStop = true;
        return;
    }
  }

  private async afterSend(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    totals: SendTotals,
    round: number,
    next: () => Promise<string | null>,
    state: Record<string, unknown> = dispatch.state,
  ): Promise<void> {
    const counts = await this.deps.store.counts(dispatch.campaignId, round);
    if (counts.pending + counts.claimed + counts.held === 0) {
      return this.complete(dispatch, bundle, counts, round, state);
    }
    const now = this.clock.now();
    if (totals.stop) {
      await this.deps.store.release(
        dispatch,
        patchOf(dispatch, {
          ...(totals.pause ? { phase: "paused", state: { ...state, pausedFrom: dispatch.phase } } : { state }),
          nextRunAt: iso(now + (totals.hardStop ? RETRY_LATER_MS : HOUR)),
          lastError: totals.stop,
        }),
      );
      await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, {
        lastError: totals.stop,
      });
      return;
    }
    const at = await next();
    await this.deps.store.release(
      dispatch,
      patchOf(dispatch, { state, nextRunAt: at ?? iso(now), lastError: null }),
    );
  }

  private async complete(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    counts: SendCounts,
    round: number,
    state: Record<string, unknown>,
  ): Promise<void> {
    const { store } = this.deps;
    const now = this.clock.now();
    const lost = counts.failed + counts.unknown;
    const reached = counts.total - counts.skipped;
    const summary =
      lost > 0
        ? `${lost} of ${reached} emails couldn't be sent or may not have arrived.`
        : counts.sent === 0
          ? "No email was sent: every recipient had unsubscribed or was removed."
          : null;
    if (round > 0) {
      await store.release(
        dispatch,
        patchOf(dispatch, { phase: "done", state, nextRunAt: null, resendState: "done", lastError: summary }),
      );
      return;
    }
    await store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, {
      status: counts.sent > 0 ? "sent" : "failed",
      sentAt: iso(now),
      lastError: summary,
    });
    let resendState = dispatch.resendState;
    let resendDueAt = dispatch.resendDueAt;
    let lastError = summary;
    const channel = channelOf(dispatch);
    if (bundle.resend?.enabled && counts.sent > 0 && channel) {
      if (emailChannelCapabilities(channel).openTracking) {
        resendState = "pending";
        resendDueAt = iso(now + bundle.resend.afterHours * HOUR);
      } else {
        resendState = "unsupported";
        lastError = EMAIL_MODE_BLOCKER_MESSAGES.needs_open_tracking;
      }
    }
    await store.release(
      dispatch,
      patchOf(dispatch, { phase: "done", state, nextRunAt: null, resendState, resendDueAt, lastError }),
    );
  }

  private async sendRound(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    channel: RecipientChannel,
    round: number,
  ): Promise<void> {
    if (round === 0) await this.markSending(dispatch, bundle);
    const totals = await this.sendDue(dispatch, bundle, channel, { round, cohort: null, max: PER_DISPATCH_MAX });
    await this.afterSend(dispatch, bundle, totals, round, () =>
      this.deps.store.nextDueAt(dispatch.campaignId, round),
    );
  }

  // -------------------------------------------------------------------------
  // Batch

  private async batch(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    channel: RecipientChannel,
  ): Promise<void> {
    const schedule = bundle.schedule;
    if (schedule?.mode !== "batch") {
      return this.fail(dispatch, "The batch settings of this campaign were removed. Save them again and restart.");
    }
    const now = this.clock.now();
    const state = {
      ...dispatch.state,
      batch: num(dispatch.state["batch"]),
      left: num(dispatch.state["left"]),
      startedAt: num(dispatch.state["startedAt"], now),
    };
    if (!isInsideBatchWindow(schedule, now)) {
      // Outside the days or window: wait for the next allowed instant.
      const slot = nextBatchSlot(schedule, now);
      await this.deps.store.release(
        dispatch,
        patchOf(dispatch, { state, nextRunAt: slot === null ? null : iso(slot), lastError: null }),
      );
      return;
    }
    if (state.left <= 0) {
      state.batch += 1;
      state.left = schedule.size;
      state.startedAt = now;
    }
    await this.markSending(dispatch, bundle);
    const totals = await this.sendDue(dispatch, bundle, channel, { round: 0, cohort: null, max: state.left });
    state.left = Math.max(0, state.left - (totals.sent + totals.failed + totals.unknown));
    await this.afterSend(
      dispatch,
      bundle,
      totals,
      0,
      async () => {
        const at = this.clock.now();
        if (state.left > 0) {
          // The batch isn't finished: continue now if the window is still open.
          if (isInsideBatchWindow(schedule, at)) return iso(at);
          const slot = nextBatchSlot(schedule, at);
          return slot === null ? null : iso(slot);
        }
        const slot = nextBatchSlot(schedule, state.startedAt + schedule.everyHours * HOUR);
        return slot === null ? null : iso(slot);
      },
      state,
    );
  }

  // -------------------------------------------------------------------------
  // A/B test

  private async abTest(dispatch: DispatchRecord, bundle: CampaignBundle, channel: RecipientChannel) {
    const ab = bundle.abTest;
    if (!ab || bundle.variants.length < 2) {
      return this.fail(dispatch, "The A/B test of this campaign was removed. Save it again and restart.");
    }
    const state = { ...dispatch.state };
    if (dispatch.phase === "testing") {
      await this.markSending(dispatch, bundle);
      const totals = await this.sendDue(dispatch, bundle, channel, { round: 0, cohort: "test", max: PER_DISPATCH_MAX });
      const counts = await this.deps.store.counts(dispatch.campaignId, 0);
      if (counts.pending + counts.claimed > 0 || totals.stop) {
        // The holdout is `held`, so `afterSend` never completes the campaign here.
        return this.afterSend(dispatch, bundle, totals, 0, async () => iso(this.clock.now()), state);
      }
      const endsAt = this.clock.now() + ab.windowHours * HOUR;
      state["testStartedAt"] = num(state["testStartedAt"], num(state["startedAt"], this.clock.now()));
      state["testEndsAt"] = endsAt;
      await this.deps.store.release(
        dispatch,
        patchOf(dispatch, { phase: "waiting", state, nextRunAt: iso(endsAt), lastError: null }),
      );
      return;
    }
    if (dispatch.phase === "waiting") {
      const winner = await this.pickWinner(dispatch, bundle, channel, state);
      if (!winner) return;
      dispatch.phase = "winner";
      dispatch.state = state;
    }
    if (dispatch.phase === "winner") {
      const totals = await this.sendDue(dispatch, bundle, channel, { round: 0, cohort: "holdout", max: PER_DISPATCH_MAX });
      return this.afterSend(dispatch, bundle, totals, 0, async () => iso(this.clock.now()), dispatch.state);
    }
    await this.deps.store.release(dispatch, patchOf(dispatch, { nextRunAt: iso(this.clock.now()) }));
  }

  /** Reads the provider's per-variant statistics and releases the holdout to the winner. */
  private async pickWinner(
    dispatch: DispatchRecord,
    bundle: CampaignBundle,
    channel: RecipientChannel,
    state: Record<string, unknown>,
  ): Promise<string | null> {
    const ab = bundle.abTest;
    const now = this.clock.now();
    const endsAt = num(state["testEndsAt"], now);
    const giveUp = async (message: string) => {
      if (now - endsAt >= AB_STATS_GIVE_UP_MS) {
        await this.fail(
          dispatch,
          `${message} The rest of the audience was not sent anything. Pick a winner by restarting the campaign without the test.`,
        );
      } else {
        await this.retryLater(dispatch, message, 30 * MINUTE);
      }
      return null;
    };
    if (!ab || !channel.variantStats) {
      return giveUp("This sending channel doesn't report opens and clicks per variant.");
    }
    const labels = bundle.variants.map((v) => v.label);
    let raw;
    try {
      raw = await channel.variantStats(
        labels.map((label) => emailDispatchTag(dispatch.campaignId, { label })),
        statsWindowDays(num(state["testStartedAt"], endsAt - ab.windowHours * HOUR), now),
      );
    } catch (error) {
      return giveUp(
        `Couldn't read the test results from the provider: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}.`,
      );
    }
    const stats: AbVariantStats[] = labels.map((label) => {
      const own = raw.get(emailDispatchTag(dispatch.campaignId, { label }));
      return { label, sent: own?.sent ?? 0, opens: own?.opens ?? 0, clicks: own?.clicks ?? 0 };
    });
    const winner = pickAbWinner(stats, ab.metric);
    if (!winner) return giveUp("The provider has no delivery data for the test yet.");
    await this.deps.store.setWinner(dispatch.workspaceId, dispatch.campaignId, winner, stats);
    for (const variant of bundle.variants) variant.winner = variant.label === winner;
    await this.deps.store.releaseHoldout(dispatch.campaignId, winner);
    state["winner"] = winner;
    return winner;
  }

  // -------------------------------------------------------------------------
  // RSS

  private async rss(dispatch: DispatchRecord, bundle: CampaignBundle) {
    const schedule = bundle.schedule;
    if (schedule?.mode !== "rss") {
      return this.fail(dispatch, "The RSS settings of this campaign were removed. Save them again and restart.");
    }
    const now = this.clock.now();
    const next = nextRssRun(schedule, now);
    const release = (lastError: string | null) =>
      this.deps.store.release(
        dispatch,
        patchOf(dispatch, { nextRunAt: next === null ? null : iso(next), lastError }),
      );
    let items;
    try {
      items = await this.deps.fetchFeed(schedule.feedUrl);
    } catch (error) {
      const message = `Couldn't read the feed: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}.`;
      await release(message);
      await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, { lastError: message });
      return;
    }
    const recipients = await this.deps.store.audienceRecipients(dispatch.workspaceId, dispatch.audience);
    if (recipients.length === 0) {
      const message = "None of the chosen contacts can get email any more (no address or unsubscribed).";
      await release(message);
      await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, { lastError: message });
      return;
    }
    let created = 0;
    // Feeds list newest first; send the oldest new items first.
    for (const item of [...items].reverse()) {
      if (created >= schedule.maxItems || this.clock.left() <= RESERVE_MS) break;
      if (!item.guid) continue;
      const content = renderRssItemContent(bundle.campaign, item);
      const childId = await this.deps.store.createRssChild(dispatch.workspaceId, {
        parentCampaignId: dispatch.campaignId,
        itemGuid: item.guid,
        name: `${bundle.campaign.name.slice(0, 100)} · ${item.title || item.guid}`,
        subject: content.subject,
        html: content.html,
        text: content.text,
        previewText: bundle.campaign.previewText,
        senderName: bundle.campaign.senderName,
        senderEmail: bundle.campaign.senderEmail,
        folderId: bundle.campaign.folderId,
        channel: dispatch.channel,
        mailboxId: dispatch.mailboxId,
        sends: recipients.map(
          (recipient): LedgerRow => ({
            email: recipient.email,
            contactId: recipient.contactId,
            cohort: "main",
            variantLabel: null,
            status: "pending",
            dueAt: iso(now),
          }),
        ),
      });
      if (childId) created += 1;
    }
    this.report.rssItems += created;
    await release(null);
    if (bundle.campaign.lastError) {
      await this.deps.store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, { lastError: null });
    }
  }

  // -------------------------------------------------------------------------
  // Resend to non-openers

  private async resend(dispatch: DispatchRecord): Promise<void> {
    const { store } = this.deps;
    const bundle = await store.loadCampaign(dispatch.workspaceId, dispatch.campaignId);
    const settings = bundle?.resend;
    if (!bundle || !settings?.enabled) {
      await store.release(dispatch, patchOf(dispatch, { resendState: "none", resendDueAt: null }));
      return;
    }
    const channelName = channelOf(dispatch);
    const caps = channelName ? emailChannelCapabilities(channelName) : null;
    if (caps?.nativeResend) return this.providerResend(dispatch, bundle);
    // `track` rows have no ledger, so there is no one to compare opens against.
    if (dispatch.mode === "track" || !caps?.perRecipient || !caps.openTracking) {
      await store.release(
        dispatch,
        patchOf(dispatch, {
          resendState: "unsupported",
          lastError: EMAIL_MODE_BLOCKER_MESSAGES.needs_open_tracking,
        }),
      );
      return;
    }
    const channel = await this.deps.channelFor(dispatch);
    if ("error" in channel || !channel.openedEmails) {
      await store.release(
        dispatch,
        patchOf(dispatch, {
          resendDueAt: iso(this.clock.now() + HOUR),
          lastError: "error" in channel ? channel.error : EMAIL_MODE_BLOCKER_MESSAGES.needs_open_tracking,
        }),
      );
      return;
    }
    const since = Date.parse(bundle.campaign.sentAt ?? "") || this.clock.now() - 7 * 24 * HOUR;
    let opened: Set<string>;
    try {
      opened = await channel.openedEmails(
        emailDispatchTag(dispatch.campaignId),
        statsWindowDays(since - 14 * 24 * HOUR, this.clock.now()),
      );
      // A/B campaigns were tagged per variant.
      for (const variant of bundle.variants) {
        const more = await channel.openedEmails(
          emailDispatchTag(dispatch.campaignId, { label: variant.label }),
          statsWindowDays(since - 14 * 24 * HOUR, this.clock.now()),
        );
        for (const email of more) opened.add(email);
      }
    } catch (error) {
      await store.release(
        dispatch,
        patchOf(dispatch, {
          resendDueAt: iso(this.clock.now() + HOUR),
          lastError: `Couldn't read opens from the provider: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}.`,
        }),
      );
      return;
    }
    const sent = await store.sentRecipients(dispatch.campaignId, 0);
    const now = iso(this.clock.now());
    const rows: LedgerRow[] = sent
      .filter((recipient) => !opened.has(recipient.email.toLowerCase()))
      .map((recipient) => ({
        email: recipient.email,
        contactId: recipient.contactId,
        cohort: "main",
        variantLabel: null,
        status: "pending",
        dueAt: now,
      }));
    // Unique (campaign, round, email): queuing twice is a no-op.
    await store.insertSends(dispatch.workspaceId, dispatch.campaignId, 1, rows);
    await store.release(
      dispatch,
      patchOf(dispatch, {
        phase: rows.length > 0 ? "resending" : "done",
        nextRunAt: rows.length > 0 ? now : null,
        resendState: rows.length > 0 ? "sending" : "done",
        lastError: null,
      }),
    );
  }

  private async providerResend(dispatch: DispatchRecord, bundle: CampaignBundle): Promise<void> {
    const { store } = this.deps;
    if (await store.hasProviderResend(dispatch.workspaceId, dispatch.campaignId)) {
      await store.release(dispatch, patchOf(dispatch, { resendState: "done" }));
      return;
    }
    // Recorded before the provider call: if this worker dies mid-call, the
    // sweep marks it unknown instead of a later tick creating a second resend.
    if (!(await store.markResendRunning(dispatch))) return;
    const subject = bundle.resend?.subject?.trim() || null;
    let result;
    try {
      result = await this.deps.providerResend(dispatch.workspaceId, bundle.campaign, subject);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : "The provider resend failed.";
      await store.release(dispatch, patchOf(dispatch, { resendState: "failed", lastError: message }));
      await store.patchCampaign(dispatch.workspaceId, dispatch.campaignId, { lastError: message });
      return;
    }
    await store.recordProviderResend(dispatch.workspaceId, dispatch.campaignId, {
      subject: subject ?? bundle.campaign.subject,
      ...result,
    });
    await store.release(
      dispatch,
      patchOf(dispatch, { resendState: result.sent ? "done" : "failed", lastError: result.error }),
    );
  }
}

/**
 * One run of the email send tick: sweeps dead claims, starts due resends to
 * non-openers, then works through due dispatches until `budgetMs` is nearly
 * spent. Safe to run concurrently with itself: every row is claimed with a
 * token first and the ledger never sends a recipient twice.
 */
export async function runEmailDispatchTick(
  deps: DispatchDeps,
  options: { budgetMs?: number } = {},
): Promise<DispatchTickReport> {
  const startedAt = deps.now();
  const budget = options.budgetMs ?? EMAIL_DISPATCH_BUDGET_MS;
  const runner = new Runner(deps, {
    now: deps.now,
    left: () => budget - (deps.now() - startedAt),
  });
  await runner.run();
  return runner.result();
}
