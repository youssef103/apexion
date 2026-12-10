import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar, asVarcharOrNull } from "../varchar";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type MarketingEmailTemplateRecord = {
  id: string;
  workspaceId: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingEmailStatsRecord = {
  sent: number;
  delivered?: number;
  opens: number;
  clicks: number;
  bounces?: number;
  unsubscribes?: number;
  series?: Record<string, number[]>;
};

export type MarketingEmailKind = "campaign" | "sequence";
export type MarketingEmailStatus =
  "draft" | "scheduled" | "sending" | "sent" | "failed";

export type MarketingEmailCampaignRecord = {
  id: string;
  workspaceId: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  senderName: string | null;
  senderEmail: string | null;
  kind: MarketingEmailKind;
  status: MarketingEmailStatus;
  provider: string | null;
  providerCampaignId: string | null;
  scheduledAt: string | null;
  sentAt: string | null;
  stats: MarketingEmailStatsRecord | null;
  lastError: string | null;
  folderId: string | null;
  parentCampaignId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingEmailStatistics = {
  delivered: number;
  bounced: number;
  unsubscribed: number;
  spamComplaints: number;
  openRate: number;
  clickRate: number;
  byKind: { label: string; value: number }[];
  campaignsWithStats: number;
};

export type EmailStatisticsRange = "7d" | "30d" | "90d";

export type MarketingEmailTemplateCreate = {
  name: string;
  subject: string;
  html: string;
  text?: string | null;
  folderId?: string | null;
};

export type MarketingEmailTemplateUpdate = {
  name?: string;
  subject?: string;
  html?: string;
  text?: string | null;
  folderId?: string | null;
};

export type MarketingEmailCampaignCreate = {
  name: string;
  subject: string;
  html: string;
  text?: string | null;
  previewText?: string | null;
  senderName?: string | null;
  senderEmail?: string | null;
  kind?: MarketingEmailKind;
  folderId?: string | null;
};

export type MarketingEmailCampaignUpdate = {
  name?: string;
  subject?: string;
  html?: string;
  text?: string | null;
  previewText?: string | null;
  senderName?: string | null;
  senderEmail?: string | null;
  kind?: MarketingEmailKind;
  folderId?: string | null;
};

export type MarketingEmailCampaignStatePatch = {
  status?: MarketingEmailStatus;
  provider?: string | null;
  providerCampaignId?: string | null;
  scheduledAt?: string | null;
  sentAt?: string | null;
  stats?: MarketingEmailStatsRecord | null;
  lastError?: string | null;
};

const templateFields = [
  "id",
  "workspaceId",
  "name",
  "subject",
  "html",
  "text",
  "folderId",
  "createdAt",
  "updatedAt",
] as const;

const campaignFields = [
  "id",
  "workspaceId",
  "name",
  "subject",
  "html",
  "text",
  "previewText",
  "senderName",
  "senderEmail",
  "kind",
  "status",
  "provider",
  "providerCampaignId",
  "scheduledAt",
  "sentAt",
  "stats",
  "lastError",
  "folderId",
  "parentCampaignId",
  "createdAt",
  "updatedAt",
] as const;

type TemplateRow = {
  id: string;
  workspaceId: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  folderId: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

type CampaignRow = {
  id: string;
  workspaceId: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  senderName: string | null;
  senderEmail: string | null;
  kind: MarketingEmailKind;
  status: MarketingEmailStatus;
  provider: string | null;
  providerCampaignId: string | null;
  scheduledAt: { toString(): string } | null;
  sentAt: { toString(): string } | null;
  stats: unknown;
  lastError: string | null;
  folderId: string | null;
  parentCampaignId: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toTemplateRecord(row: TemplateRow): MarketingEmailTemplateRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    subject: row.subject,
    html: row.html,
    text: row.text,
    folderId: row.folderId,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toCampaignRecord(row: CampaignRow): MarketingEmailCampaignRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    subject: row.subject,
    html: row.html,
    text: row.text,
    previewText: row.previewText,
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    kind: row.kind,
    status: row.status,
    provider: row.provider,
    providerCampaignId: row.providerCampaignId,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toString() : null,
    sentAt: row.sentAt ? row.sentAt.toString() : null,
    stats: row.stats as MarketingEmailStatsRecord | null,
    lastError: row.lastError,
    folderId: row.folderId,
    parentCampaignId: row.parentCampaignId,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** `undefined` = any folder, `"none"` = outside every folder, else that folder. */
function matchesFolder(filter: string | undefined, folderId: string | null) {
  if (filter === undefined) return true;
  if (filter === "none") return folderId === null;
  return folderId === filter;
}

// ---------------------------------------------------------------------------
// Email templates

export async function listEmailTemplates(
  workspaceId: string,
  input: { page: number; pageSize: number; search?: string; folderId?: string },
): Promise<PageResult<MarketingEmailTemplateRecord>> {
  const rows = await getDb()
    .orm.public.MarketingEmailTemplate.select(...templateFields)
    .where({ workspaceId })
    .orderBy((t) => t.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toTemplateRecord(row as TemplateRow))
    .filter(
      (row) =>
        matchesFolder(input.folderId, row.folderId) &&
        matchesSearch(input.search, row.name, row.subject),
    );
  return pageOf(items, input.page, input.pageSize);
}

export async function getEmailTemplate(
  workspaceId: string,
  id: string,
): Promise<MarketingEmailTemplateRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailTemplate.select(...templateFields)
    .where({ id, workspaceId })
    .first();
  return row ? toTemplateRecord(row as TemplateRow) : null;
}

export async function createEmailTemplate(
  workspaceId: string,
  input: MarketingEmailTemplateCreate,
): Promise<MarketingEmailTemplateRecord> {
  const row = await getDb()
    .orm.public.MarketingEmailTemplate.select(...templateFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      subject: input.subject,
      html: input.html,
      text: input.text ?? null,
      folderId: input.folderId ?? null,
    });
  return toTemplateRecord(row as TemplateRow);
}

export async function updateEmailTemplate(
  workspaceId: string,
  id: string,
  patch: MarketingEmailTemplateUpdate,
): Promise<MarketingEmailTemplateRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailTemplate.select(...templateFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<120>(patch.name) } : {}),
      ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
      ...(patch.html !== undefined ? { html: patch.html } : {}),
      ...(patch.text !== undefined ? { text: patch.text } : {}),
      ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
    });
  return row ? toTemplateRecord(row as TemplateRow) : null;
}

export async function deleteEmailTemplate(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingEmailTemplate.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingEmailTemplate.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Email campaigns

export async function listEmailCampaigns(
  workspaceId: string,
  input: {
    page: number;
    pageSize: number;
    search?: string;
    kind?: MarketingEmailCampaignRecord["kind"];
    status?: MarketingEmailCampaignRecord["status"];
    folderId?: string;
  },
): Promise<PageResult<MarketingEmailCampaignRecord>> {
  const rows = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .where({ workspaceId })
    .orderBy((c) => c.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toCampaignRecord(row as CampaignRow))
    .filter(
      (row) =>
        (!input.kind || row.kind === input.kind) &&
        (!input.status || row.status === input.status) &&
        matchesFolder(input.folderId, row.folderId) &&
        matchesSearch(input.search, row.name, row.subject, row.previewText),
    );
  return pageOf(items, input.page, input.pageSize);
}

export async function getEmailCampaign(
  workspaceId: string,
  id: string,
): Promise<MarketingEmailCampaignRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .first();
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export async function createEmailCampaign(
  workspaceId: string,
  input: MarketingEmailCampaignCreate,
): Promise<MarketingEmailCampaignRecord> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .create({
      workspaceId,
      name: asVarchar<160>(input.name),
      subject: input.subject,
      html: input.html,
      text: input.text ?? null,
      previewText: input.previewText ?? null,
      senderName: input.senderName ?? null,
      senderEmail: input.senderEmail ?? null,
      kind: input.kind ?? "campaign",
      folderId: input.folderId ?? null,
    });
  return toCampaignRecord(row as CampaignRow);
}

export async function updateEmailCampaign(
  workspaceId: string,
  id: string,
  patch: MarketingEmailCampaignUpdate,
): Promise<MarketingEmailCampaignRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<160>(patch.name) } : {}),
      ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
      ...(patch.html !== undefined ? { html: patch.html } : {}),
      ...(patch.text !== undefined ? { text: patch.text } : {}),
      ...(patch.previewText !== undefined
        ? { previewText: patch.previewText }
        : {}),
      ...(patch.senderName !== undefined
        ? { senderName: patch.senderName }
        : {}),
      ...(patch.senderEmail !== undefined
        ? { senderEmail: patch.senderEmail }
        : {}),
      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
      ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
    });
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export async function patchEmailCampaignState(
  workspaceId: string,
  id: string,
  patch: MarketingEmailCampaignStatePatch,
): Promise<MarketingEmailCampaignRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.provider !== undefined
        ? { provider: asVarcharOrNull<40>(patch.provider) }
        : {}),
      ...(patch.providerCampaignId !== undefined
        ? { providerCampaignId: patch.providerCampaignId }
        : {}),
      ...(patch.scheduledAt !== undefined
        ? {
            scheduledAt: patch.scheduledAt
              ? Temporal.Instant.from(patch.scheduledAt)
              : null,
          }
        : {}),
      ...(patch.sentAt !== undefined
        ? { sentAt: patch.sentAt ? Temporal.Instant.from(patch.sentAt) : null }
        : {}),
      ...(patch.stats !== undefined
        ? { stats: (patch.stats === null ? null : patch.stats) as JsonValue }
        : {}),
      ...(patch.lastError !== undefined ? { lastError: patch.lastError } : {}),
    });
  return row ? toCampaignRecord(row as CampaignRow) : null;
}

export type EmailAudienceCleanupRow = {
  workspaceId: string;
  campaignId: string;
  provider: string;
  providerCampaignId: string | null;
  providerSendAttemptId: string;
  providerAudienceId: string;
  providerAudienceKind: string;
  status: string;
  scheduledAt: string | null;
};

const cleanupResult = {
  workspace_id: "pg/text@1",
  campaign_id: "pg/text@1",
  provider: "pg/text@1",
  provider_campaign_id: { codecId: "pg/text@1", nullable: true },
  provider_send_attempt_id: "pg/text@1",
  provider_audience_id: "pg/text@1",
  provider_audience_kind: "pg/text@1",
  status: "pg/text@1",
  scheduled_at: { codecId: "pg/text@1", nullable: true },
} as const;

type CleanupQueryRow = {
  workspace_id: string; campaign_id: string; provider: string;
  provider_campaign_id: string | null; provider_send_attempt_id: string;
  provider_audience_id: string; provider_audience_kind: string;
  status: string; scheduled_at: string | null;
};

function toCleanupRow(row: CleanupQueryRow): EmailAudienceCleanupRow {
  return { workspaceId: row.workspace_id, campaignId: row.campaign_id,
    provider: row.provider, providerCampaignId: row.provider_campaign_id,
    providerSendAttemptId: row.provider_send_attempt_id,
    providerAudienceId: row.provider_audience_id, providerAudienceKind: row.provider_audience_kind,
    status: row.status, scheduledAt: row.scheduled_at };
}

export async function claimEmailCampaignSend(input: {
  workspaceId: string; campaignId: string; provider: string; attemptId: string;
}): Promise<MarketingEmailCampaignRecord | null> {
  const db = getDb();
  const plan = db.raw.sql`UPDATE marketing_email_campaigns SET status = 'sending', provider = ${input.provider},
    provider_send_attempt_id = ${input.attemptId}, provider_campaign_id = NULL,
    provider_audience_id = NULL, provider_audience_kind = NULL, audience_cleanup_state = 'none', audience_cleanup_claim_id = NULL,
    scheduled_at = NULL, sent_at = NULL, last_error = NULL, updated_at = now()
    WHERE workspace_id = ${input.workspaceId}::uuid AND id = ${input.campaignId}::uuid
    AND status IN ('draft', 'failed') AND audience_cleanup_state IN ('none', 'done')
    AND (provider_send_attempt_id IS NULL OR provider_send_attempt_id <> ${input.attemptId}) RETURNING id`
    .returnsRow({ id: "pg/uuid@1" }).build();
  const [row] = await db.runtime().query(plan);
  return row ? getEmailCampaign(input.workspaceId, input.campaignId) : null;
}

export async function saveEmailCampaignAudience(input: {
  workspaceId: string; campaignId: string; attemptId: string;
  audience: { id: string; kind: string };
}): Promise<MarketingEmailCampaignRecord | null> {
  const db = getDb();
  const plan = db.raw.sql`UPDATE marketing_email_campaigns SET provider_audience_id = ${input.audience.id},
    provider_audience_kind = ${input.audience.kind}, audience_cleanup_state = 'pending', updated_at = now()
    WHERE workspace_id = ${input.workspaceId}::uuid AND id = ${input.campaignId}::uuid
    AND provider_send_attempt_id = ${input.attemptId} AND status = 'sending' AND audience_cleanup_state = 'none'
    RETURNING id`.returnsRow({ id: "pg/uuid@1" }).build();
  const [row] = await db.runtime().query(plan);
  return row ? getEmailCampaign(input.workspaceId, input.campaignId) : null;
}

export async function listDueEmailAudienceCleanup(input: {
  now: string; staleCheckingBefore: string; limit: number;
}): Promise<EmailAudienceCleanupRow[]> {
  const db = getDb();
  const limit = Math.max(0, Math.min(50, Math.trunc(input.limit)));
  const plan = db.raw.sql`SELECT workspace_id::text AS workspace_id, id::text AS campaign_id,
    provider::text AS provider, provider_campaign_id::text AS provider_campaign_id,
    provider_send_attempt_id::text AS provider_send_attempt_id, provider_audience_id::text AS provider_audience_id,
    provider_audience_kind::text AS provider_audience_kind, status::text AS status, scheduled_at::text AS scheduled_at
    FROM marketing_email_campaigns WHERE provider IS NOT NULL AND provider_send_attempt_id IS NOT NULL
    AND provider_audience_id IS NOT NULL AND provider_audience_kind IS NOT NULL
    AND status IN ('scheduled', 'sent', 'failed')
    AND (scheduled_at IS NULL OR scheduled_at <= ${input.now}::timestamptz)
    AND (audience_cleanup_state = 'pending' OR (audience_cleanup_state = 'checking' AND updated_at <= ${input.staleCheckingBefore}::timestamptz))
    ORDER BY updated_at ASC, id ASC LIMIT ${limit}::int`.returnsRow(cleanupResult).build();
  const rows = await db.runtime().query(plan);
  return rows.map(toCleanupRow);
}

export async function claimEmailAudienceCleanup(input: {
  workspaceId: string; campaignId: string; attemptId: string; claimId: string; staleCheckingBefore: string;
}): Promise<EmailAudienceCleanupRow | null> {
  const db = getDb();
  const plan = db.raw.sql`UPDATE marketing_email_campaigns SET audience_cleanup_state = 'checking', audience_cleanup_claim_id = ${input.claimId}, updated_at = now()
    WHERE workspace_id = ${input.workspaceId}::uuid AND id = ${input.campaignId}::uuid
    AND provider_send_attempt_id = ${input.attemptId} AND provider IS NOT NULL
    AND provider_audience_id IS NOT NULL AND provider_audience_kind IS NOT NULL
    AND status IN ('scheduled', 'sent', 'failed')
    AND (audience_cleanup_claim_id IS NULL OR audience_cleanup_claim_id <> ${input.claimId})
    AND (audience_cleanup_state = 'pending' OR (audience_cleanup_state = 'checking' AND updated_at <= ${input.staleCheckingBefore}::timestamptz))
    RETURNING workspace_id::text AS workspace_id, id::text AS campaign_id, provider::text AS provider,
    provider_campaign_id::text AS provider_campaign_id, provider_send_attempt_id::text AS provider_send_attempt_id,
    provider_audience_id::text AS provider_audience_id, provider_audience_kind::text AS provider_audience_kind,
    status::text AS status, scheduled_at::text AS scheduled_at`.returnsRow(cleanupResult).build();
  const [row] = await db.runtime().query(plan);
  return row ? toCleanupRow(row) : null;
}

export async function finishEmailAudienceCleanup(input: {
  workspaceId: string; campaignId: string; attemptId: string; claimId: string; outcome: "retry" | "done";
}): Promise<boolean> {
  const db = getDb();
  const state = input.outcome === "done" ? "done" : "pending";
  const plan = db.raw.sql`UPDATE marketing_email_campaigns SET audience_cleanup_state = ${state}, audience_cleanup_claim_id = NULL, updated_at = now()
    WHERE workspace_id = ${input.workspaceId}::uuid AND id = ${input.campaignId}::uuid
    AND provider_send_attempt_id = ${input.attemptId} AND audience_cleanup_claim_id = ${input.claimId} AND audience_cleanup_state = 'checking'
    RETURNING id`.returnsRow({ id: "pg/uuid@1" }).build();
  const [row] = await db.runtime().query(plan);
  return !!row;
}

export async function deleteEmailCampaign(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

// ---------------------------------------------------------------------------
// Statistics

const RANGE_DAYS: Record<EmailStatisticsRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 10000) / 100;
}

/**
 * Derived from the workspace's own campaign rows only: no provider calls and
 * no seeded or sample figures. The range bounds campaigns by creation time.
 */
export async function getEmailStatistics(
  workspaceId: string,
  range: EmailStatisticsRange,
): Promise<MarketingEmailStatistics> {
  const since = Date.now() - RANGE_DAYS[range] * 86_400_000;
  const rows = await getDb()
    .orm.public.MarketingEmailCampaign.select("kind", "createdAt", "stats")
    .where({ workspaceId })
    .all();

  const recent = rows.filter(
    (row) => Date.parse(row.createdAt.toString()) >= since,
  );
  let delivered = 0;
  let bounced = 0;
  let unsubscribed = 0;
  let opens = 0;
  let clicks = 0;
  let campaignsWithStats = 0;
  let campaignCount = 0;
  let sequenceCount = 0;

  for (const row of recent) {
    if (row.kind === "campaign") campaignCount += 1;
    else sequenceCount += 1;
    if (row.stats === null) continue;
    const stats = row.stats as MarketingEmailStatsRecord;
    campaignsWithStats += 1;
    delivered += stats.delivered ?? 0;
    bounced += stats.bounces ?? 0;
    unsubscribed += stats.unsubscribes ?? 0;
    opens += stats.opens ?? 0;
    clicks += stats.clicks ?? 0;
  }

  return {
    delivered,
    bounced,
    unsubscribed,
    spamComplaints: 0,
    openRate: percent(opens, delivered),
    clickRate: percent(clicks, delivered),
    byKind: [
      { label: "campaign", value: campaignCount },
      { label: "sequence", value: sequenceCount },
    ],
    campaignsWithStats,
  };
}
