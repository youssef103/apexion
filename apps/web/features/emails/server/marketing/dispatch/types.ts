import type {
  EmailAbSettings,
  EmailDispatchChannel,
  EmailResendSettings,
  EmailSendSchedule,
} from "@systemcraft/shared";

/**
 * Ports of the email send tick. The engine only talks to these, so it runs
 * against Postgres and real providers in production and against in-memory
 * fakes in tests (where nothing is ever sent).
 */

export type DispatchRecord = {
  id: string;
  workspaceId: string;
  campaignId: string;
  mode: string;
  channel: string;
  mailboxId: string | null;
  phase: string;
  audience: string[];
  state: Record<string, unknown>;
  nextRunAt: string | null;
  claimToken: string;
  resendState: string;
  resendDueAt: string | null;
  lastError: string | null;
};

export type DispatchPatch = {
  phase: string;
  nextRunAt: string | null;
  state: Record<string, unknown>;
  lastError: string | null;
  resendState: string;
  resendDueAt: string | null;
};

export type LedgerRow = {
  email: string;
  contactId: string | null;
  cohort: "test" | "main" | "holdout";
  variantLabel: "A" | "B" | "C" | null;
  status: "pending" | "held";
  dueAt: string;
};

export type ClaimedSend = {
  id: string;
  contactId: string | null;
  email: string;
  cohort: string;
  variantLabel: string | null;
  claimToken: string;
};

export type SendOutcome =
  | { status: "sent"; providerMessageId: string | null }
  | { status: "failed" | "skipped" | "unknown"; error: string }
  | { status: "pending" };

export type SendCounts = {
  total: number;
  pending: number;
  held: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  unknown: number;
};

export type DispatchVariant = {
  label: "A" | "B" | "C";
  subject: string;
  previewText: string | null;
  html: string | null;
  text: string | null;
  weightBp: number;
  winner: boolean;
};

export type DispatchCampaign = {
  id: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  senderName: string | null;
  senderEmail: string | null;
  status: string;
  folderId: string | null;
  provider: string | null;
  providerCampaignId: string | null;
  sentAt: string | null;
  lastError: string | null;
};

export type CampaignBundle = {
  campaign: DispatchCampaign;
  schedule: EmailSendSchedule | null;
  abTest: EmailAbSettings | null;
  variants: DispatchVariant[];
  resend: EmailResendSettings | null;
};

export type Recipient = { contactId: string | null; email: string };

export type RssChildInput = {
  parentCampaignId: string;
  itemGuid: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  senderName: string | null;
  senderEmail: string | null;
  folderId: string | null;
  channel: string;
  mailboxId: string | null;
  sends: LedgerRow[];
};

export type CampaignStatePatch = {
  status?: "scheduled" | "sending" | "sent" | "failed";
  lastError?: string | null;
  sentAt?: string | null;
};

export interface DispatchStore {
  /** Ends claims whose worker died; returns the provider resends it stopped. */
  sweep(): Promise<{ sends: number; resends: { workspaceId: string; campaignId: string }[] }>;
  claimDispatches(limit: number, leaseSeconds: number): Promise<DispatchRecord[]>;
  claimResends(limit: number, leaseSeconds: number): Promise<DispatchRecord[]>;
  release(dispatch: DispatchRecord, patch: DispatchPatch): Promise<boolean>;
  markResendRunning(dispatch: DispatchRecord): Promise<boolean>;
  loadCampaign(workspaceId: string, campaignId: string): Promise<CampaignBundle | null>;
  patchCampaign(workspaceId: string, campaignId: string, patch: CampaignStatePatch): Promise<void>;
  claimSends(
    campaignId: string,
    input: { round: number; cohort: string | null; limit: number },
  ): Promise<ClaimedSend[]>;
  finishSend(send: ClaimedSend, outcome: SendOutcome): Promise<void>;
  counts(campaignId: string, round: number): Promise<SendCounts>;
  nextDueAt(campaignId: string, round: number): Promise<string | null>;
  suppressed(workspaceId: string, contactIds: readonly string[]): Promise<Set<string>>;
  releaseHoldout(campaignId: string, label: string): Promise<number>;
  setWinner(
    workspaceId: string,
    campaignId: string,
    label: string,
    stats: readonly { label: string; sent: number; opens: number; clicks: number }[],
  ): Promise<void>;
  insertSends(workspaceId: string, campaignId: string, round: number, rows: readonly LedgerRow[]): Promise<number>;
  sentRecipients(campaignId: string, round: number): Promise<Recipient[]>;
  audienceRecipients(workspaceId: string, contactIds: readonly string[]): Promise<Recipient[]>;
  createRssChild(workspaceId: string, input: RssChildInput): Promise<string | null>;
  hasProviderResend(workspaceId: string, campaignId: string): Promise<boolean>;
  recordProviderResend(
    workspaceId: string,
    campaignId: string,
    result: { subject: string; providerCampaignId: string; sent: boolean; error: string | null },
  ): Promise<void>;
}

export type ChannelMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Groups the message for provider statistics (campaign, round, variant). */
  tag: string;
  /** Same key, same message: the channel must not send it twice. */
  idempotencyKey: string;
  senderName: string | null;
  senderEmail: string | null;
};

/**
 * - `failed`: the provider refused it; it was not sent.
 * - `unknown`: it may have been sent (timeout, 5xx); never retried.
 * - `deferred`: not sent, try later (daily limit, rate limit).
 * - `down`: not sent, the channel can't send now (disconnected, bad key).
 */
export type ChannelSendResult =
  | { status: "sent"; messageId: string | null }
  | { status: "failed" | "unknown" | "deferred" | "down"; error: string };

export type VariantStats = { sent: number; opens: number; clicks: number };

export interface RecipientChannel {
  readonly channel: EmailDispatchChannel;
  /** Messages the channel may still send now (provider daily limit / mailbox budget). */
  remaining(): Promise<number>;
  send(message: ChannelMessage): Promise<ChannelSendResult>;
  /** Unique opens (no machine opens where the provider separates them) and clicks per tag. */
  variantStats?(tags: readonly string[], sinceDays: number): Promise<Map<string, VariantStats>>;
  /** Addresses that opened messages with this tag. */
  openedEmails?(tag: string, sinceDays: number): Promise<Set<string>>;
}

export type PreparedContent = { subject: string; html: string; text: string };

export type FeedItemLike = {
  guid: string;
  title: string;
  link: string;
  summary: string;
  image: string | null;
};

export type DispatchDeps = {
  store: DispatchStore;
  channelFor(dispatch: DispatchRecord): Promise<RecipientChannel | { error: string }>;
  /** Merge fields, preview text and the plain-text part; an error stops the campaign. */
  prepareContent(
    workspaceId: string,
    content: { subject: string; html: string; text: string | null; previewText: string | null },
  ): Promise<{ ok: true; content: PreparedContent } | { ok: false; error: string }>;
  /** Fills one recipient's own merge fields into prepared content; absent, content goes out as prepared. */
  personalize?(
    workspaceId: string,
    recipient: { contactId: string | null; email: string },
    content: PreparedContent,
  ): Promise<PreparedContent>;
  fetchFeed(url: string): Promise<FeedItemLike[]>;
  /** Provider-native resend to non-openers (Mailchimp). */
  providerResend(
    workspaceId: string,
    campaign: DispatchCampaign,
    subject: string | null,
  ): Promise<{ providerCampaignId: string; sent: boolean; error: string | null }>;
  now(): number;
  log?(event: string, data: Record<string, unknown>): void;
};
