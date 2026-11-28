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
};

export type MarketingEmailTemplateUpdate = {
  name?: string;
  subject?: string;
  html?: string;
  text?: string | null;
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
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

// ---------------------------------------------------------------------------
// Email templates

export async function listEmailTemplates(
  workspaceId: string,
  input: { page: number; pageSize: number; search?: string },
): Promise<PageResult<MarketingEmailTemplateRecord>> {
  const rows = await getDb()
    .orm.public.MarketingEmailTemplate.select(...templateFields)
    .where({ workspaceId })
    .orderBy((t) => t.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toTemplateRecord(row as TemplateRow))
    .filter((row) => matchesSearch(input.search, row.name, row.subject));
  return pageOf(items, input.page, input.pageSize);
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
  input: { page: number; pageSize: number; search?: string },
): Promise<PageResult<MarketingEmailCampaignRecord>> {
  const rows = await getDb()
    .orm.public.MarketingEmailCampaign.select(...campaignFields)
    .where({ workspaceId })
    .orderBy((c) => c.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toCampaignRecord(row as CampaignRow))
    .filter((row) =>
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
