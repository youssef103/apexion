import { z } from "zod";
import { marketingEmailProviderSchema } from "./marketing.ts";
import {
  EMAIL_WEEKDAYS,
  isValidIanaTimeZone,
  isoToZonedWallTime,
  zonedWallTimeToIso,
  type EmailAbSettings,
  type EmailSendSchedule,
  type EmailWeekday,
} from "./marketing-email-ops.ts";

/**
 * Runtime of the send modes beyond "now / at": batch, RSS, Smart Send, A/B
 * tests and automatic resend-to-unopened. The scheduled tick in the web app
 * runs them; everything here is pure so the tick, the API and the UI share
 * one set of rules and the rules are tested without a database.
 */

const idSchema = z.uuid();

// ---------------------------------------------------------------------------
// Channels and what each can do

/**
 * How an activated campaign reaches recipients: through a connected mailbox
 * or an email provider. Only `mailbox` and `brevo` can send one message per
 * recipient with our own content, which every mode below needs.
 */
export const EMAIL_DISPATCH_CHANNELS = [
  "mailbox",
  "brevo",
  "mailchimp",
  "loops",
  "customerio",
] as const;
export const emailDispatchChannelSchema = z.enum(EMAIL_DISPATCH_CHANNELS);
export type EmailDispatchChannel = z.infer<typeof emailDispatchChannelSchema>;

export type EmailChannelCapabilities = {
  /** One message per recipient with our own subject and HTML. */
  perRecipient: boolean;
  /** Opens and clicks per tag (variant), as the provider reports them. */
  variantStats: boolean;
  /** Which recipients opened, so non-openers can get a resend. */
  openTracking: boolean;
  /** The provider can resend a whole sent campaign to non-openers itself. */
  nativeResend: boolean;
};

const CAPABILITIES: Record<EmailDispatchChannel, EmailChannelCapabilities> = {
  // A mailbox sends real mail but reports nothing back: no opens, no clicks.
  mailbox: { perRecipient: true, variantStats: false, openTracking: false, nativeResend: false },
  // Brevo transactional email: per message, tagged, with tag statistics and events.
  brevo: { perRecipient: true, variantStats: true, openTracking: true, nativeResend: false },
  // List campaigns only.
  mailchimp: { perRecipient: false, variantStats: false, openTracking: false, nativeResend: true },
  loops: { perRecipient: false, variantStats: false, openTracking: false, nativeResend: false },
  customerio: { perRecipient: false, variantStats: false, openTracking: false, nativeResend: false },
};

export function emailChannelCapabilities(
  channel: EmailDispatchChannel,
): EmailChannelCapabilities {
  return CAPABILITIES[channel];
}

/** Modes the send tick runs. `now` is an RSS item; `track` only waits for a resend. */
export const EMAIL_DISPATCH_MODES = ["batch", "rss", "smart", "ab", "now", "track"] as const;
export type EmailDispatchMode = (typeof EMAIL_DISPATCH_MODES)[number];

export type EmailModeBlocker =
  | "needs_per_recipient"
  | "needs_variant_stats"
  | "needs_open_tracking";

/** Why `channel` cannot run `mode`, or null when it can. */
export function emailModeBlocker(
  mode: EmailDispatchMode,
  channel: EmailDispatchChannel,
): EmailModeBlocker | null {
  const caps = CAPABILITIES[channel];
  if (mode === "track") return null;
  if (!caps.perRecipient) return "needs_per_recipient";
  if (mode === "ab" && !caps.variantStats) return "needs_variant_stats";
  return null;
}

/** Whether automatic resend-to-unopened can run for a campaign sent on `channel`. */
export function emailResendSupported(channel: EmailDispatchChannel): boolean {
  const caps = CAPABILITIES[channel];
  return caps.nativeResend || (caps.perRecipient && caps.openTracking);
}

export const EMAIL_MODE_BLOCKER_MESSAGES: Record<EmailModeBlocker, string> = {
  needs_per_recipient:
    "This provider only sends whole-list campaigns, so it can't send in batches, per recipient or from a feed. Send through a mailbox or Brevo.",
  needs_variant_stats:
    "A/B tests need opens and clicks per variant. Mailboxes don't report them; send the test through Brevo.",
  needs_open_tracking:
    "Resending to non-openers needs open tracking. Mailboxes don't report opens; use Brevo or Mailchimp.",
};

// ---------------------------------------------------------------------------
// Activation (API)

export const activateEmailCampaignSchema = z
  .object({
    id: idSchema,
    /** Send through this mailbox (mutually exclusive with `provider`). */
    mailboxId: idSchema.optional(),
    provider: marketingEmailProviderSchema.optional(),
    audience: z.object({
      contactIds: z.array(idSchema).min(1).max(10_000),
    }),
    /** A/B tests only: when the test cohort goes out (default: the saved time, else now). */
    startAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((v) => (v.mailboxId ? !v.provider : !!v.provider), {
    error: "Choose either a mailbox or an email provider.",
    path: ["provider"],
  });
export type ActivateEmailCampaignInput = z.infer<typeof activateEmailCampaignSchema>;

export const EMAIL_DISPATCH_PHASES = [
  "active",
  "testing",
  "waiting",
  "winner",
  "resending",
  "paused",
  "done",
  "failed",
] as const;
export const emailDispatchPhaseSchema = z.enum(EMAIL_DISPATCH_PHASES);
export type EmailDispatchPhase = z.infer<typeof emailDispatchPhaseSchema>;

export const EMAIL_RESEND_STATES = [
  "none",
  "pending",
  "running",
  "sending",
  "done",
  "unsupported",
  "unknown",
  "failed",
] as const;
export type EmailResendState = (typeof EMAIL_RESEND_STATES)[number];

export const emailSendProgressSchema = z.object({
  total: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  held: z.number().int().nonnegative(),
  claimed: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  unknown: z.number().int().nonnegative(),
});
export type EmailSendProgress = z.infer<typeof emailSendProgressSchema>;

export const marketingEmailDispatchSchema = z.object({
  campaignId: idSchema,
  mode: z.enum(EMAIL_DISPATCH_MODES),
  channel: emailDispatchChannelSchema,
  phase: emailDispatchPhaseSchema,
  nextRunAt: z.string().nullable(),
  lastError: z.string().nullable(),
  resendState: z.enum(EMAIL_RESEND_STATES),
  resendDueAt: z.string().nullable(),
  winner: z.enum(["A", "B", "C"]).nullable(),
  progress: emailSendProgressSchema,
  resendProgress: emailSendProgressSchema.nullable(),
});
export type MarketingEmailDispatch = z.infer<typeof marketingEmailDispatchSchema>;

export const emailDispatchQuerySchema = z.object({ id: idSchema });

// ---------------------------------------------------------------------------
// Calendar helpers (DST-safe: every instant goes through the IANA zone)

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function localDate(instant: number, timeZone: string): string {
  return isoToZonedWallTime(new Date(instant).toISOString(), timeZone).slice(0, 10);
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(date: string): EmailWeekday {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  // getUTCDay: 0 = Sunday; EMAIL_WEEKDAYS starts on Monday.
  const index = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return EMAIL_WEEKDAYS[index] ?? "MON";
}

function wallInstant(date: string, time: string, timeZone: string): number {
  const iso = zonedWallTimeToIso(`${date}T${time}`, timeZone);
  return iso ? Date.parse(iso) : Number.NaN;
}

type BatchSchedule = Extract<EmailSendSchedule, { mode: "batch" }>;
type RssSchedule = Extract<EmailSendSchedule, { mode: "rss" }>;
type SmartSchedule = Extract<EmailSendSchedule, { mode: "smart" }>;

/**
 * The first instant at or after `from` (and the schedule start) that falls on
 * an allowed weekday and inside the sending window, in the schedule's zone.
 * Null when no such instant exists within two weeks (cannot happen with a
 * valid schedule, but never loops).
 */
export function nextBatchSlot(schedule: BatchSchedule, from: number): number | null {
  if (!isValidIanaTimeZone(schedule.timezone)) return null;
  const start = Date.parse(schedule.start);
  const at = Math.max(from, Number.isFinite(start) ? start : from);
  const firstDate = localDate(at, schedule.timezone);
  for (let offset = 0; offset <= 14; offset += 1) {
    const date = addDays(firstDate, offset);
    if (!schedule.days.includes(weekdayOf(date))) continue;
    const opens = wallInstant(date, schedule.window?.start ?? "00:00", schedule.timezone);
    const closes = schedule.window
      ? wallInstant(date, schedule.window.end, schedule.timezone)
      : wallInstant(addDays(date, 1), "00:00", schedule.timezone);
    if (!Number.isFinite(opens) || !Number.isFinite(closes)) continue;
    if (at < closes) return Math.max(at, opens);
  }
  return null;
}

/** Whether `instant` may carry batch mail (allowed day, inside the window, after start). */
export function isInsideBatchWindow(schedule: BatchSchedule, instant: number): boolean {
  return nextBatchSlot(schedule, instant) === instant;
}

/** The next RSS check strictly after `from`: daily or weekly at `time` in the zone. */
export function nextRssRun(schedule: RssSchedule, from: number): number | null {
  if (!isValidIanaTimeZone(schedule.timezone)) return null;
  const firstDate = localDate(from, schedule.timezone);
  for (let offset = 0; offset <= 8; offset += 1) {
    const date = addDays(firstDate, offset);
    if (schedule.frequency === "weekly" && weekdayOf(date) !== schedule.weekday) continue;
    const at = wallInstant(date, schedule.time, schedule.timezone);
    if (Number.isFinite(at) && at > from) return at;
  }
  return null;
}

/** Hour of day (0–23) of an instant in a zone. */
export function zonedHour(instant: number, timeZone: string): number {
  const wall = isoToZonedWallTime(new Date(instant).toISOString(), timeZone);
  return Number(wall.slice(11, 13)) || 0;
}

/** The busiest hour of a 24-slot histogram (earliest on ties), or null when empty. */
export function bestHourOf(histogram: readonly number[]): number | null {
  let best: number | null = null;
  for (let hour = 0; hour < 24; hour += 1) {
    const count = histogram[hour] ?? 0;
    if (count > 0 && (best === null || count > (histogram[best] ?? 0))) best = hour;
  }
  return best;
}

/** Below this many engagement events a contact's own hours are noise; the cohort decides. */
export const SMART_SEND_MIN_CONTACT_EVENTS = 3;
/** Used when neither the contact nor the workspace has any engagement history. */
export const SMART_SEND_DEFAULT_HOUR = 10;

/**
 * Picks each recipient's send instant inside the Smart Send window: the first
 * hourly slot whose local hour is their best hour, else the slot closest to it
 * (earliest on ties). Small senders (`delivered60d` under `minDelivered`) and
 * contacts with too little history get the cohort's best hour.
 */
export function smartSendTimes(input: {
  schedule: SmartSchedule;
  recipients: readonly { key: string; histogram: readonly number[] | null }[];
  cohort: readonly number[];
  delivered60d: number;
  minDelivered: number;
  now: number;
}): Map<string, number> {
  const start = Math.max(Date.parse(input.schedule.start), input.now);
  const slots = Array.from({ length: input.schedule.windowHours }, (_, k) => start + k * HOUR_MS);
  const hours = slots.map((slot) => zonedHour(slot, input.schedule.timezone));
  const cohortHour = bestHourOf(input.cohort) ?? SMART_SEND_DEFAULT_HOUR;
  const personal = input.delivered60d >= input.minDelivered;
  const slotFor = new Map<number, number>();
  const pick = (hour: number): number => {
    const cached = slotFor.get(hour);
    if (cached !== undefined) return cached;
    let bestIndex = 0;
    let bestDistance = 25;
    hours.forEach((h, index) => {
      const diff = Math.abs(h - hour);
      const distance = Math.min(diff, 24 - diff);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    const chosen = slots[bestIndex] ?? start;
    slotFor.set(hour, chosen);
    return chosen;
  };
  const result = new Map<string, number>();
  for (const recipient of input.recipients) {
    const events = recipient.histogram?.reduce((sum, n) => sum + n, 0) ?? 0;
    const own =
      personal && recipient.histogram && events >= SMART_SEND_MIN_CONTACT_EVENTS
        ? bestHourOf(recipient.histogram)
        : null;
    result.set(recipient.key, pick(own ?? cohortHour));
  }
  return result;
}

// ---------------------------------------------------------------------------
// A/B tests

/** FNV-1a: a stable, platform-independent shuffle key (not for security). */
export function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export type AbAssignment =
  | { cohort: "test"; label: "A" | "B" | "C" }
  | { cohort: "holdout" };

/** Largest-remainder split of `total` by basis-point weights, at least one each. */
export function splitByWeights(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || weights.length === 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const counts = exact.map((value) => Math.floor(value));
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    counts[index] = (counts[index] ?? 0) + 1;
    left -= 1;
  }
  // Every variant needs someone; take from the largest.
  for (let index = 0; index < counts.length; index += 1) {
    if ((counts[index] ?? 0) > 0) continue;
    const donor = counts.indexOf(Math.max(...counts));
    if ((counts[donor] ?? 0) <= 1) break;
    counts[donor] = (counts[donor] ?? 0) - 1;
    counts[index] = 1;
  }
  return counts;
}

/**
 * Deterministic test / holdout split: recipients are ordered by a hash of the
 * campaign id and their key, the first `testPercent` go to the test (split by
 * variant weights), the rest wait for the winner. Null when there are too few
 * recipients for every variant to reach at least one person and leave a
 * holdout.
 */
export function assignAbCohorts(input: {
  seed: string;
  keys: readonly string[];
  settings: Pick<EmailAbSettings, "testPercent">;
  variants: readonly { label: "A" | "B" | "C"; weightBp: number }[];
}): Map<string, AbAssignment> | null {
  const keys = [...new Set(input.keys)];
  const variants = input.variants;
  if (variants.length < 2 || keys.length < variants.length + 1) return null;
  const testSize = Math.min(
    keys.length - 1,
    Math.max(variants.length, Math.round((keys.length * input.settings.testPercent) / 100)),
  );
  const ordered = keys
    .map((key) => ({ key, rank: stableHash(`${input.seed}:${key}`) }))
    .sort((a, b) => a.rank - b.rank || (a.key < b.key ? -1 : 1));
  const counts = splitByWeights(testSize, variants.map((v) => v.weightBp));
  const result = new Map<string, AbAssignment>();
  let cursor = 0;
  variants.forEach((variant, index) => {
    for (let n = 0; n < (counts[index] ?? 0); n += 1) {
      const entry = ordered[cursor];
      cursor += 1;
      if (entry) result.set(entry.key, { cohort: "test", label: variant.label });
    }
  });
  for (; cursor < ordered.length; cursor += 1) {
    const entry = ordered[cursor];
    if (entry) result.set(entry.key, { cohort: "holdout" });
  }
  return result;
}

export type AbVariantStats = {
  label: "A" | "B" | "C";
  sent: number;
  opens: number;
  clicks: number;
};

/**
 * The winning variant by unique clicks or opens per message sent; the other
 * metric breaks ties, then the earlier label. Null when nothing was sent.
 */
export function pickAbWinner(
  stats: readonly AbVariantStats[],
  metric: EmailAbSettings["metric"],
): "A" | "B" | "C" | null {
  const scored = stats
    .filter((s) => s.sent > 0)
    .map((s) => ({
      label: s.label,
      primary: (metric === "clicks" ? s.clicks : s.opens) / s.sent,
      secondary: (metric === "clicks" ? s.opens : s.clicks) / s.sent,
    }))
    .sort(
      (a, b) =>
        b.primary - a.primary || b.secondary - a.secondary || a.label.localeCompare(b.label),
    );
  return scored[0]?.label ?? null;
}

/** Provider tag that groups one campaign's (variant's, round's) messages. */
export function emailDispatchTag(
  campaignId: string,
  options: { label?: string | null; round?: number } = {},
): string {
  const round = options.round && options.round > 0 ? `:r${options.round}` : "";
  const label = options.label ? `:${options.label}` : "";
  return `apx:${campaignId}${round}${label}`;
}

/** Stop retrying provider statistics this long after the test window closes. */
export const AB_STATS_GIVE_UP_MS = 24 * HOUR_MS;

// ---------------------------------------------------------------------------
// Content

export type EmailVariantContent = {
  subject: string;
  previewText: string | null;
  html: string | null;
  text: string | null;
};

/** A variant's subject and preview, plus its own HTML/text when it overrides the body. */
export function variantEmailContent(
  campaign: { subject: string; previewText: string | null; html: string; text: string | null },
  variant: EmailVariantContent | null,
): { subject: string; previewText: string | null; html: string; text: string | null } {
  if (!variant) {
    return {
      subject: campaign.subject,
      previewText: campaign.previewText,
      html: campaign.html,
      text: campaign.text,
    };
  }
  const ownBody = variant.html !== null && variant.html.trim().length > 0;
  return {
    subject: variant.subject,
    previewText: variant.previewText ?? campaign.previewText,
    html: ownBody ? (variant.html ?? "") : campaign.html,
    // A custom body without its own text gets one derived from its HTML later.
    text: ownBody ? variant.text : campaign.text,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Inbox preview text as the hidden first element of the body. */
export function withPreheader(html: string, previewText: string | null): string {
  const text = previewText?.trim();
  if (!text) return html;
  const block = `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:transparent;opacity:0">${escapeHtml(text)}</div>`;
  const body = /<body\b[^>]*>/i.exec(html);
  if (!body) return block + html;
  const at = body.index + body[0].length;
  return html.slice(0, at) + block + html.slice(at);
}

export type RssItemFields = { title: string; link: string; summary: string; image: string | null };

const RSS_TOKEN = /\{\{\s*rss\.(title|link|summary|image)\s*\}\}/g;

/** Whether the campaign content places feed fields itself. */
export function hasRssTokens(value: string): boolean {
  return new RegExp(RSS_TOKEN.source).test(value);
}

function safeHttpUrl(value: string | null): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

/**
 * Campaign content for one feed item: `{{rss.title}}`, `{{rss.link}}`,
 * `{{rss.summary}}` and `{{rss.image}}` are replaced (HTML-escaped in the
 * body; links only when http(s)). Content without those tokens gets the item
 * appended as a block, so a feed email always carries the item.
 */
export function renderRssItemContent(
  content: { subject: string; html: string; text: string | null },
  item: RssItemFields,
): { subject: string; html: string; text: string | null } {
  const link = safeHttpUrl(item.link);
  const image = safeHttpUrl(item.image);
  const plain = { title: item.title, link, summary: item.summary, image };
  const escaped = {
    title: escapeHtml(item.title),
    link: escapeHtml(link),
    summary: escapeHtml(item.summary),
    image: escapeHtml(image),
  };
  const fill = (value: string, values: Record<string, string>) =>
    value.replace(RSS_TOKEN, (_m, key: string) => values[key] ?? "");
  const subject = fill(content.subject, plain).replace(/\s+/g, " ").trim().slice(0, 300);
  let html = fill(content.html, escaped);
  if (!hasRssTokens(content.html)) {
    const block = `<div style="margin:24px 0;font-family:sans-serif">${
      image ? `<img src="${escaped.image}" alt="" style="max-width:100%;height:auto" />` : ""
    }<h2 style="margin:12px 0 8px">${
      link ? `<a href="${escaped.link}">${escaped.title}</a>` : escaped.title
    }</h2><p style="margin:0">${escaped.summary}</p></div>`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${block}</body>`) : html + block;
  }
  const text =
    content.text === null
      ? null
      : hasRssTokens(content.text)
        ? fill(content.text, plain)
        : `${content.text}\n\n${item.title}\n${link}\n${item.summary}`.trim();
  return { subject: subject || item.title.slice(0, 300) || "New post", html, text };
}

// ---------------------------------------------------------------------------
// Resend timing

export function resendDueAt(sentAt: string | number, afterHours: number): string | null {
  const sent = typeof sentAt === "number" ? sentAt : Date.parse(sentAt);
  if (!Number.isFinite(sent)) return null;
  return new Date(sent + afterHours * HOUR_MS).toISOString();
}

/** Opens/clicks history for Smart Send and A/B statistics windows (days, as providers take them). */
export function statsWindowDays(since: number, now: number): number {
  return Math.min(90, Math.max(1, Math.ceil((now - since) / DAY_MS) + 1));
}
