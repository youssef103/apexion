import "server-only";
import { ORPCError } from "@orpc/server";
import {
  activateEmailDispatch,
  contactEngagementHours,
  emailDeliveredLast60Days,
  emailSendCounts,
  getEmailCampaign,
  getEmailCampaignSettings,
  getEmailDispatch,
  getMailbox,
  MarketingEmailDispatchConflictError,
  trackEmailCampaignResend,
  type EmailDispatchRecord,
  type EmailSendRow,
} from "@systemcraft/db";
import {
  assignAbCohorts,
  EMAIL_DISPATCH_MODES,
  EMAIL_MODE_BLOCKER_MESSAGES,
  EMAIL_RESEND_STATES,
  emailChannelCapabilities,
  emailDispatchChannelSchema,
  emailDispatchPhaseSchema,
  emailModeBlocker,
  emailResendSupported,
  nextBatchSlot,
  nextRssRun,
  resendDueAt,
  SMART_SEND_MIN_DELIVERED,
  smartSendTimes,
  variantEmailContent,
  type ActivateEmailCampaignInput,
  type EmailDispatchChannel,
  type EmailSendProgress,
  type MarketingEmailDispatch,
} from "@systemcraft/shared";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "@/lib/marketing/connectors/registry";
import { fetchEmailFeed, prepareDispatchContent } from "./runtime";
import { audienceRecipients } from "./store";

function bad(message: string): never {
  throw new ORPCError("BAD_REQUEST", { message });
}

const EMPTY_PROGRESS: EmailSendProgress = {
  total: 0,
  pending: 0,
  held: 0,
  claimed: 0,
  sent: 0,
  failed: 0,
  skipped: 0,
  unknown: 0,
};

/** The API view of a dispatch: phase, timing, errors and ledger progress. */
export async function emailDispatchView(
  workspaceId: string,
  campaignId: string,
  record?: EmailDispatchRecord | null,
): Promise<MarketingEmailDispatch | null> {
  const dispatch = record ?? (await getEmailDispatch(workspaceId, campaignId));
  if (!dispatch) return null;
  const channel = emailDispatchChannelSchema.safeParse(dispatch.channel);
  const phase = emailDispatchPhaseSchema.safeParse(dispatch.phase);
  const mode = (EMAIL_DISPATCH_MODES as readonly string[]).includes(dispatch.mode)
    ? (dispatch.mode as MarketingEmailDispatch["mode"])
    : "track";
  const resendState = (EMAIL_RESEND_STATES as readonly string[]).includes(dispatch.resendState)
    ? (dispatch.resendState as MarketingEmailDispatch["resendState"])
    : "none";
  const [progress, resendProgress, settings] = await Promise.all([
    mode === "track" ? EMPTY_PROGRESS : emailSendCounts(campaignId, 0),
    ["sending", "done"].includes(resendState) && mode !== "track"
      ? emailSendCounts(campaignId, 1)
      : null,
    getEmailCampaignSettings(workspaceId, campaignId),
  ]);
  return {
    campaignId,
    mode,
    channel: channel.success ? channel.data : "mailbox",
    phase: phase.success ? phase.data : "failed",
    nextRunAt: dispatch.nextRunAt,
    lastError: dispatch.lastError,
    resendState,
    resendDueAt: dispatch.resendDueAt,
    winner: settings?.variants.find((v) => v.winner)?.label ?? null,
    progress,
    resendProgress,
  };
}

/**
 * Starts sending a draft with its saved batch, RSS, Smart Send or A/B
 * settings. Checks that the chosen channel can run the mode, that the content
 * resolves, and that someone can receive it, then writes the dispatch and the
 * per-recipient ledger in one transaction. Nothing is sent here: the tick does
 * that.
 */
export async function activateEmailCampaign(
  workspaceId: string,
  input: ActivateEmailCampaignInput,
  now = Date.now(),
): Promise<MarketingEmailDispatch> {
  const [campaign, settings] = await Promise.all([
    getEmailCampaign(workspaceId, input.id),
    getEmailCampaignSettings(workspaceId, input.id),
  ]);
  if (!campaign || !settings) {
    throw new ORPCError("NOT_FOUND", { message: "This email campaign doesn't exist." });
  }
  if (campaign.parentCampaignId) bad("A resend can't be started again.");

  const channel: EmailDispatchChannel = input.mailboxId ? "mailbox" : (input.provider ?? "brevo");
  if (input.mailboxId) {
    const mailbox = await getMailbox(workspaceId, input.mailboxId);
    if (!mailbox) bad("Choose a mailbox from this workspace.");
    if (mailbox.status !== "connected") bad("Reconnect this mailbox before sending from it.");
  } else if (!(await resolveConnectorAuth(workspaceId, channel, CREDENTIAL_KIND.email))) {
    bad("Connect this provider in Settings before sending with it.");
  }

  const schedule = settings.schedule;
  let mode: "batch" | "rss" | "smart" | "ab";
  if (settings.abTest) {
    if (schedule && schedule.mode !== "at") {
      bad("An A/B test sends at one time. Clear the batch, RSS or Smart Send settings, or turn the test off.");
    }
    if (settings.variants.length < 2) bad("An A/B test needs at least two variants.");
    mode = "ab";
  } else if (schedule && schedule.mode !== "at") {
    mode = schedule.mode;
  } else {
    bad("Save batch, RSS or Smart Send settings (or an A/B test) before starting.");
  }
  const blocker = emailModeBlocker(mode, channel);
  if (blocker) bad(EMAIL_MODE_BLOCKER_MESSAGES[blocker]);

  // Every body that will go out must resolve now, not fail mid-send.
  const bodies =
    mode === "ab"
      ? settings.variants.map((variant) => variantEmailContent(campaign, variant))
      : [variantEmailContent(campaign, null)];
  for (const body of bodies) {
    const prepared = await prepareDispatchContent(workspaceId, body);
    if (!prepared.ok) bad(prepared.error);
  }

  const recipients = await audienceRecipients(workspaceId, input.audience.contactIds);
  if (recipients.length === 0) {
    bad("None of the chosen contacts can get email (no address, or they unsubscribed).");
  }
  const row = (
    recipient: { contactId: string | null; email: string },
    dueAt: number,
    extra: Partial<EmailSendRow> = {},
  ): EmailSendRow => ({
    email: recipient.email,
    contactId: recipient.contactId,
    cohort: "main",
    variantLabel: null,
    status: "pending",
    dueAt: new Date(dueAt).toISOString(),
    ...extra,
  });

  let sends: EmailSendRow[] = [];
  let seenGuids: string[] = [];
  let nextRunAt: number;
  let phase: "active" | "testing" = "active";
  let state: Record<string, unknown> = {};

  switch (mode) {
    case "batch": {
      if (schedule?.mode !== "batch") bad("Save the batch settings first.");
      const first = nextBatchSlot(schedule, now);
      if (first === null) bad("The batch settings never allow a send. Check the days and window.");
      nextRunAt = first;
      sends = recipients.map((recipient) => row(recipient, first));
      state = { batch: 0, left: 0 };
      break;
    }
    case "smart": {
      if (schedule?.mode !== "smart") bad("Save the Smart Send settings first.");
      const [histograms, delivered] = await Promise.all([
        contactEngagementHours(workspaceId, schedule.timezone),
        emailDeliveredLast60Days(workspaceId),
      ]);
      const cohort = Array.from({ length: 24 }, (_, hour) =>
        [...histograms.values()].reduce((sum, h) => sum + (h[hour] ?? 0), 0),
      );
      const times = smartSendTimes({
        schedule,
        recipients: recipients.map((r) => ({
          key: r.email,
          histogram: r.contactId ? (histograms.get(r.contactId) ?? null) : null,
        })),
        cohort,
        delivered60d: delivered,
        minDelivered: SMART_SEND_MIN_DELIVERED,
        now,
      });
      sends = recipients.map((recipient) => row(recipient, times.get(recipient.email) ?? now));
      nextRunAt = Math.min(...sends.map((s) => Date.parse(s.dueAt)));
      state = { personalised: delivered >= SMART_SEND_MIN_DELIVERED };
      break;
    }
    case "ab": {
      const abTest = settings.abTest;
      if (!abTest) bad("Save the A/B test first.");
      const saved = schedule?.mode === "at" ? Date.parse(schedule.at) : Number.NaN;
      const requested = input.startAt ? Date.parse(input.startAt) : saved;
      const start = Number.isFinite(requested) && requested > now ? requested : now;
      const assignments = assignAbCohorts({
        seed: campaign.id,
        keys: recipients.map((r) => r.email),
        settings: abTest,
        variants: settings.variants,
      });
      if (!assignments) {
        bad(`An A/B test with ${settings.variants.length} variants needs at least ${settings.variants.length + 1} recipients.`);
      }
      sends = recipients.map((recipient) => {
        const assignment = assignments.get(recipient.email);
        return assignment?.cohort === "test"
          ? row(recipient, start, { cohort: "test", variantLabel: assignment.label })
          : row(recipient, start, { cohort: "holdout", status: "held" });
      });
      nextRunAt = start;
      phase = "testing";
      state = { startedAt: start };
      break;
    }
    case "rss": {
      if (schedule?.mode !== "rss") bad("Save the RSS settings first.");
      let items;
      try {
        items = await fetchEmailFeed(schedule.feedUrl);
      } catch (error) {
        bad(`Couldn't read the feed: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}.`);
      }
      // What is in the feed now counts as seen; only later items are sent.
      seenGuids = items.map((item) => item.guid).filter(Boolean);
      const next = nextRssRun(schedule, now);
      if (next === null) bad("The RSS settings never allow a send.");
      nextRunAt = next;
      state = { seeded: seenGuids.length };
      break;
    }
  }

  try {
    const record = await activateEmailDispatch(workspaceId, {
      campaignId: campaign.id,
      mode,
      channel,
      mailboxId: input.mailboxId ?? null,
      audience: [...new Set(input.audience.contactIds)],
      phase,
      nextRunAt: new Date(nextRunAt).toISOString(),
      state,
      sends,
      seenGuids,
    });
    const view = await emailDispatchView(workspaceId, campaign.id, record);
    if (!view) throw new Error("The dispatch could not be read back.");
    return view;
  } catch (error) {
    if (error instanceof MarketingEmailDispatchConflictError) {
      throw new ORPCError("CONFLICT", { message: error.message });
    }
    throw error;
  }
}

/**
 * Keeps the automatic resend of a campaign sent outside the tick (a provider
 * campaign, a mailbox queue) in step with its settings: due `afterHours`
 * after it went out when the channel can resend, `unsupported` otherwise.
 */
export async function syncCampaignResendTracking(workspaceId: string, campaignId: string): Promise<void> {
  const [campaign, settings, dispatch] = await Promise.all([
    getEmailCampaign(workspaceId, campaignId),
    getEmailCampaignSettings(workspaceId, campaignId),
    getEmailDispatch(workspaceId, campaignId),
  ]);
  if (!campaign || !settings || campaign.parentCampaignId) return;
  // A dispatch that is still sending sets its resend itself when it completes.
  if (dispatch && dispatch.mode !== "track" && dispatch.phase !== "done") return;
  const parsed = emailDispatchChannelSchema.safeParse(dispatch?.channel ?? campaign.provider);
  const enabled = settings.resend?.enabled ?? false;
  if (!parsed.success) {
    if (dispatch) await trackEmailCampaignResend(workspaceId, campaignId, { channel: dispatch.channel, dueAt: null, supported: true });
    return;
  }
  // Without a ledger (a provider list campaign or a mailbox queue) only a
  // provider-native resend can find the non-openers.
  const ledger = dispatch !== null && dispatch.mode !== "track";
  const supported = ledger
    ? emailResendSupported(parsed.data)
    : emailChannelCapabilities(parsed.data).nativeResend;
  const wentOut = campaign.sentAt ?? (campaign.status === "scheduled" ? campaign.scheduledAt : null);
  const dueAt = enabled && supported && wentOut && settings.resend ? resendDueAt(wentOut, settings.resend.afterHours) : null;
  if (!enabled && !dispatch) return;
  await trackEmailCampaignResend(workspaceId, campaignId, {
    channel: parsed.data,
    dueAt,
    supported: !enabled || supported,
  });
}
