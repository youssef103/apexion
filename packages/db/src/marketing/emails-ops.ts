import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import {
  emailAbSettingsSchema,
  emailFolderNameKey,
  emailResendSettingsSchema,
  emailSendScheduleSchema,
  emailVersionsToPrune,
  sameEmailContent,
  shouldRecordEmailVersion,
  type EmailAbSettings,
  type EmailContentSnapshot,
  type EmailFolderScope,
  type EmailResendSettings,
  type EmailSendSchedule,
  type EmailVersionSource,
} from "@systemcraft/shared";
import { Temporal } from "temporal-polyfill";
import { getDb, type Tx } from "../client";
import { isUniqueViolation } from "../errors";
import { asVarchar } from "../varchar";
import {
  getEmailCampaign,
  getEmailTemplate,
  type MarketingEmailCampaignRecord,
  type MarketingEmailTemplateRecord,
} from "./emails";

/** A folder with this name already exists for campaigns (or templates). */
export class MarketingEmailFolderExistsError extends Error {
  constructor() {
    super("A folder with this name already exists.");
    this.name = "MarketingEmailFolderExistsError";
  }
}

/** The referenced email folder doesn't exist in this workspace (or scope). */
export class MarketingEmailFolderNotFoundError extends Error {
  constructor() {
    super("This email folder doesn't exist.");
    this.name = "MarketingEmailFolderNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// Folders

export type MarketingEmailFolderRecord = {
  id: string;
  workspaceId: string;
  scope: EmailFolderScope;
  name: string;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
};

const folderFields = [
  "id",
  "workspaceId",
  "scope",
  "name",
  "createdAt",
  "updatedAt",
] as const;

type FolderRow = {
  id: string;
  workspaceId: string;
  scope: string;
  name: string;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toFolderRecord(
  row: FolderRow,
  itemCount: number,
): MarketingEmailFolderRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    scope: row.scope === "template" ? "template" : "campaign",
    name: row.name,
    itemCount,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

async function folderCounts(
  workspaceId: string,
  scope: EmailFolderScope,
): Promise<Map<string, number>> {
  const db = getDb();
  const plan =
    scope === "campaign"
      ? db.raw.sql`SELECT folder_id::text AS folder_id, count(*)::int AS n
          FROM marketing_email_campaigns WHERE workspace_id = ${workspaceId}::uuid
          AND folder_id IS NOT NULL GROUP BY folder_id`
          .returnsRow({ folder_id: "pg/text@1", n: "pg/int4@1" })
          .build()
      : db.raw.sql`SELECT folder_id::text AS folder_id, count(*)::int AS n
          FROM marketing_email_templates WHERE workspace_id = ${workspaceId}::uuid
          AND folder_id IS NOT NULL GROUP BY folder_id`
          .returnsRow({ folder_id: "pg/text@1", n: "pg/int4@1" })
          .build();
  const rows = await db.runtime().query(plan);
  return new Map(rows.map((row) => [row.folder_id, row.n]));
}

export async function listEmailFolders(
  workspaceId: string,
  scope: EmailFolderScope,
): Promise<MarketingEmailFolderRecord[]> {
  const [rows, counts] = await Promise.all([
    getDb()
      .orm.public.MarketingEmailFolder.select(...folderFields)
      .where({ workspaceId, scope })
      .orderBy((f) => f.name.asc())
      .all(),
    folderCounts(workspaceId, scope),
  ]);
  return rows.map((row) =>
    toFolderRecord(row as FolderRow, counts.get(row.id) ?? 0),
  );
}

export async function getEmailFolder(
  workspaceId: string,
  id: string,
): Promise<MarketingEmailFolderRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailFolder.select(...folderFields)
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  const counts = await folderCounts(
    workspaceId,
    row.scope === "template" ? "template" : "campaign",
  );
  return toFolderRecord(row as FolderRow, counts.get(row.id) ?? 0);
}

/** Throws unless `folderId` is null or a folder of `scope` in the workspace. */
export async function assertEmailFolder(
  workspaceId: string,
  scope: EmailFolderScope,
  folderId: string | null | undefined,
): Promise<void> {
  if (!folderId) return;
  const row = await getDb()
    .orm.public.MarketingEmailFolder.select("id", "scope")
    .where({ id: folderId, workspaceId })
    .first();
  if (!row || row.scope !== scope) throw new MarketingEmailFolderNotFoundError();
}

async function assertFolderNameFree(
  workspaceId: string,
  scope: EmailFolderScope,
  name: string,
  exceptId?: string,
) {
  const rows = await getDb()
    .orm.public.MarketingEmailFolder.select("id", "name")
    .where({ workspaceId, scope })
    .all();
  const key = emailFolderNameKey(name);
  if (rows.some((row) => row.id !== exceptId && emailFolderNameKey(row.name) === key)) {
    throw new MarketingEmailFolderExistsError();
  }
}

export async function createEmailFolder(
  workspaceId: string,
  input: { scope: EmailFolderScope; name: string },
): Promise<MarketingEmailFolderRecord> {
  const name = input.name.trim().replace(/\s+/g, " ");
  await assertFolderNameFree(workspaceId, input.scope, name);
  try {
    const row = await getDb()
      .orm.public.MarketingEmailFolder.select(...folderFields)
      .create({
        workspaceId,
        scope: asVarchar<20>(input.scope),
        name: asVarchar<80>(name),
      });
    return toFolderRecord(row as FolderRow, 0);
  } catch (error) {
    if (isUniqueViolation(error, "mkt_u_e01")) {
      throw new MarketingEmailFolderExistsError();
    }
    throw error;
  }
}

export async function renameEmailFolder(
  workspaceId: string,
  id: string,
  name: string,
): Promise<MarketingEmailFolderRecord | null> {
  const existing = await getEmailFolder(workspaceId, id);
  if (!existing) return null;
  const clean = name.trim().replace(/\s+/g, " ");
  await assertFolderNameFree(workspaceId, existing.scope, clean, id);
  try {
    const row = await getDb()
      .orm.public.MarketingEmailFolder.select(...folderFields)
      .where({ id, workspaceId })
      .update({ name: asVarchar<80>(clean) });
    return row ? toFolderRecord(row as FolderRow, existing.itemCount) : null;
  } catch (error) {
    if (isUniqueViolation(error, "mkt_u_e01")) {
      throw new MarketingEmailFolderExistsError();
    }
    throw error;
  }
}

/** Deletes the folder; its campaigns or templates move out of it (FK SET NULL). */
export async function deleteEmailFolder(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingEmailFolder.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingEmailFolder.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

/** Moves campaigns or templates into a folder (or out of any). Returns the count moved. */
export async function moveEmailItemsToFolder(
  workspaceId: string,
  input: { scope: EmailFolderScope; ids: readonly string[]; folderId: string | null },
): Promise<number> {
  await assertEmailFolder(workspaceId, input.scope, input.folderId);
  const ids = [...new Set(input.ids)];
  return getDb().transaction(async (tx) => {
    let moved = 0;
    for (const id of ids) {
      const row =
        input.scope === "campaign"
          ? await tx.orm.public.MarketingEmailCampaign.select("id")
              .where({ id, workspaceId })
              .update({ folderId: input.folderId })
          : await tx.orm.public.MarketingEmailTemplate.select("id")
              .where({ id, workspaceId })
              .update({ folderId: input.folderId });
      if (row) moved += 1;
    }
    return moved;
  });
}

// ---------------------------------------------------------------------------
// Versions

export type EmailVersionTarget =
  | { kind: "campaign"; id: string }
  | { kind: "template"; id: string };

export type MarketingEmailVersionRecord = {
  id: string;
  number: number;
  source: EmailVersionSource;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  createdAt: string;
};

const versionFields = [
  "id",
  "number",
  "source",
  "name",
  "subject",
  "html",
  "text",
  "previewText",
  "createdAt",
] as const;

type VersionRow = {
  id: string;
  number: number;
  source: string;
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText: string | null;
  createdAt: { toString(): string };
};

function toVersionRecord(row: VersionRow): MarketingEmailVersionRecord {
  return {
    id: row.id,
    number: row.number,
    source:
      row.source === "manual" || row.source === "restore"
        ? row.source
        : "autosave",
    name: row.name,
    subject: row.subject,
    html: row.html,
    text: row.text,
    previewText: row.previewText,
    createdAt: row.createdAt.toString(),
  };
}

function targetWhere(workspaceId: string, target: EmailVersionTarget) {
  return target.kind === "campaign"
    ? { workspaceId, campaignId: target.id }
    : { workspaceId, templateId: target.id };
}

async function versionsOf(
  db: Tx | ReturnType<typeof getDb>,
  workspaceId: string,
  target: EmailVersionTarget,
): Promise<MarketingEmailVersionRecord[]> {
  const rows = await db.orm.public.MarketingEmailContentVersion.select(
    ...versionFields,
  )
    .where(targetWhere(workspaceId, target))
    .orderBy((v) => v.number.desc())
    .all();
  return rows.map((row) => toVersionRecord(row as VersionRow));
}

export async function listEmailVersions(
  workspaceId: string,
  target: EmailVersionTarget,
): Promise<MarketingEmailVersionRecord[]> {
  return versionsOf(getDb(), workspaceId, target);
}

export async function getEmailVersion(
  workspaceId: string,
  target: EmailVersionTarget,
  versionId: string,
): Promise<MarketingEmailVersionRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailContentVersion.select(...versionFields)
    .where({ id: versionId, ...targetWhere(workspaceId, target) })
    .first();
  return row ? toVersionRecord(row as VersionRow) : null;
}

/**
 * Records `snapshot` as the next version when the rules in
 * `shouldRecordEmailVersion` allow it, then prunes old versions. Returns the
 * new version number, or null when nothing was recorded.
 */
async function recordVersion(
  tx: Tx,
  workspaceId: string,
  target: EmailVersionTarget,
  snapshot: EmailContentSnapshot,
  options: { source: EmailVersionSource; checkpoint: boolean; now: number },
): Promise<number | null> {
  const existing = await versionsOf(tx, workspaceId, target);
  const latest = existing[0] ?? null;
  const record =
    options.source === "restore"
      ? !latest || !sameEmailContent(latest, snapshot)
      : shouldRecordEmailVersion({
          latest,
          next: snapshot,
          now: options.now,
          checkpoint: options.checkpoint,
        });
  if (!record) return null;
  const number = (latest?.number ?? 0) + 1;
  const created = await tx.orm.public.MarketingEmailContentVersion.select(
    ...versionFields,
  ).create({
    workspaceId,
    campaignId: target.kind === "campaign" ? target.id : null,
    templateId: target.kind === "template" ? target.id : null,
    number,
    source: asVarchar<20>(options.source),
    name: asVarchar<160>(snapshot.name.slice(0, 160)),
    subject: snapshot.subject,
    html: snapshot.html,
    text: snapshot.text,
    previewText: snapshot.previewText ?? null,
  });
  const prune = emailVersionsToPrune([
    toVersionRecord(created as VersionRow),
    ...existing,
  ]);
  for (const id of prune) {
    await tx.orm.public.MarketingEmailContentVersion.where({
      id,
      workspaceId,
    }).deleteAll();
  }
  return number;
}

function sameInstant(a: string, b: string): boolean {
  try {
    return (
      Temporal.Instant.from(a).epochNanoseconds ===
      Temporal.Instant.from(b).epochNanoseconds
    );
  } catch {
    return false;
  }
}

export type EmailAutosaveResult<T> =
  | { status: "saved"; record: T; versionNumber: number | null }
  | { status: "conflict"; record: T };

export type EmailAutosaveInput = EmailContentSnapshot & {
  expectedUpdatedAt: string;
  checkpoint: boolean;
  force: boolean;
};

/**
 * Saves editor content with optimistic concurrency: when the stored
 * `updatedAt` differs from the one the editor loaded, nothing is written and
 * the current record comes back as a conflict (unless `force`).
 */
export async function autosaveEmailCampaign(
  workspaceId: string,
  id: string,
  input: EmailAutosaveInput,
  now = Date.now(),
): Promise<EmailAutosaveResult<MarketingEmailCampaignRecord> | null> {
  const result = await getDb().transaction(async (tx) => {
    // Row lock: concurrent saves of this campaign serialize here, so the
    // updatedAt check below cannot race another writer.
    const [locked] = await tx.query(
      getDb()
        .raw.sql`SELECT id FROM marketing_email_campaigns WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid FOR UPDATE`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    if (!locked) return "missing" as const;
    const current = await tx.orm.public.MarketingEmailCampaign.select("updatedAt")
      .where({ id, workspaceId })
      .first();
    if (!current) return "missing" as const;
    if (!input.force && !sameInstant(current.updatedAt.toString(), input.expectedUpdatedAt)) {
      return "conflict" as const;
    }
    await tx.orm.public.MarketingEmailCampaign.select("id")
      .where({ id, workspaceId })
      .update({
        name: asVarchar<160>(input.name),
        subject: input.subject,
        html: input.html,
        text: input.text,
        ...(input.previewText !== undefined
          ? { previewText: input.previewText }
          : {}),
      });
    return recordVersion(
      tx,
      workspaceId,
      { kind: "campaign", id },
      input,
      { source: input.checkpoint ? "manual" : "autosave", checkpoint: input.checkpoint, now },
    );
  });
  if (result === "missing") return null;
  const record = await getEmailCampaign(workspaceId, id);
  if (!record) return null;
  return result === "conflict"
    ? { status: "conflict", record }
    : { status: "saved", record, versionNumber: result };
}

export async function autosaveEmailTemplate(
  workspaceId: string,
  id: string,
  input: EmailAutosaveInput,
  now = Date.now(),
): Promise<EmailAutosaveResult<MarketingEmailTemplateRecord> | null> {
  const result = await getDb().transaction(async (tx) => {
    const [locked] = await tx.query(
      getDb()
        .raw.sql`SELECT id FROM marketing_email_templates WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid FOR UPDATE`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    if (!locked) return "missing" as const;
    const current = await tx.orm.public.MarketingEmailTemplate.select("updatedAt")
      .where({ id, workspaceId })
      .first();
    if (!current) return "missing" as const;
    if (!input.force && !sameInstant(current.updatedAt.toString(), input.expectedUpdatedAt)) {
      return "conflict" as const;
    }
    await tx.orm.public.MarketingEmailTemplate.select("id")
      .where({ id, workspaceId })
      .update({
        name: asVarchar<120>(input.name.slice(0, 120)),
        subject: input.subject,
        html: input.html,
        text: input.text,
      });
    return recordVersion(
      tx,
      workspaceId,
      { kind: "template", id },
      input,
      { source: input.checkpoint ? "manual" : "autosave", checkpoint: input.checkpoint, now },
    );
  });
  if (result === "missing") return null;
  const record = await getEmailTemplate(workspaceId, id);
  if (!record) return null;
  return result === "conflict"
    ? { status: "conflict", record }
    : { status: "saved", record, versionNumber: result };
}

/**
 * Restores a version's content. The current content is first kept as a
 * version (when it differs from the newest), then the restored content is
 * written and recorded with source "restore".
 */
export async function restoreEmailVersion(
  workspaceId: string,
  target: EmailVersionTarget,
  versionId: string,
  now = Date.now(),
): Promise<boolean> {
  const version = await getEmailVersion(workspaceId, target, versionId);
  if (!version) return false;
  return getDb().transaction(async (tx) => {
    if (target.kind === "campaign") {
      const current = await tx.orm.public.MarketingEmailCampaign.select(
        "name",
        "subject",
        "html",
        "text",
        "previewText",
      )
        .where({ id: target.id, workspaceId })
        .first();
      if (!current) return false;
      await recordVersion(tx, workspaceId, target, current, {
        source: "manual",
        checkpoint: true,
        now,
      });
      await tx.orm.public.MarketingEmailCampaign.select("id")
        .where({ id: target.id, workspaceId })
        .update({
          name: asVarchar<160>(version.name.slice(0, 160)),
          subject: version.subject,
          html: version.html,
          text: version.text,
          previewText: version.previewText,
        });
    } else {
      const current = await tx.orm.public.MarketingEmailTemplate.select(
        "name",
        "subject",
        "html",
        "text",
      )
        .where({ id: target.id, workspaceId })
        .first();
      if (!current) return false;
      await recordVersion(tx, workspaceId, target, current, {
        source: "manual",
        checkpoint: true,
        now,
      });
      await tx.orm.public.MarketingEmailTemplate.select("id")
        .where({ id: target.id, workspaceId })
        .update({
          name: asVarchar<120>(version.name.slice(0, 120)),
          subject: version.subject,
          html: version.html,
          text: version.text,
        });
    }
    await recordVersion(tx, workspaceId, target, version, {
      source: "restore",
      checkpoint: true,
      now,
    });
    return true;
  });
}

// ---------------------------------------------------------------------------
// Campaign send settings, A/B variants, resend-to-unopened

export type MarketingEmailVariantRecord = {
  id: string;
  label: "A" | "B" | "C";
  subject: string;
  previewText: string | null;
  /** Own body, or null to send the campaign's body. */
  html: string | null;
  text: string | null;
  weightBp: number;
  winner: boolean;
  stats: { sent: number; opens: number; clicks: number } | null;
};

function variantStatsOf(value: unknown): MarketingEmailVariantRecord["stats"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const num = (key: string) =>
    typeof record[key] === "number" && Number.isFinite(record[key]) ? (record[key] as number) : 0;
  return { sent: num("sent"), opens: num("opens"), clicks: num("clicks") };
}

export type MarketingEmailCampaignSettingsRecord = {
  id: string;
  schedule: EmailSendSchedule | null;
  abTest: EmailAbSettings | null;
  variants: MarketingEmailVariantRecord[];
  resend: EmailResendSettings | null;
};

/** Stored JSON is re-validated on read; anything unreadable reads as unset. */
function parseOrNull<T>(
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
  value: unknown,
): T | null {
  if (value === null || value === undefined) return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function getEmailCampaignSettings(
  workspaceId: string,
  id: string,
): Promise<MarketingEmailCampaignSettingsRecord | null> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select(
      "id",
      "sendSchedule",
      "abTest",
      "resendUnopened",
    )
    .where({ id, workspaceId })
    .first();
  if (!row) return null;
  const variants = await getDb()
    .orm.public.MarketingEmailCampaignVariant.select(
      "id",
      "label",
      "subject",
      "previewText",
      "html",
      "text",
      "weightBp",
      "winner",
      "stats",
    )
    .where({ workspaceId, campaignId: id })
    .orderBy((v) => v.label.asc())
    .all();
  return {
    id: row.id,
    schedule: parseOrNull(emailSendScheduleSchema, row.sendSchedule),
    abTest: parseOrNull(emailAbSettingsSchema, row.abTest),
    resend: parseOrNull(emailResendSettingsSchema, row.resendUnopened),
    variants: variants.map((v) => ({
      id: v.id,
      label: v.label === "B" ? "B" : v.label === "C" ? "C" : "A",
      subject: v.subject,
      previewText: v.previewText,
      html: v.html,
      text: v.text,
      weightBp: v.weightBp,
      winner: v.winner,
      stats: variantStatsOf(v.stats),
    })),
  };
}

export async function saveEmailCampaignSchedule(
  workspaceId: string,
  id: string,
  schedule: EmailSendSchedule | null,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .where({ id, workspaceId })
    .update({ sendSchedule: schedule as JsonValue | null });
  return !!row;
}

export async function saveEmailResendSettings(
  workspaceId: string,
  id: string,
  settings: EmailResendSettings | null,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .where({ id, workspaceId })
    .update({ resendUnopened: settings as JsonValue | null });
  return !!row;
}

/** Replaces the campaign's A/B settings and variants in one transaction. */
export async function saveEmailAbTest(
  workspaceId: string,
  id: string,
  input: {
    settings: EmailAbSettings | null;
    variants: readonly {
      label: "A" | "B" | "C";
      subject: string;
      previewText: string | null;
      html: string | null;
      text: string | null;
      weightBp: number;
    }[];
  },
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const row = await tx.orm.public.MarketingEmailCampaign.select("id")
      .where({ id, workspaceId })
      .update({ abTest: input.settings as JsonValue | null });
    if (!row) return false;
    await tx.orm.public.MarketingEmailCampaignVariant.where({
      workspaceId,
      campaignId: id,
    }).deleteAll();
    if (input.settings) {
      for (const variant of input.variants) {
        await tx.orm.public.MarketingEmailCampaignVariant.create({
          workspaceId,
          campaignId: id,
          label: asVarchar<1>(variant.label),
          subject: variant.subject,
          previewText: variant.previewText,
          html: variant.html?.trim() ? variant.html : null,
          text: variant.html?.trim() ? variant.text : null,
          weightBp: variant.weightBp,
        });
      }
    }
    return true;
  });
}

/** Creates the local record of a provider-side resend to non-openers. */
export async function createEmailResendCampaign(
  workspaceId: string,
  parent: MarketingEmailCampaignRecord,
  input: {
    subject: string;
    provider: string;
    providerCampaignId: string;
    status: "draft" | "sent" | "failed";
    sentAt: string | null;
    lastError: string | null;
  },
): Promise<MarketingEmailCampaignRecord> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .create({
      workspaceId,
      name: asVarchar<160>(`${parent.name.slice(0, 140)} (resend)`),
      subject: input.subject,
      html: parent.html,
      text: parent.text,
      previewText: parent.previewText,
      senderName: parent.senderName,
      senderEmail: parent.senderEmail,
      kind: parent.kind,
      status: input.status,
      provider: asVarchar<40>(input.provider),
      providerCampaignId: input.providerCampaignId,
      sentAt: input.sentAt ? Temporal.Instant.from(input.sentAt) : null,
      lastError: input.lastError,
      folderId: parent.folderId,
      parentCampaignId: parent.id,
    });
  const created = await getEmailCampaign(workspaceId, row.id);
  if (!created) throw new Error("The resend campaign could not be read back.");
  return created;
}

/** Existing resends of a campaign (at most one is allowed). */
export async function findEmailResendCampaign(
  workspaceId: string,
  parentCampaignId: string,
): Promise<string | null> {
  const row = await getDb()
    .orm.public.MarketingEmailCampaign.select("id")
    .where({ workspaceId, parentCampaignId })
    .first();
  return row?.id ?? null;
}

/** Distinct sender domains used by the workspace's campaigns. */
export async function listEmailSenderDomains(
  workspaceId: string,
): Promise<{ domain: string; campaigns: number }[]> {
  const rows = await getDb()
    .orm.public.MarketingEmailCampaign.select("senderEmail")
    .where({ workspaceId })
    .all();
  const counts = new Map<string, number>();
  for (const row of rows) {
    const email = row.senderEmail?.trim().toLowerCase();
    const at = email?.lastIndexOf("@") ?? -1;
    if (!email || at < 1) continue;
    const domain = email.slice(at + 1);
    counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([domain, campaigns]) => ({ domain, campaigns }))
    .sort((a, b) => b.campaigns - a.campaigns || a.domain.localeCompare(b.domain));
}
