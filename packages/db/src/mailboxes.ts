import { Temporal } from "temporal-polyfill";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import type { StoredCredentials } from "./channels";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type MailboxProviderValue =
  "outlook" | "google" | "yahoo" | "imap" | "smtp" | "resend";
export type MailboxStatusValue =
  "connected" | "needs_reconnect" | "disconnected";
export type MailboxSendPurposeValue =
  "reply" | "booking" | "workflow" | "campaign";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A mailbox as stored. `credentials` is sealed; never return it to a client. */
export type MailboxRecord = {
  id: string;
  workspaceId: string;
  provider: MailboxProviderValue;
  address: string;
  displayName: string | null;
  credentials: StoredCredentials | null;
  status: MailboxStatusValue;
  statusDetail: string | null;
  isDefault: boolean;
  inboundFolderId: string | null;
  inboundFolderName: string | null;
  agentAutoReply: boolean;
  dailySendLimit: number;
  campaignSharePercent: number;
  /** Raw JSON; each provider validates its own shape. */
  syncState: unknown;
  webhookToken: string;
  lastSyncedAt: string | null;
  connectedAt: string;
};

const fields = [
  "id",
  "workspaceId",
  "provider",
  "address",
  "displayName",
  "credentials",
  "status",
  "statusDetail",
  "isDefault",
  "inboundFolderId",
  "inboundFolderName",
  "agentAutoReply",
  "dailySendLimit",
  "campaignSharePercent",
  "syncState",
  "webhookToken",
  "lastSyncedAt",
  "connectedAt",
] as const;

type Row = {
  id: string;
  workspaceId: string;
  provider: MailboxProviderValue;
  address: string;
  displayName: string | null;
  credentials: unknown;
  status: MailboxStatusValue;
  statusDetail: string | null;
  isDefault: boolean;
  inboundFolderId: string | null;
  inboundFolderName: string | null;
  agentAutoReply: boolean;
  dailySendLimit: number;
  campaignSharePercent: number;
  syncState: unknown;
  webhookToken: string;
  lastSyncedAt: { toString(): string } | null;
  connectedAt: { toString(): string };
};

function sealed(value: unknown): StoredCredentials | null {
  if (
    value &&
    typeof value === "object" &&
    "ciphertext" in value &&
    "iv" in value &&
    "tag" in value &&
    typeof value.ciphertext === "string" &&
    typeof value.iv === "string" &&
    typeof value.tag === "string"
  ) {
    return { ciphertext: value.ciphertext, iv: value.iv, tag: value.tag };
  }
  return null;
}

function toRecord(row: Row): MailboxRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    address: row.address,
    displayName: row.displayName,
    credentials: sealed(row.credentials),
    status: row.status,
    statusDetail: row.statusDetail,
    isDefault: row.isDefault,
    inboundFolderId: row.inboundFolderId,
    inboundFolderName: row.inboundFolderName,
    agentAutoReply: row.agentAutoReply,
    dailySendLimit: row.dailySendLimit,
    campaignSharePercent: row.campaignSharePercent,
    syncState: row.syncState,
    webhookToken: row.webhookToken,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toString() : null,
    connectedAt: row.connectedAt.toString(),
  };
}

function now(): Temporal.Instant {
  return Temporal.Now.instant();
}

export async function readMailboxSignatures(workspaceId: string): Promise<unknown> {
  const row = await getDb().orm.public.Workspace.select("emailSignatures")
    .where({ id: workspaceId })
    .first();
  return row?.emailSignatures ?? null;
}

export async function saveMailboxSignatures(
  workspaceId: string,
  revision: number,
  value: JsonValue,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE workspaces SET email_signatures = ${JSON.stringify(value)}::jsonb, updated_at = NOW()
    WHERE id = ${workspaceId}::uuid
      AND COALESCE((email_signatures ->> 'revision')::int, 0) = ${revision}::int
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

export async function listMailboxes(
  workspaceId: string,
): Promise<MailboxRecord[]> {
  const rows = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ workspaceId, removedAt: null })
    .orderBy([(m) => m.createdAt.asc(), (m) => m.id.asc()])
    .all();
  return rows.map((row) => toRecord(row as Row));
}

export async function getMailbox(
  workspaceId: string,
  mailboxId: string,
): Promise<MailboxRecord | null> {
  if (!UUID_PATTERN.test(mailboxId)) return null;
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ workspaceId, id: mailboxId })
    .first();
  return row ? toRecord(row as Row) : null;
}

export async function getDefaultMailbox(
  workspaceId: string,
): Promise<MailboxRecord | null> {
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ workspaceId, isDefault: true })
    .first();
  return row ? toRecord(row as Row) : null;
}

export async function findMailboxByAddress(
  workspaceId: string,
  address: string,
): Promise<MailboxRecord | null> {
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ workspaceId, address: address.trim().toLowerCase() })
    .first();
  return row ? toRecord(row as Row) : null;
}

/**
 * Routes a push notification to its mailbox by the secret the provider echoes.
 * Not workspace-scoped: the token itself is the proof, and the caller must
 * compare it in constant time before trusting the payload.
 */
export async function findMailboxByWebhookToken(
  webhookToken: string,
): Promise<MailboxRecord | null> {
  if (!webhookToken || webhookToken.length > 200) return null;
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ webhookToken })
    .first();
  return row ? toRecord(row as Row) : null;
}

/**
 * Connected mailboxes of one provider and address, across workspaces (a Gmail
 * push names only the address). Callers re-check with each mailbox's own token.
 */
export async function listConnectedMailboxesByAddress(
  provider: MailboxProviderValue,
  address: string,
): Promise<MailboxRecord[]> {
  const rows = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({
      provider,
      address: address.trim().toLowerCase(),
      status: "connected",
    })
    .all();
  return rows.map((row) => toRecord(row as Row));
}

/** Every connected mailbox, for the scheduled sync and subscription renewal. */
export async function listConnectedMailboxes(): Promise<MailboxRecord[]> {
  const rows = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ status: "connected" })
    .all();
  return rows.map((row) => toRecord(row as Row));
}

export type MailboxConnectInput = {
  provider: MailboxProviderValue;
  address: string;
  displayName: string | null;
  credentials: StoredCredentials;
  dailySendLimit: number;
  webhookToken: string;
  inboundFolderId?: string | null;
  inboundFolderName?: string | null;
  agentAutoReply?: boolean;
};

/**
 * Connects a mailbox, or reconnects the workspace's existing row for the same
 * address (a disconnected one keeps its id, so its conversations come back).
 * The first connected mailbox becomes the default.
 */
export async function saveMailboxConnection(
  workspaceId: string,
  input: MailboxConnectInput,
): Promise<MailboxRecord> {
  const address = input.address.trim().toLowerCase();
  const db = getDb();
  const existing = await findMailboxByAddress(workspaceId, address);
  const hasDefault = (await getDefaultMailbox(workspaceId)) !== null;
  const base = {
    provider: input.provider,
    displayName: input.displayName,
    credentials: input.credentials as unknown as JsonValue,
    status: "connected" as const,
    statusDetail: null,
    dailySendLimit: input.dailySendLimit,
    connectedAt: now(),
    disconnectedAt: null,
    removedAt: null,
  };
  if (existing) {
    const providerChanged = existing.provider !== input.provider;
    const row = await db.orm.public.Mailbox.select(...fields)
      .where({ workspaceId, id: existing.id })
      .update({
        ...base,
        // A different provider has different folders and cursors.
        // The webhook token is kept: a live push subscription echoes it.
        ...(providerChanged
          ? {
              webhookToken: input.webhookToken,
              syncState: null,
              inboundFolderId: input.inboundFolderId ?? null,
              inboundFolderName: input.inboundFolderName ?? null,
            }
          : {}),
        ...(hasDefault && !existing.isDefault ? {} : { isDefault: true }),
      });
    return toRecord(row as Row);
  }
  try {
    return await createMailboxRow(
      workspaceId,
      address,
      base,
      input,
      !hasDefault,
    );
  } catch (error) {
    // Two first connects raced for the default: this one isn't the default.
    if (isUniqueViolation(error, { prefix: "mailboxes_one_default" })) {
      return createMailboxRow(workspaceId, address, base, input, false);
    }
    // Two connects of the same address raced; the second updates the first.
    if (isUniqueViolation(error, "mailboxes_workspace_id_address_key")) {
      const row = await db.orm.public.Mailbox.select(...fields)
        .where({ workspaceId, address })
        .update(base);
      if (row) return toRecord(row as Row);
    }
    throw error;
  }
}

async function createMailboxRow(
  workspaceId: string,
  address: string,
  base: {
    provider: MailboxProviderValue;
    displayName: string | null;
    credentials: JsonValue;
    status: "connected";
    statusDetail: null;
    dailySendLimit: number;
    connectedAt: Temporal.Instant;
    disconnectedAt: null;
  },
  input: MailboxConnectInput,
  isDefault: boolean,
): Promise<MailboxRecord> {
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .create({
      workspaceId,
      address,
      ...base,
      webhookToken: input.webhookToken,
      inboundFolderId: input.inboundFolderId ?? null,
      inboundFolderName: input.inboundFolderName ?? null,
      agentAutoReply: input.agentAutoReply ?? false,
      isDefault,
    });
  return toRecord(row as Row);
}

export type MailboxPatch = {
  displayName?: string | null;
  inboundFolderId?: string | null;
  inboundFolderName?: string | null;
  agentAutoReply?: boolean;
  dailySendLimit?: number;
  campaignSharePercent?: number;
};

export async function updateMailbox(
  workspaceId: string,
  mailboxId: string,
  patch: MailboxPatch,
): Promise<MailboxRecord | null> {
  if (!UUID_PATTERN.test(mailboxId)) return null;
  const values = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  );
  const changesFolder = "inboundFolderId" in values;
  const row = await getDb()
    .orm.public.Mailbox.select(...fields)
    .where({ workspaceId, id: mailboxId })
    // A new folder starts from "now": its cursor is rebuilt on the next sync.
    .update(changesFolder ? { ...values, syncState: null } : values);
  return row ? toRecord(row as Row) : null;
}

/** Saves fresh credentials (a refreshed OAuth token) without touching status. */
export async function updateMailboxCredentials(
  workspaceId: string,
  mailboxId: string,
  credentials: StoredCredentials,
): Promise<void> {
  await getDb()
    .orm.public.Mailbox.select("id")
    .where({ workspaceId, id: mailboxId })
    .update({ credentials: credentials as unknown as JsonValue });
}

export async function setMailboxStatus(
  workspaceId: string,
  mailboxId: string,
  status: Exclude<MailboxStatusValue, "disconnected">,
  statusDetail: string | null,
): Promise<void> {
  // Never revive a mailbox the owner disconnected.
  await getDb()
    .orm.public.Mailbox.select("id")
    .where({
      workspaceId,
      id: mailboxId,
      status: status === "connected" ? "needs_reconnect" : "connected",
    })
    .update({ status, statusDetail });
}

export async function saveMailboxSyncState(
  workspaceId: string,
  mailboxId: string,
  syncState: JsonValue | null,
): Promise<void> {
  await getDb()
    .orm.public.Mailbox.select("id")
    .where({ workspaceId, id: mailboxId })
    .update({ syncState, lastSyncedAt: now() });
}

/** Makes one mailbox the default sender; every other one stops being it. */
export async function setDefaultMailbox(
  workspaceId: string,
  mailboxId: string,
): Promise<MailboxRecord | null> {
  const target = await getMailbox(workspaceId, mailboxId);
  if (!target) return null;
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.orm.public.Mailbox.select("id")
      .where({ workspaceId, isDefault: true })
      .update({ isDefault: false });
    await tx.orm.public.Mailbox.select("id")
      .where({ workspaceId, id: mailboxId })
      .update({ isDefault: true });
  });
  return getMailbox(workspaceId, mailboxId);
}

/**
 * Forgets a mailbox's credentials and marks it disconnected. The row stays so
 * its conversations remain readable. When it was the default, the oldest other
 * connected mailbox takes over.
 */
export async function disconnectMailbox(
  workspaceId: string,
  mailboxId: string,
): Promise<MailboxRecord | null> {
  const target = await getMailbox(workspaceId, mailboxId);
  if (!target) return null;
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.orm.public.Mailbox.select("id")
      .where({ workspaceId, id: mailboxId })
      .update({
        status: "disconnected",
        statusDetail: null,
        credentials: {},
        syncState: null,
        isDefault: false,
        disconnectedAt: now(),
      });
    if (target.isDefault) {
      const next = await tx.orm.public.Mailbox.select("id")
        .where({ workspaceId, status: "connected" })
        .orderBy([(m) => m.createdAt.asc(), (m) => m.id.asc()])
        .first();
      if (next) {
        await tx.orm.public.Mailbox.select("id")
          .where({ workspaceId, id: next.id })
          .update({ isDefault: true });
      }
    }
  });
  return getMailbox(workspaceId, mailboxId);
}

/** Keep the mailbox reference so its Inbox conversations stay read-only. */
export async function removeDisconnectedMailbox(
  workspaceId: string,
  mailboxId: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE mailboxes
    SET removed_at = COALESCE(removed_at, NOW())
    WHERE workspace_id = ${workspaceId}::uuid AND id = ${mailboxId}::uuid
      AND status = 'disconnected'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Sending budget and idempotency

export type MailboxUsage = { total: number; campaign: number };

/** Messages sent (or in flight) in the 24 hours before `at`. */
export async function mailboxUsage(
  workspaceId: string,
  mailboxId: string,
  at: Temporal.Instant = now(),
): Promise<MailboxUsage> {
  const since = at.subtract({ hours: 24 }).toString();
  const plan = getDb().raw.sql`
    SELECT
      coalesce(sum(recipients), 0)::int AS total,
      coalesce(sum(recipients) FILTER (WHERE purpose = 'campaign'), 0)::int AS campaign
    FROM mailbox_sends
    WHERE workspace_id = ${workspaceId}::uuid
      AND mailbox_id = ${mailboxId}::uuid
      AND status <> 'failed'
      AND sent_at >= ${since}::timestamptz`
    .returnsRow({ total: "pg/int4@1", campaign: "pg/int4@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return { total: row?.total ?? 0, campaign: row?.campaign ?? 0 };
}

/** Usage of every mailbox of the workspace, keyed by mailbox id. */
export async function mailboxUsageByWorkspace(
  workspaceId: string,
): Promise<Map<string, MailboxUsage>> {
  const since = now().subtract({ hours: 24 }).toString();
  const plan = getDb().raw.sql`
    SELECT
      mailbox_id,
      coalesce(sum(recipients), 0)::int AS total,
      coalesce(sum(recipients) FILTER (WHERE purpose = 'campaign'), 0)::int AS campaign
    FROM mailbox_sends
    WHERE workspace_id = ${workspaceId}::uuid
      AND status <> 'failed'
      AND sent_at >= ${since}::timestamptz
    GROUP BY mailbox_id`
    .returnsRow({
      mailbox_id: "pg/uuid@1",
      total: "pg/int4@1",
      campaign: "pg/int4@1",
    })
    .build();
  const rows = await getDb().runtime().query(plan);
  return new Map(
    rows.map((row) => [
      row.mailbox_id,
      { total: row.total, campaign: row.campaign },
    ]),
  );
}

export type ReservedSend = { id: string };

/**
 * Records a send before it goes out, so it counts toward the budget at once
 * and a retry with the same key is refused. Returns null for a duplicate key.
 */
export async function reserveMailboxSend(
  workspaceId: string,
  input: {
    mailboxId: string;
    purpose: MailboxSendPurposeValue;
    recipients: number;
    idempotencyKey: string | null;
    recipient?: string | null;
  },
): Promise<ReservedSend | null> {
  if (!input.idempotencyKey) {
    const row = await getDb()
      .orm.public.MailboxSend.select("id")
      .create({
        workspaceId,
        mailboxId: input.mailboxId,
        purpose: input.purpose,
        recipients: input.recipients,
        idempotencyKey: null,
        recipient: input.recipient ?? null,
        status: "pending",
        sentAt: now(),
      });
    return { id: row.id };
  }
  // A key that only ever failed may be tried again (a retried workflow step,
  // a booking email whose mailbox was down); a sent or in-flight one may not.
  const plan = getDb().raw.sql`
    INSERT INTO mailbox_sends
      (id, workspace_id, mailbox_id, purpose, recipients, status, idempotency_key, recipient, sent_at, created_at, updated_at)
    VALUES
      (gen_random_uuid(), ${workspaceId}::uuid, ${input.mailboxId}::uuid, ${input.purpose},
       ${input.recipients}::int, 'pending', ${input.idempotencyKey}, NULLIF(${input.recipient ?? ""}, ''),
       clock_timestamp(), clock_timestamp(), clock_timestamp())
    ON CONFLICT (workspace_id, idempotency_key) DO UPDATE
      SET status = 'pending', error = NULL, mailbox_id = EXCLUDED.mailbox_id,
          sent_at = clock_timestamp(), updated_at = clock_timestamp()
      WHERE mailbox_sends.status = 'failed'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row ? { id: row.id } : null;
}

export async function finishMailboxSend(
  workspaceId: string,
  sendId: string,
  outcome: { ok: true } | { ok: false; error: string },
): Promise<void> {
  await getDb()
    .orm.public.MailboxSend.select("id")
    .where({ workspaceId, id: sendId })
    .update(
      outcome.ok
        ? { status: "sent", error: null }
        : { status: "failed", error: outcome.error.slice(0, 500) },
    );
}

export async function hasMailboxSend(
  workspaceId: string,
  idempotencyKey: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MailboxSend.select("id")
    .where({ workspaceId, idempotencyKey })
    .first();
  return row !== null;
}

// ---------------------------------------------------------------------------
// Campaign queue

/** Queues one pending send per recipient; re-queuing a recipient is a no-op. */
export async function enqueueCampaignRecipients(
  workspaceId: string,
  input: {
    mailboxId: string;
    campaignId: string;
    recipients: readonly string[];
  },
): Promise<number> {
  let queued = 0;
  const db = getDb();
  for (const recipient of input.recipients) {
    const address = recipient.trim().toLowerCase();
    try {
      await db.orm.public.MailboxSend.select("id").create({
        workspaceId,
        mailboxId: input.mailboxId,
        purpose: "campaign",
        recipients: 1,
        status: "pending",
        idempotencyKey: `campaign:${input.campaignId}:${address}`,
        campaignId: input.campaignId,
        recipient: address,
        sentAt: null,
      });
      queued += 1;
    } catch (error) {
      if (
        !isUniqueViolation(
          error,
          "mailbox_sends_workspace_id_idempotency_key_key",
        )
      ) {
        throw error;
      }
    }
  }
  return queued;
}

export type QueuedCampaignSend = {
  id: string;
  workspaceId: string;
  mailboxId: string;
  campaignId: string;
  recipient: string;
};

/**
 * Claims up to `limit` queued campaign sends of one mailbox: each claimed row
 * is stamped `sent_at` at once, so it counts toward the budget and no other
 * worker takes it. The caller marks each as sent or failed.
 */
export async function claimCampaignSends(
  mailboxId: string,
  campaignIds: readonly string[],
  limit: number,
): Promise<QueuedCampaignSend[]> {
  if (limit <= 0 || campaignIds.length === 0) return [];
  const plan = getDb().raw.sql`
    UPDATE mailbox_sends SET sent_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE id IN (
      SELECT id FROM mailbox_sends
      WHERE mailbox_id = ${mailboxId}::uuid
        AND campaign_id = ANY(string_to_array(${campaignIds.join(",")}, ',')::uuid[])
        AND purpose = 'campaign'
        AND status = 'pending'
        -- A claim older than ten minutes belongs to a run that died; it is
        -- taken again (at-least-once, like any mail queue).
        AND (sent_at IS NULL OR sent_at < clock_timestamp() - interval '10 minutes')
      ORDER BY created_at, id
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, workspace_id, mailbox_id, campaign_id, recipient`
    .returnsRow({
      id: "pg/uuid@1",
      workspace_id: "pg/uuid@1",
      mailbox_id: "pg/uuid@1",
      campaign_id: "pg/uuid@1",
      recipient: "pg/text@1",
    })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    mailboxId: row.mailbox_id,
    campaignId: row.campaign_id,
    recipient: row.recipient,
  }));
}

/** Puts claimed but unsent campaign sends back in the queue. */
export async function releaseCampaignSends(
  workspaceId: string,
  sendIds: readonly string[],
): Promise<void> {
  if (sendIds.length === 0) return;
  const plan = getDb().raw.sql`
    UPDATE mailbox_sends SET sent_at = NULL, updated_at = clock_timestamp()
    WHERE workspace_id = ${workspaceId}::uuid
      AND id = ANY(string_to_array(${sendIds.join(",")}, ',')::uuid[])
      AND status = 'pending'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  await getDb().runtime().query(plan);
}

/** Mailboxes with queued campaign mail, and the campaigns waiting on them. */
export async function listPendingCampaignQueues(): Promise<
  { workspaceId: string; mailboxId: string; campaignId: string }[]
> {
  const plan = getDb().raw.sql`
    SELECT DISTINCT workspace_id, mailbox_id, campaign_id FROM mailbox_sends
    WHERE purpose = 'campaign' AND status = 'pending'
      AND (sent_at IS NULL OR sent_at < clock_timestamp() - interval '10 minutes')
      AND campaign_id IS NOT NULL`
    .returnsRow({
      workspace_id: "pg/uuid@1",
      mailbox_id: "pg/uuid@1",
      campaign_id: "pg/uuid@1",
    })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({
    workspaceId: row.workspace_id,
    mailboxId: row.mailbox_id,
    campaignId: row.campaign_id,
  }));
}

export type CampaignProgress = {
  pending: number;
  sent: number;
  failed: number;
};

export async function campaignSendProgress(
  workspaceId: string,
  campaignId: string,
): Promise<CampaignProgress> {
  const plan = getDb().raw.sql`
    SELECT
      count(*) FILTER (WHERE status = 'pending')::int AS pending,
      count(*) FILTER (WHERE status = 'sent')::int AS sent,
      count(*) FILTER (WHERE status = 'failed')::int AS failed
    FROM mailbox_sends
    WHERE workspace_id = ${workspaceId}::uuid AND campaign_id = ${campaignId}::uuid`
    .returnsRow({
      pending: "pg/int4@1",
      sent: "pg/int4@1",
      failed: "pg/int4@1",
    })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return {
    pending: row?.pending ?? 0,
    sent: row?.sent ?? 0,
    failed: row?.failed ?? 0,
  };
}

/**
 * Fails queued sends: all of a mailbox's (it was disconnected) or one
 * campaign's (its content can't be built). Each affected campaign is then
 * settled, so none is left showing "sending".
 */
export async function failQueuedCampaignSends(
  workspaceId: string,
  target: { mailboxId: string } | { campaignId: string },
  error: string,
): Promise<number> {
  const message = error.slice(0, 500);
  const plan =
    "mailboxId" in target
      ? getDb().raw.sql`
          UPDATE mailbox_sends SET status = 'failed', error = ${message}, updated_at = clock_timestamp()
          WHERE workspace_id = ${workspaceId}::uuid AND mailbox_id = ${target.mailboxId}::uuid
            AND purpose = 'campaign' AND status = 'pending'
          RETURNING campaign_id`
          .returnsRow({ campaign_id: "pg/uuid@1" })
          .build()
      : getDb().raw.sql`
          UPDATE mailbox_sends SET status = 'failed', error = ${message}, updated_at = clock_timestamp()
          WHERE workspace_id = ${workspaceId}::uuid AND campaign_id = ${target.campaignId}::uuid
            AND purpose = 'campaign' AND status = 'pending'
          RETURNING campaign_id`
          .returnsRow({ campaign_id: "pg/uuid@1" })
          .build();
  const rows = await getDb().runtime().query(plan);
  const campaigns = [...new Set(rows.map((row) => row.campaign_id))];
  if (campaigns.length > 0) {
    const settle = getDb().raw.sql`
      UPDATE marketing_email_campaigns c SET
        status = CASE WHEN EXISTS (
          SELECT 1 FROM mailbox_sends s WHERE s.campaign_id = c.id AND s.status = 'sent'
        ) THEN 'sent' ELSE 'failed' END,
        last_error = ${message},
        updated_at = clock_timestamp()
      WHERE c.workspace_id = ${workspaceId}::uuid
        AND c.id = ANY(string_to_array(${campaigns.join(",")}, ',')::uuid[])
        AND c.status IN ('sending', 'scheduled')
        AND NOT EXISTS (
          SELECT 1 FROM mailbox_sends s WHERE s.campaign_id = c.id AND s.status = 'pending'
        )
      RETURNING c.id`
      .returnsRow({ id: "pg/uuid@1" })
      .build();
    await getDb().runtime().query(settle);
  }
  return rows.length;
}

// ---------------------------------------------------------------------------
// Conversations and deliveries

/** True when the conversation came through a mailbox that is now disconnected. */
export async function isConversationMailboxDisconnected(
  workspaceId: string,
  conversationId: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    SELECT m.status FROM conversations c
    JOIN mailboxes m ON m.id = c.mailbox_id AND m.workspace_id = c.workspace_id
    WHERE c.workspace_id = ${workspaceId}::uuid AND c.id = ${conversationId}::uuid`
    .returnsRow({ status: "pg/text@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row?.status === "disconnected";
}

/** Replies to this conversation go out from this mailbox from now on. */
export async function setConversationMailbox(
  workspaceId: string,
  conversationId: string,
  mailboxId: string,
): Promise<void> {
  await getDb()
    .orm.public.Conversation.select("id")
    .where({ workspaceId, id: conversationId })
    .update({ mailboxId });
}

/**
 * Booking reminders due now: confirmed, starting within a day, booked well
 * ahead, in a workspace with a connected mailbox, and not reminded yet for
 * this start time (the key matches `bookingEmailKey` in the web app).
 */
export async function listAppointmentsDueForReminder(
  at: Temporal.Instant = now(),
): Promise<{ workspaceId: string; appointmentId: string; startAt: string }[]> {
  const nowIso = at.toString();
  const plan = getDb().raw.sql`
    SELECT a.workspace_id, a.id, a.start_at FROM appointments a
    WHERE a.status = 'confirmed'
      AND a.pending_operation IS NULL
      AND a.start_at > ${nowIso}::timestamptz
      AND a.start_at <= ${nowIso}::timestamptz + interval '24 hours'
      AND a.created_at <= a.start_at - interval '24 hours'
      AND EXISTS (
        SELECT 1 FROM mailboxes m
        WHERE m.workspace_id = a.workspace_id AND m.status = 'connected'
      )
      AND NOT EXISTS (
        SELECT 1 FROM mailbox_sends s
        WHERE s.workspace_id = a.workspace_id
          AND s.status <> 'failed'
          AND s.idempotency_key = 'booking:' || a.id::text || ':reminder:' || floor(extract(epoch FROM a.start_at))::bigint::text
      )
    ORDER BY a.start_at
    LIMIT 500`
    .returnsRow({
      workspace_id: "pg/uuid@1",
      id: "pg/uuid@1",
      start_at: "pg/timestamptz-temporal@1",
    })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({
    workspaceId: row.workspace_id,
    appointmentId: row.id,
    startAt: Temporal.Instant.from(row.start_at.toString()).toString(),
  }));
}
