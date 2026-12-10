import "server-only";
import type { EmailProviderFieldSource } from "@systemcraft/shared";

/** Shown when a deterministic fake handled a call instead of a real provider. */
export const NO_CREDENTIAL_MESSAGE =
  "Connect a provider in Settings to perform this action for real.";

export type ConnectorCapabilities = {
  supportsSchedule: boolean;
  supportsMedia: boolean;
  supportsInsights: boolean;
};

/** Decrypted token material. Never persisted or returned by an API. */
export type ConnectorAuth = {
  accessToken: string;
  refreshToken?: string;
  accountId?: string;
  listId?: string;
  siteId?: string;
};

export type ConnectorResult = {
  simulated: boolean;
  raw: unknown;
};

export type ConnectorAccount = {
  externalId: string;
  name: string;
  capabilities: ConnectorCapabilities;
  raw: unknown;
};

export type PublishPostInput = {
  accountId: string;
  content: string;
  mediaUrls: readonly string[];
  scheduledAt?: string | null;
  /** Posted as the first comment where the network supports it. */
  firstComment?: string | null;
};

export type PostMetrics = {
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
};

/** What a connector reports after exchanging or refreshing tokens. */
export type RefreshedTokens = {
  accessToken: string;
  refreshToken?: string;
  /** Seconds until the access token expires. */
  expiresIn?: number;
};

export type PublishPostResult = ConnectorResult & {
  providerPostId: string | null;
  scheduled: boolean;
};

export type InsightsInput = {
  accountId?: string;
  targetId?: string;
  rangeDays?: number;
};

export type InsightsResult = ConnectorResult & {
  impressions: number;
  clicks: number;
  spend: number;
};

export interface SocialConnector {
  readonly simulated: boolean;
  readonly capabilities: ConnectorCapabilities;
  listAccounts(): Promise<ConnectorAccount[]>;
  publishPost(input: PublishPostInput): Promise<PublishPostResult>;
  getInsights(input: InsightsInput): Promise<InsightsResult>;
  /** Per-post engagement; absent when the network exposes none. */
  fetchPostMetrics?(input: {
    accountId: string;
    providerPostId: string;
  }): Promise<PostMetrics | null>;
}

export type UpsertContactInput = {
  email: string;
  userId?: string;
  subscribed?: boolean;
  attributes?: Record<string, string | number | boolean | null>;
};

export class EmailProviderUnsupportedError extends Error {
  readonly code = "email_provider_unsupported";

  constructor() {
    super("Email provider capability is unsupported.");
    this.name = "EmailProviderUnsupportedError";
  }
}

export class EmailProviderOutcomeUnknownError extends Error {
  readonly code = "email_provider_outcome_unknown";

  constructor() {
    super("Email provider outcome is unknown.");
    this.name = "EmailProviderOutcomeUnknownError";
  }
}

export type ProviderEmailContact = {
  email: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  attributes: Record<string, string | number | boolean | null>;
};

export type CampaignAudience =
  | { type: "resource"; kind: "list" | "segment"; id: string }
  | {
      type: "filter";
      filter: {
        match: "any";
        conditions: {
          type: "property";
          key: "email";
          operator: "equals";
          value: string;
        }[];
      };
    };

export type ProviderCampaignStatus =
  "scheduled" | "sending" | "sent" | "failed" | "unknown";

export type CreateCampaignInput = {
  name: string;
  subject: string;
  html: string;
  text?: string | null;
  senderName?: string | null;
  senderEmail?: string | null;
  listId?: string;
};

export type SendCampaignInput = {
  providerCampaignId: string;
  mode: "now" | "schedule";
  scheduledAt?: string;
  listId?: string;
  contactIds?: readonly string[];
};

export type EmailStatsResult = ConnectorResult & {
  sent: number;
  delivered?: number;
  opens: number;
  clicks: number;
  bounces?: number;
  unsubscribes?: number;
  series?: Record<string, number[]>;
};

export type SendTestEmailInput = {
  to: string;
  subject: string;
  html: string;
  text?: string | null;
};

/**
 * `simulated` = a fake handled the call and nothing was delivered.
 * `unsupported` = the provider has no single-address send for custom HTML.
 */
export type SendTestEmailResult = ConnectorResult &
  (
    { status: "sent" | "simulated" } | { status: "unsupported"; reason: string }
  );

export interface EmailProviderConnector {
  readonly simulated: boolean;
  /** One transactional message to one address. No campaign, list or contact is created. */
  sendTest(input: SendTestEmailInput): Promise<SendTestEmailResult>;
  upsertContact(input: UpsertContactInput): Promise<ConnectorResult>;
  listContactFields(input: {
    audienceId?: string;
  }): Promise<EmailProviderFieldSource>;
  findOrCreateCampaignAudience(input: {
    campaignId: string;
    attemptId: string;
    audienceId?: string;
    contacts: readonly ProviderEmailContact[];
  }): Promise<CampaignAudience>;
  findCampaignAudienceByAttemptId(input: {
    campaignId: string;
    attemptId: string;
    audienceId?: string;
  }): Promise<Extract<CampaignAudience, { type: "resource" }> | null>;
  createCampaign(
    input: CreateCampaignInput & {
      attemptId: string;
      audience: CampaignAudience;
    },
  ): Promise<{ providerCampaignId: string }>;
  createCampaign(
    input: CreateCampaignInput,
  ): Promise<ConnectorResult & { providerCampaignId: string }>;
  findCampaignByAttemptId(input: { attemptId: string }): Promise<{
    providerCampaignId: string;
    status: ProviderCampaignStatus;
  } | null>;
  getCampaignStatus(input: {
    providerCampaignId: string;
  }): Promise<ProviderCampaignStatus>;
  deleteCampaignAudience(
    audience: Extract<CampaignAudience, { type: "resource" }>,
  ): Promise<void>;
  renderCampaignToken(input: {
    namespace: "contact" | "custom_fields";
    key: string;
    providerFieldId?: string;
    fallback?: string;
    context: "subject" | "text" | "htmlText" | "htmlUrl";
  }): string | null;
  sendCampaign(input: SendCampaignInput): Promise<ConnectorResult>;
  getStats(input: { providerCampaignId: string }): Promise<EmailStatsResult>;
}

export type AdCampaign = {
  externalId: string;
  name: string;
  status: string;
  raw: unknown;
};

export interface AdConnector {
  readonly simulated: boolean;
  listAccounts(): Promise<ConnectorAccount[]>;
  listCampaigns(input: { accountId: string }): Promise<AdCampaign[]>;
  getInsights(input: InsightsInput): Promise<InsightsResult>;
}

export type SocialConnectorFactory = (auth: ConnectorAuth) => SocialConnector;
export type AdConnectorFactory = (auth: ConnectorAuth) => AdConnector;

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asNumber(value: unknown, fallback = 0): number {
  return asFiniteNumber(value) ?? fallback;
}

function providerError(provider: string, status: number, body: string): Error {
  const detail = body.trim().slice(0, 240);
  return new Error(
    detail
      ? `${provider} request failed (${status}): ${detail}`
      : `${provider} request failed (${status}).`,
  );
}

/** All provider calls go through here so error bodies never leak tokens. */
export function jsonRequest(
  provider: string,
  url: string,
  init: RequestInit,
): Promise<Record<string, unknown> | null>;
export function jsonRequest(
  provider: string,
  url: string,
  init: RequestInit,
  array: true,
): Promise<unknown[]>;
export async function jsonRequest(
  provider: string,
  url: string,
  init: RequestInit,
  array = false,
): Promise<Record<string, unknown> | unknown[] | null> {
  const response = await fetch(url, init);
  const body = await response.text();
  if (!response.ok) throw providerError(provider, response.status, body);
  if (!body) return array ? [] : null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!array) return asRecord(parsed);
    if (Array.isArray(parsed)) return parsed;
    throw new Error("Expected a streamed result array.");
  } catch {
    throw new Error(`${provider} returned an unreadable response.`);
  }
}

/** Like `jsonRequest`, but also returns the response headers (e.g. LinkedIn's `x-restli-id`). */
export async function jsonRequestWithHeaders(
  provider: string,
  url: string,
  init: RequestInit,
): Promise<{ body: Record<string, unknown>; headers: Headers; status: number }> {
  const response = await fetch(url, init);
  const text = await response.text();
  if (!response.ok) throw providerError(provider, response.status, text);
  if (!text) return { body: {}, headers: response.headers, status: response.status };
  try {
    return {
      body: asRecord(JSON.parse(text) as unknown),
      headers: response.headers,
      status: response.status,
    };
  } catch {
    throw new Error(`${provider} returned an unreadable response.`);
  }
}

/** Resolves after `ms`; tests can pass a no-op through `sleep` options. */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
