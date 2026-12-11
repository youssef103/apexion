import * as z from "zod";

export const MAX_MAILBOX_SIGNATURES = 30;

export const mailboxSignaturesSchema = z.object({
  revision: z.int().nonnegative().max(2_147_483_646),
  defaultId: z.uuid().nullable(),
  signatures: z.array(z.object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(4_000),
  })).max(MAX_MAILBOX_SIGNATURES),
}).superRefine(({ signatures, defaultId }, context) => {
  const ids = new Set(signatures.map(({ id }) => id));
  if (ids.size !== signatures.length) {
    context.addIssue({ code: "custom", path: ["signatures"], message: "Signature IDs must be unique." });
  }
  if (defaultId && !ids.has(defaultId)) {
    context.addIssue({ code: "custom", path: ["defaultId"], message: "Choose a saved signature." });
  }
});

export type MailboxSignatures = z.infer<typeof mailboxSignaturesSchema>;

/**
 * Where a mailbox lives. Outlook, Google and Yahoo connect with OAuth (Yahoo
 * then reads and sends over IMAP/SMTP with the token); IMAP is any
 * mailbox reachable over IMAP and SMTP; SMTP is a send-only service (Postmark,
 * SendGrid and similar relays); Resend sends by API and receives by webhook.
 */
export const MAILBOX_PROVIDERS = [
  "outlook",
  "google",
  "yahoo",
  "imap",
  "smtp",
  "resend",
] as const;
export const mailboxProviderSchema = z.enum(MAILBOX_PROVIDERS);
export type MailboxProvider = z.infer<typeof mailboxProviderSchema>;

export const OAUTH_MAILBOX_PROVIDERS = ["outlook", "google", "yahoo"] as const;
export const oauthMailboxProviderSchema = z.enum(OAUTH_MAILBOX_PROVIDERS);
export type OAuthMailboxProvider = z.infer<typeof oauthMailboxProviderSchema>;

export const MAILBOX_STATUSES = [
  "connected",
  "needs_reconnect",
  "disconnected",
] as const;
export const mailboxStatusSchema = z.enum(MAILBOX_STATUSES);
export type MailboxStatus = z.infer<typeof mailboxStatusSchema>;

export const MAILBOX_SEND_PURPOSES = [
  "reply",
  "booking",
  "workflow",
  "campaign",
] as const;
export const mailboxSendPurposeSchema = z.enum(MAILBOX_SEND_PURPOSES);
export type MailboxSendPurpose = z.infer<typeof mailboxSendPurposeSchema>;

/** True when the provider can read incoming mail for the Inbox. */
export function mailboxCanReceive(provider: MailboxProvider): boolean {
  switch (provider) {
    case "outlook":
    case "google":
    case "yahoo":
    case "imap":
    case "resend":
      return true;
    case "smtp":
      return false;
    default: {
      const unhandled: never = provider;
      return unhandled;
    }
  }
}

/**
 * Published rolling 24-hour sending limits, used as the default budget.
 * Providers change these without notice, so the owner can lower them.
 * Google Workspace: 2,000 messages a day (500 on trial and consumer Gmail).
 * Microsoft 365: 10,000 recipients a day, of which 2,000 may be external.
 * Yahoo publishes no fixed figure and throttles bulk-looking mail, so its
 * budget stays as conservative as a consumer IMAP account.
 */
export const MAILBOX_DEFAULT_DAILY_LIMIT: Record<MailboxProvider, number> = {
  google: 500,
  outlook: 2000,
  yahoo: 300,
  imap: 300,
  smtp: 1000,
  resend: 5000,
};
export const MAILBOX_MAX_DAILY_LIMIT: Record<MailboxProvider, number> = {
  google: 2000,
  outlook: 2000,
  yahoo: 500,
  imap: 10_000,
  smtp: 100_000,
  resend: 100_000,
};
/** Messages a minute a mailbox may send; Microsoft 365 allows 30. */
export const MAILBOX_PER_MINUTE: Record<MailboxProvider, number> = {
  google: 20,
  outlook: 30,
  yahoo: 20,
  imap: 20,
  smtp: 60,
  resend: 60,
};

// ---------------------------------------------------------------------------
// Credentials (server only; never returned to a client)

const tlsEndpointSchema = z.object({
  host: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65_535),
  /** true: TLS from the first byte (993/465). false: STARTTLS is required. */
  secure: z.boolean(),
});
export type MailServerEndpoint = z.infer<typeof tlsEndpointSchema>;

const oauthCredentialsShape = {
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Epoch milliseconds. */
  expiresAt: z.number(),
};

export const mailboxCredentialsSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("outlook"), ...oauthCredentialsShape }),
  z.object({ provider: z.literal("google"), ...oauthCredentialsShape }),
  z.object({ provider: z.literal("yahoo"), ...oauthCredentialsShape }),
  z.object({
    provider: z.literal("imap"),
    imap: tlsEndpointSchema,
    smtp: tlsEndpointSchema,
    username: z.string().min(1).max(254),
    password: z.string().min(1).max(512),
  }),
  z.object({
    provider: z.literal("smtp"),
    smtp: tlsEndpointSchema,
    username: z.string().min(1).max(254),
    password: z.string().min(1).max(512),
  }),
  z.object({
    provider: z.literal("resend"),
    apiKey: z.string().min(1),
    webhookSecret: z.string().min(1),
  }),
]);
export type MailboxCredentials = z.infer<typeof mailboxCredentialsSchema>;

// ---------------------------------------------------------------------------
// Owner-facing shapes

export const mailboxSchema = z.object({
  id: z.uuid(),
  provider: mailboxProviderSchema,
  address: z.string(),
  displayName: z.string().nullable(),
  status: mailboxStatusSchema,
  statusDetail: z.string().nullable(),
  isDefault: z.boolean(),
  canReceive: z.boolean(),
  inboundFolderId: z.string().nullable(),
  inboundFolderName: z.string().nullable(),
  agentAutoReply: z.boolean(),
  dailySendLimit: z.number().int(),
  maxDailySendLimit: z.number().int(),
  campaignSharePercent: z.number().int(),
  /** Messages sent in the last 24 hours, and how many of them were campaign mail. */
  sentLast24h: z.number().int(),
  campaignSentLast24h: z.number().int(),
  /** Resend only: where to point its inbound webhook. */
  webhookUrl: z.string().nullable(),
  lastSyncedAt: z.string().nullable(),
  connectedAt: z.string(),
});
export type Mailbox = z.infer<typeof mailboxSchema>;

export const mailboxListSchema = z.object({
  items: z.array(mailboxSchema),
  outlookConfigured: z.boolean(),
  googleConfigured: z.boolean(),
  yahooConfigured: z.boolean(),
});

export const mailboxFolderSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type MailboxFolder = z.infer<typeof mailboxFolderSchema>;

const displayNameSchema = z.string().trim().max(120).optional();
const mailboxAddressSchema = z.email().max(254);

export const connectImapMailboxSchema = z.object({
  address: mailboxAddressSchema,
  displayName: displayNameSchema,
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(512),
  imap: tlsEndpointSchema,
  smtp: tlsEndpointSchema,
});
export type ConnectImapMailboxInput = z.infer<typeof connectImapMailboxSchema>;

export const connectSmtpMailboxSchema = z.object({
  address: mailboxAddressSchema,
  displayName: displayNameSchema,
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(512),
  smtp: tlsEndpointSchema,
});
export type ConnectSmtpMailboxInput = z.infer<typeof connectSmtpMailboxSchema>;

export const connectResendMailboxSchema = z.object({
  address: mailboxAddressSchema,
  displayName: displayNameSchema,
  apiKey: z.string().trim().min(1).max(200),
  webhookSecret: z.string().trim().min(1).max(200),
});
export type ConnectResendMailboxInput = z.infer<
  typeof connectResendMailboxSchema
>;

export const mailboxIdSchema = z.object({ mailboxId: z.uuid() });

export const updateMailboxSchema = z.object({
  mailboxId: z.uuid(),
  displayName: z.string().trim().max(120).nullable().optional(),
  /** null stops the Inbox from reading this mailbox. */
  inboundFolder: mailboxFolderSchema.nullable().optional(),
  agentAutoReply: z.boolean().optional(),
  dailySendLimit: z.number().int().min(1).max(100_000).optional(),
  campaignSharePercent: z.number().int().min(0).max(95).optional(),
});
export type UpdateMailboxInput = z.infer<typeof updateMailboxSchema>;

export const MAILBOX_CONNECTION_FAILURES = [
  "login",
  "unreachable",
  "blocked_host",
  "tls",
  "address_taken",
  "provider",
] as const;
export type MailboxConnectionFailure =
  (typeof MAILBOX_CONNECTION_FAILURES)[number];

// ---------------------------------------------------------------------------
// Campaign sending through a mailbox

export const mailboxCampaignPlanSchema = z.object({
  mailboxId: z.uuid(),
  recipients: z.number().int(),
  /** Campaign messages the mailbox can still send in the current 24 hours. */
  availableNow: z.number().int(),
  /** Campaign messages a full day allows. */
  perDay: z.number().int(),
  /** Whole days the campaign will take, counting today. */
  days: z.number().int(),
  throttled: z.boolean(),
});
export type MailboxCampaignPlan = z.infer<typeof mailboxCampaignPlanSchema>;

export const mailboxCampaignProgressSchema = z.object({
  campaignId: z.uuid(),
  mailboxId: z.uuid().nullable(),
  pending: z.number().int(),
  sent: z.number().int(),
  failed: z.number().int(),
});
export type MailboxCampaignProgress = z.infer<
  typeof mailboxCampaignProgressSchema
>;

// ---------------------------------------------------------------------------
// Signed requests from the jobs function

/** Path of the web route the workflow "Send email" step calls. */
export const WORKFLOW_SEND_EMAIL_PATH = "/api/internal/mailboxes/workflow-send";
/** Path of the web route the mailbox schedule calls every few minutes. */
export const MAILBOX_TICK_PATH = "/api/internal/mailboxes/tick";

export const workflowSendEmailRequestSchema = z.object({
  workspaceId: z.uuid(),
  idempotencyKey: z.string().min(1).max(300),
  /** A mailbox address of the workspace; empty uses the default mailbox. */
  mailbox: z.string().max(254),
  to: z.email().max(254),
  subject: z.string().trim().min(1).max(300),
  body: z.string().min(1).max(50_000),
  expiresAt: z.number().int(),
});
export type WorkflowSendEmailRequest = z.infer<
  typeof workflowSendEmailRequestSchema
>;

/** Path of the web route the workflow SMS and WhatsApp steps call. */
export const WORKFLOW_SEND_MESSAGE_PATH =
  "/api/internal/channels/workflow-send";

export const workflowSendMessageRequestSchema = z.object({
  workspaceId: z.uuid(),
  idempotencyKey: z.string().min(1).max(300),
  channel: z.enum(["sms", "whatsapp"]),
  /** A phone number; the route normalizes it for the provider. */
  to: z.string().min(5).max(40),
  body: z.string().min(1).max(1600),
  expiresAt: z.number().int(),
});
export type WorkflowSendMessageRequest = z.infer<
  typeof workflowSendMessageRequestSchema
>;

export const workflowSendEmailResultSchema = z.object({
  status: z.enum(["sent", "duplicate", "skipped", "failed"]),
  detail: z.string(),
});
export type WorkflowSendEmailResult = z.infer<
  typeof workflowSendEmailResultSchema
>;
