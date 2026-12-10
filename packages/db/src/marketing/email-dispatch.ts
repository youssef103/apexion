import { randomUUID } from "node:crypto";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "../client";
import { asVarchar } from "../varchar";

/**
 * Storage of the email send tick: activated campaigns (dispatches), the
 * per-recipient send ledger and seen RSS items. Every claim is a single
 * `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)` that stamps a
 * fresh claim token; writes back require that token, so two overlapping
 * ticks can never act on the same row or overwrite each other.
 */

export class MarketingEmailDispatchConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MarketingEmailDispatchConflictError";
  }
}

export type EmailDispatchRecord = {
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
  claimToken: string | null;
  resendState: string;
  resendDueAt: string | null;
  lastError: string | null;
};

export type ClaimedEmailDispatch = EmailDispatchRecord & { claimToken: string };

export type EmailSendRow = {
  email: string;
  contactId: string | null;
  cohort: "test" | "main" | "holdout";
  variantLabel: "A" | "B" | "C" | null;
  status: "pending" | "held";
  dueAt: string;
};

export type ClaimedEmailSend = {
  id: string;
  contactId: string | null;
  email: string;
  cohort: string;
  variantLabel: string | null;
  claimToken: string;
};

export type EmailSendOutcome =
  | { status: "sent"; providerMessageId: string | null }
  | { status: "failed" | "skipped" | "unknown"; error: string }
  | { status: "pending" };

export type EmailSendCounts = {
  total: number;
  pending: number;
  held: number;
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  unknown: number;
};

const ACTIVE_PHASES = ["active", "testing", "waiting", "winner", "resending"];

const dispatchRow = {
  id: "pg/uuid@1",
  workspace_id: "pg/uuid@1",
  campaign_id: "pg/uuid@1",
  mode: "pg/text@1",
  channel: "pg/text@1",
  mailbox_id: "pg/text@1",
  phase: "pg/text@1",
  audience: "pg/jsonb@1",
  state: "pg/jsonb@1",
  next_run_at: "pg/text@1",
  claim_token: "pg/text@1",
  resend_state: "pg/text@1",
  resend_due_at: "pg/text@1",
  last_error: "pg/text@1",
} as const;

type RawDispatch = {
  id: string;
  workspace_id: string;
  campaign_id: string;
  mode: string;
  channel: string;
  mailbox_id: string | null;
  phase: string;
  audience: unknown;
  state: unknown;
  next_run_at: string | null;
  claim_token: string | null;
  resend_state: string;
  resend_due_at: string | null;
  last_error: string | null;
};

/** Postgres `timestamptz::text` ("2026-12-10 10:00:00.123+00") as an ISO instant. */
function isoOrNull(value: string | null): string | null {
  if (!value) return null;
  const ms = Date.parse(value.trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function toDispatch(row: RawDispatch): EmailDispatchRecord {
  const audience = Array.isArray(row.audience)
    ? row.audience.filter((v): v is string => typeof v === "string")
    : [];
  const state =
    row.state && typeof row.state === "object" && !Array.isArray(row.state)
      ? (row.state as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    campaignId: row.campaign_id,
    mode: row.mode,
    channel: row.channel,
    mailboxId: row.mailbox_id,
    phase: row.phase,
    audience,
    state,
    nextRunAt: isoOrNull(row.next_run_at),
    claimToken: row.claim_token,
    resendState: row.resend_state,
    resendDueAt: isoOrNull(row.resend_due_at),
    lastError: row.last_error,
  };
}

export async function getEmailDispatch(
  workspaceId: string,
  campaignId: string,
): Promise<EmailDispatchRecord | null> {
  const db = getDb();
  const plan = db.raw.sql`
    SELECT id, workspace_id, campaign_id, mode, channel, mailbox_id::text AS mailbox_id,
      phase, audience, state, next_run_at::text AS next_run_at, claim_token::text AS claim_token,
      resend_state, resend_due_at::text AS resend_due_at, last_error
    FROM marketing_email_dispatches
    WHERE workspace_id = ${workspaceId}::uuid AND campaign_id = ${campaignId}::uuid`
    .returnsRow(dispatchRow)
    .build();
  const [row] = await db.runtime().query(plan);
  return row ? toDispatch(row as RawDispatch) : null;
}

// ---------------------------------------------------------------------------
// Activation

const INSERT_CHUNK = 1000;

function sendRowsPlan(
  workspaceId: string,
  campaignId: string,
  round: number,
  rows: readonly EmailSendRow[],
) {
  const payload = JSON.stringify(
    rows.map((row) => ({
      email: row.email.trim().toLowerCase(),
      contact_id: row.contactId,
      cohort: row.cohort,
      variant_label: row.variantLabel,
      status: row.status,
      due_at: row.dueAt,
    })),
  );
  return getDb().raw.sql`
    INSERT INTO marketing_email_sends
      (id, workspace_id, campaign_id, round, contact_id, email, cohort, variant_label, status, due_at, created_at, updated_at)
    SELECT gen_random_uuid(), ${workspaceId}::uuid, ${campaignId}::uuid, ${round}::int,
      r.contact_id, r.email, r.cohort, r.variant_label, r.status, r.due_at, now(), now()
    FROM jsonb_to_recordset(${payload}::jsonb)
      AS r(email text, contact_id uuid, cohort text, variant_label text, status text, due_at timestamptz)
    WHERE r.email <> ''
    ON CONFLICT (campaign_id, round, email) DO NOTHING
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
}

/** Inserts ledger rows in chunks; returns how many were new. */
export async function insertEmailSends(
  workspaceId: string,
  campaignId: string,
  round: number,
  rows: readonly EmailSendRow[],
): Promise<number> {
  let inserted = 0;
  for (let index = 0; index < rows.length; index += INSERT_CHUNK) {
    const chunk = rows.slice(index, index + INSERT_CHUNK);
    inserted += (await getDb().runtime().query(sendRowsPlan(workspaceId, campaignId, round, chunk))).length;
  }
  return inserted;
}

export type ActivateEmailDispatchInput = {
  campaignId: string;
  mode: "batch" | "rss" | "smart" | "ab";
  channel: string;
  mailboxId: string | null;
  audience: readonly string[];
  phase: "active" | "testing";
  nextRunAt: string;
  state: Record<string, unknown>;
  /** Ledger rows for round 0 (none for RSS, whose items get their own campaigns). */
  sends: readonly EmailSendRow[];
  /** RSS: guids already in the feed at activation, recorded as seen. */
  seenGuids: readonly string[];
};

/**
 * Starts sending: locks the campaign, refuses one that is not a draft (or a
 * failed campaign) or already has a running dispatch, then writes the
 * dispatch, the ledger and the campaign state in one transaction.
 * Recipients already in the ledger keep their row (and are never sent twice);
 * rows the provider rejected outright are queued again.
 */
export async function activateEmailDispatch(
  workspaceId: string,
  input: ActivateEmailDispatchInput,
): Promise<EmailDispatchRecord> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [campaign] = await tx.query(
      db.raw.sql`SELECT status FROM marketing_email_campaigns
        WHERE id = ${input.campaignId}::uuid AND workspace_id = ${workspaceId}::uuid FOR UPDATE`
        .returnsRow({ status: "pg/text@1" })
        .build(),
    );
    if (!campaign) throw new MarketingEmailDispatchConflictError("This email campaign doesn't exist.");
    if (campaign.status !== "draft" && campaign.status !== "failed") {
      throw new MarketingEmailDispatchConflictError(
        "Only a draft (or failed) campaign can start sending.",
      );
    }
    const [existing] = await tx.query(
      db.raw.sql`SELECT phase, mode FROM marketing_email_dispatches
        WHERE campaign_id = ${input.campaignId}::uuid FOR UPDATE`
        .returnsRow({ phase: "pg/text@1", mode: "pg/text@1" })
        .build(),
    );
    if (existing && existing.mode !== "track" && !["done", "failed"].includes(existing.phase)) {
      throw new MarketingEmailDispatchConflictError("This campaign is already sending.");
    }
    if (existing) {
      await tx.query(
        db.raw.sql`DELETE FROM marketing_email_dispatches WHERE campaign_id = ${input.campaignId}::uuid RETURNING id`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
    }
    await tx.query(
      db.raw.sql`INSERT INTO marketing_email_dispatches
        (id, workspace_id, campaign_id, mode, channel, mailbox_id, phase, audience, state, next_run_at, resend_state, created_at, updated_at)
        VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${input.campaignId}::uuid, ${input.mode}, ${input.channel},
          NULLIF(${input.mailboxId ?? ""}, '')::uuid, ${input.phase}, ${JSON.stringify(input.audience)}::jsonb,
          ${JSON.stringify(input.state)}::jsonb, ${input.nextRunAt}::timestamptz, 'none', now(), now())
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    await tx.query(
      db.raw.sql`UPDATE marketing_email_sends
        SET status = 'pending', error = NULL, claim_token = NULL, claimed_at = NULL, updated_at = now()
        WHERE campaign_id = ${input.campaignId}::uuid AND round = 0 AND status = 'failed'
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    for (let index = 0; index < input.sends.length; index += INSERT_CHUNK) {
      await tx.query(
        sendRowsPlan(workspaceId, input.campaignId, 0, input.sends.slice(index, index + INSERT_CHUNK)),
      );
    }
    if (input.seenGuids.length > 0) {
      await tx.query(
        db.raw.sql`INSERT INTO marketing_email_rss_items (id, workspace_id, campaign_id, item_guid, created_at)
          SELECT gen_random_uuid(), ${workspaceId}::uuid, ${input.campaignId}::uuid, left(g, 512), now()
          FROM jsonb_array_elements_text(${JSON.stringify(input.seenGuids)}::jsonb) AS g
          ON CONFLICT (campaign_id, item_guid) DO NOTHING
          RETURNING id`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
    }
    await tx.query(
      db.raw.sql`UPDATE marketing_email_campaigns
        SET status = 'scheduled', provider = ${input.channel}, scheduled_at = ${input.nextRunAt}::timestamptz,
            sent_at = NULL, last_error = NULL, updated_at = now()
        WHERE id = ${input.campaignId}::uuid AND workspace_id = ${workspaceId}::uuid
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
  });
  const created = await getEmailDispatch(workspaceId, input.campaignId);
  if (!created) throw new Error("The dispatch could not be read back.");
  return created;
}

// ---------------------------------------------------------------------------
// Claims

function claimDispatchesPlan(limit: number, leaseSeconds: number, resend: boolean) {
  const db = getDb();
  return resend
    ? db.raw.sql`
      UPDATE marketing_email_dispatches AS d
      SET claim_token = gen_random_uuid(),
          claimed_until = clock_timestamp() + make_interval(secs => ${leaseSeconds}::int),
          updated_at = now()
      WHERE d.id IN (
        SELECT s.id FROM marketing_email_dispatches s
        LEFT JOIN workspace_features f ON f.workspace_id = s.workspace_id
        WHERE s.resend_state = 'pending'
          AND s.phase = 'done'
          AND s.resend_due_at IS NOT NULL AND s.resend_due_at <= now()
          AND (s.claimed_until IS NULL OR s.claimed_until < clock_timestamp())
          AND COALESCE(f.marketing_emails, true)
        ORDER BY s.resend_due_at ASC
        LIMIT ${limit}::int
        FOR UPDATE OF s SKIP LOCKED
      )
      RETURNING d.id, d.workspace_id, d.campaign_id, d.mode, d.channel, d.mailbox_id::text AS mailbox_id,
        d.phase, d.audience, d.state, d.next_run_at::text AS next_run_at, d.claim_token::text AS claim_token,
        d.resend_state, d.resend_due_at::text AS resend_due_at, d.last_error`
        .returnsRow(dispatchRow)
        .build()
    : db.raw.sql`
      UPDATE marketing_email_dispatches AS d
      SET claim_token = gen_random_uuid(),
          claimed_until = clock_timestamp() + make_interval(secs => ${leaseSeconds}::int),
          updated_at = now()
      WHERE d.id IN (
        SELECT s.id FROM marketing_email_dispatches s
        LEFT JOIN workspace_features f ON f.workspace_id = s.workspace_id
        WHERE s.phase IN ('active', 'testing', 'waiting', 'winner', 'resending')
          AND s.next_run_at IS NOT NULL AND s.next_run_at <= now()
          AND (s.claimed_until IS NULL OR s.claimed_until < clock_timestamp())
          AND COALESCE(f.marketing_emails, true)
        ORDER BY s.next_run_at ASC
        LIMIT ${limit}::int
        FOR UPDATE OF s SKIP LOCKED
      )
      RETURNING d.id, d.workspace_id, d.campaign_id, d.mode, d.channel, d.mailbox_id::text AS mailbox_id,
        d.phase, d.audience, d.state, d.next_run_at::text AS next_run_at, d.claim_token::text AS claim_token,
        d.resend_state, d.resend_due_at::text AS resend_due_at, d.last_error`
        .returnsRow(dispatchRow)
        .build();
}

/** Claims due dispatches for `leaseSeconds`; an expired lease can be claimed again. */
export async function claimDueEmailDispatches(
  limit: number,
  leaseSeconds: number,
): Promise<ClaimedEmailDispatch[]> {
  const rows = await getDb().runtime().query(claimDispatchesPlan(limit, leaseSeconds, false));
  return rows.map((row) => toDispatch(row as RawDispatch) as ClaimedEmailDispatch);
}

/** Claims sent campaigns whose automatic resend to non-openers is due. */
export async function claimDueEmailResends(
  limit: number,
  leaseSeconds: number,
): Promise<ClaimedEmailDispatch[]> {
  const rows = await getDb().runtime().query(claimDispatchesPlan(limit, leaseSeconds, true));
  return rows.map((row) => toDispatch(row as RawDispatch) as ClaimedEmailDispatch);
}

export type EmailDispatchPatch = {
  phase: string;
  nextRunAt: string | null;
  state: Record<string, unknown>;
  lastError: string | null;
  resendState: string;
  resendDueAt: string | null;
};

/**
 * Writes a claimed dispatch's new state and drops the claim. Only the holder
 * of `claimToken` can do this; a dispatch the owner paused meanwhile stays
 * paused. Returns false when the claim was lost.
 */
export async function releaseEmailDispatch(
  id: string,
  claimToken: string,
  patch: EmailDispatchPatch,
): Promise<boolean> {
  // A pause during the run wins over a phase that would keep sending; a
  // finished (done / failed) result is written as is.
  const keepPaused = ACTIVE_PHASES.includes(patch.phase);
  const plan = getDb().raw.sql`
    UPDATE marketing_email_dispatches
    SET phase = CASE WHEN phase = 'paused' AND ${keepPaused ? "t" : "f"}::boolean THEN 'paused' ELSE ${patch.phase}::text END,
        next_run_at = NULLIF(${patch.nextRunAt ?? ""}, '')::timestamptz,
        state = CASE WHEN phase = 'paused' AND ${keepPaused ? "t" : "f"}::boolean
          THEN ${JSON.stringify(patch.state)}::jsonb || jsonb_build_object('pausedFrom', ${patch.phase}::text)
          ELSE ${JSON.stringify(patch.state)}::jsonb END,
        last_error = NULLIF(${patch.lastError ?? ""}, ''),
        resend_state = ${patch.resendState},
        resend_due_at = NULLIF(${patch.resendDueAt ?? ""}, '')::timestamptz,
        claim_token = NULL, claimed_until = NULL, updated_at = now()
    WHERE id = ${id}::uuid AND claim_token = ${claimToken}::uuid
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/** Owner pause: the tick skips the dispatch until it is resumed. */
export async function pauseEmailDispatch(workspaceId: string, campaignId: string): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_dispatches
    SET state = state || jsonb_build_object('pausedFrom', phase), phase = 'paused', updated_at = now()
    WHERE workspace_id = ${workspaceId}::uuid AND campaign_id = ${campaignId}::uuid
      AND phase IN ('active', 'testing', 'waiting', 'winner', 'resending')
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

export async function resumeEmailDispatch(workspaceId: string, campaignId: string): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_dispatches
    SET phase = CASE WHEN state->>'pausedFrom' IN ('active', 'testing', 'waiting', 'winner', 'resending')
                     THEN state->>'pausedFrom' ELSE 'active' END,
        state = state - 'pausedFrom',
        next_run_at = LEAST(COALESCE(next_run_at, now()), now()),
        last_error = NULL, updated_at = now()
    WHERE workspace_id = ${workspaceId}::uuid AND campaign_id = ${campaignId}::uuid AND phase = 'paused'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

// ---------------------------------------------------------------------------
// Ledger

/** Claims up to `limit` due ledger rows of one campaign round (optionally one cohort). */
export async function claimEmailSends(
  campaignId: string,
  input: { round: number; cohort: string | null; limit: number },
): Promise<ClaimedEmailSend[]> {
  if (input.limit <= 0) return [];
  const token = randomUUID();
  const plan = getDb().raw.sql`
    UPDATE marketing_email_sends
    SET status = 'claimed', claim_token = ${token}::uuid, claimed_at = clock_timestamp(), updated_at = now()
    WHERE id IN (
      SELECT id FROM marketing_email_sends
      WHERE campaign_id = ${campaignId}::uuid AND round = ${input.round}::int
        AND status = 'pending' AND due_at <= now()
        AND (${input.cohort ?? ""}::text = '' OR cohort = ${input.cohort ?? ""}::text)
      ORDER BY due_at ASC, id ASC
      LIMIT ${input.limit}::int
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, contact_id::text AS contact_id, email, cohort, variant_label`
    .returnsRow({
      id: "pg/uuid@1",
      contact_id: "pg/text@1",
      email: "pg/text@1",
      cohort: "pg/text@1",
      variant_label: "pg/text@1",
    })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({
    id: row.id,
    contactId: row.contact_id,
    email: row.email,
    cohort: row.cohort,
    variantLabel: row.variant_label,
    claimToken: token,
  }));
}

/** Records how one claimed send went; `pending` puts it back untouched (never attempted). */
export async function finishEmailSend(
  id: string,
  claimToken: string,
  outcome: EmailSendOutcome,
): Promise<boolean> {
  const status = outcome.status;
  const error = "error" in outcome ? outcome.error.slice(0, 500) : "";
  const messageId = outcome.status === "sent" ? (outcome.providerMessageId ?? "") : "";
  const plan = getDb().raw.sql`
    UPDATE marketing_email_sends
    SET status = ${status}::text,
        error = NULLIF(${error}::text, ''),
        provider_message_id = COALESCE(NULLIF(${messageId}::text, ''), provider_message_id),
        sent_at = CASE WHEN ${status}::text = 'sent' THEN clock_timestamp() ELSE sent_at END,
        claim_token = NULL,
        claimed_at = CASE WHEN ${status}::text = 'pending' THEN NULL ELSE claimed_at END,
        updated_at = now()
    WHERE id = ${id}::uuid AND claim_token = ${claimToken}::uuid AND status = 'claimed'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

/**
 * Claims that never finished (the worker died mid-send) may have reached the
 * provider, so they become `unknown` and are never sent again.
 */
export async function sweepStaleEmailSends(staleMinutes: number): Promise<number> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_sends
    SET status = 'unknown', claim_token = NULL, updated_at = now(),
        error = 'Sending was interrupted; this email may or may not have been delivered, so it is not retried.'
    WHERE status = 'claimed' AND claimed_at < now() - make_interval(mins => ${staleMinutes}::int)
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length;
}

/**
 * A provider-side resend whose worker died before recording the result may
 * already exist at the provider: stop it as `unknown` instead of creating a
 * second one. Returns the affected campaigns.
 */
export async function sweepStaleEmailResends(): Promise<{ workspaceId: string; campaignId: string }[]> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_dispatches
    SET resend_state = 'unknown', claim_token = NULL, claimed_until = NULL, updated_at = now(),
        last_error = 'The automatic resend was interrupted and may already exist at the provider. Check it there.'
    WHERE resend_state = 'running' AND (claimed_until IS NULL OR claimed_until < clock_timestamp())
    RETURNING workspace_id, campaign_id`
    .returnsRow({ workspace_id: "pg/uuid@1", campaign_id: "pg/uuid@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({ workspaceId: row.workspace_id, campaignId: row.campaign_id }));
}

/** Marks a claimed dispatch's provider resend as in flight (only the claim holder can). */
export async function markEmailResendRunning(id: string, claimToken: string): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_dispatches SET resend_state = 'running', updated_at = now()
    WHERE id = ${id}::uuid AND claim_token = ${claimToken}::uuid AND resend_state = 'pending'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length === 1;
}

export async function emailSendCounts(campaignId: string, round: number): Promise<EmailSendCounts> {
  const plan = getDb().raw.sql`
    SELECT status, count(*)::int AS n FROM marketing_email_sends
    WHERE campaign_id = ${campaignId}::uuid AND round = ${round}::int
    GROUP BY status`
    .returnsRow({ status: "pg/text@1", n: "pg/int4@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  const counts: EmailSendCounts = {
    total: 0,
    pending: 0,
    held: 0,
    claimed: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    unknown: 0,
  };
  for (const row of rows) {
    counts.total += row.n;
    if (row.status in counts && row.status !== "total") {
      counts[row.status as Exclude<keyof EmailSendCounts, "total">] += row.n;
    }
  }
  return counts;
}

/** Earliest due time among pending rows of a round, or null. */
export async function nextEmailSendDueAt(campaignId: string, round: number): Promise<string | null> {
  const plan = getDb().raw.sql`
    SELECT min(due_at)::text AS due FROM marketing_email_sends
    WHERE campaign_id = ${campaignId}::uuid AND round = ${round}::int AND status = 'pending'`
    .returnsRow({ due: "pg/text@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return isoOrNull(row?.due ?? null);
}

/** Contacts that must not get marketing email now: unsubscribed (DND), or deleted. */
export async function suppressedEmailContacts(
  workspaceId: string,
  contactIds: readonly string[],
): Promise<Set<string>> {
  const ids = [...new Set(contactIds)].filter(Boolean);
  if (ids.length === 0) return new Set();
  const plan = getDb().raw.sql`
    SELECT id::text AS id FROM crm_contacts
    WHERE workspace_id = ${workspaceId}::uuid
      AND id = ANY(string_to_array(${ids.join(",")}, ',')::uuid[])
      AND (dnd OR dnd_email OR deleted_at IS NOT NULL)`
    .returnsRow({ id: "pg/text@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return new Set(rows.map((row) => row.id));
}

/** Hands the A/B holdout the winning variant and makes it due now. */
export async function releaseEmailHoldout(campaignId: string, label: string): Promise<number> {
  const plan = getDb().raw.sql`
    UPDATE marketing_email_sends
    SET status = 'pending', variant_label = ${label}, due_at = now(), updated_at = now()
    WHERE campaign_id = ${campaignId}::uuid AND round = 0 AND cohort = 'holdout' AND status = 'held'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  return (await getDb().runtime().query(plan)).length;
}

/** Marks the winner and stores each variant's test statistics. */
export async function setEmailVariantWinner(
  workspaceId: string,
  campaignId: string,
  winner: string,
  stats: readonly { label: string; sent: number; opens: number; clicks: number }[],
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const variants = await tx.orm.public.MarketingEmailCampaignVariant.select("id", "label")
      .where({ workspaceId, campaignId })
      .all();
    for (const variant of variants) {
      const own = stats.find((s) => s.label === variant.label);
      await tx.orm.public.MarketingEmailCampaignVariant.select("id")
        .where({ id: variant.id, workspaceId })
        .update({
          winner: variant.label === winner,
          stats: own
            ? ({ sent: own.sent, opens: own.opens, clicks: own.clicks } as JsonValue)
            : null,
        });
    }
  });
}

/** Recipients a round reached (for the resend to non-openers). */
export async function sentEmailRecipients(
  campaignId: string,
  round: number,
): Promise<{ email: string; contactId: string | null }[]> {
  const plan = getDb().raw.sql`
    SELECT email, contact_id::text AS contact_id FROM marketing_email_sends
    WHERE campaign_id = ${campaignId}::uuid AND round = ${round}::int AND status = 'sent'`
    .returnsRow({ email: "pg/text@1", contact_id: "pg/text@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.map((row) => ({ email: row.email, contactId: row.contact_id }));
}

/** Delivered campaign mail of the last 60 days (Smart Send's personalisation threshold). */
export async function emailDeliveredLast60Days(workspaceId: string): Promise<number> {
  const plan = getDb().raw.sql`
    SELECT
      (SELECT count(*) FROM marketing_email_sends
        WHERE workspace_id = ${workspaceId}::uuid AND status = 'sent' AND sent_at > now() - interval '60 days')::int
      + (SELECT count(*) FROM mailbox_sends
        WHERE workspace_id = ${workspaceId}::uuid AND purpose = 'campaign' AND status = 'sent'
          AND sent_at > now() - interval '60 days')::int AS n`
    .returnsRow({ n: "pg/int4@1" })
    .build();
  const [row] = await getDb().runtime().query(plan);
  return row?.n ?? 0;
}

/**
 * Hour-of-day histogram (in `timeZone`) of when each contact wrote to the
 * workspace in the last 180 days, keyed by contact id. The workspace-wide
 * sum is the cohort model for Smart Send.
 */
export async function contactEngagementHours(
  workspaceId: string,
  timeZone: string,
): Promise<Map<string, number[]>> {
  const plan = getDb().raw.sql`
    SELECT c.crm_contact_id::text AS contact_id,
      extract(hour FROM (m.created_at AT TIME ZONE ${timeZone}::text))::int AS hour,
      count(*)::int AS n
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.workspace_id = ${workspaceId}::uuid AND m.author = 'visitor'
      AND c.crm_contact_id IS NOT NULL AND m.created_at > now() - interval '180 days'
    GROUP BY 1, 2`
    .returnsRow({ contact_id: "pg/text@1", hour: "pg/int4@1", n: "pg/int4@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  const result = new Map<string, number[]>();
  for (const row of rows) {
    const histogram = result.get(row.contact_id) ?? Array.from({ length: 24 }, () => 0);
    if (row.hour >= 0 && row.hour < 24) histogram[row.hour] = (histogram[row.hour] ?? 0) + row.n;
    result.set(row.contact_id, histogram);
  }
  return result;
}

// ---------------------------------------------------------------------------
// RSS

export type EmailRssChildInput = {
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
  sends: readonly EmailSendRow[];
};

/**
 * Claims a feed item and turns it into its own campaign, dispatch and ledger
 * in one transaction. Returns null when the item was already seen (by an
 * earlier run, a concurrent tick or the activation seed).
 */
export async function createEmailRssItemCampaign(
  workspaceId: string,
  input: EmailRssChildInput,
): Promise<string | null> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [reserved] = await tx.query(
      db.raw.sql`INSERT INTO marketing_email_rss_items (id, workspace_id, campaign_id, item_guid, created_at)
        VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${input.parentCampaignId}::uuid, ${input.itemGuid.slice(0, 512)}, now())
        ON CONFLICT (campaign_id, item_guid) DO NOTHING
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    if (!reserved) return null;
    const child = await tx.orm.public.MarketingEmailCampaign.select("id").create({
      workspaceId,
      name: asVarchar<160>(input.name.slice(0, 160)),
      subject: input.subject,
      html: input.html,
      text: input.text,
      previewText: input.previewText,
      senderName: input.senderName,
      senderEmail: input.senderEmail,
      kind: "campaign",
      status: "scheduled",
      provider: asVarchar<40>(input.channel),
      folderId: input.folderId,
    });
    await tx.query(
      db.raw.sql`INSERT INTO marketing_email_dispatches
        (id, workspace_id, campaign_id, mode, channel, mailbox_id, phase, audience, state, next_run_at, resend_state, created_at, updated_at)
        VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${child.id}::uuid, 'now', ${input.channel},
          NULLIF(${input.mailboxId ?? ""}, '')::uuid, 'active', '[]'::jsonb,
          ${JSON.stringify({ rssParentId: input.parentCampaignId })}::jsonb, now(), 'none', now(), now())
        RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    for (let index = 0; index < input.sends.length; index += INSERT_CHUNK) {
      await tx.query(sendRowsPlan(workspaceId, child.id, 0, input.sends.slice(index, index + INSERT_CHUNK)));
    }
    await tx.query(
      db.raw.sql`UPDATE marketing_email_rss_items SET child_campaign_id = ${child.id}::uuid
        WHERE id = ${reserved.id}::uuid RETURNING id`
        .returnsRow({ id: "pg/uuid@1" })
        .build(),
    );
    return child.id;
  });
}

// ---------------------------------------------------------------------------
// Resend tracking for campaigns sent outside the tick

/**
 * Records (or clears) when a campaign sent through a provider campaign is due
 * for its automatic resend. Does not touch a resend that already ran.
 */
export async function trackEmailCampaignResend(
  workspaceId: string,
  campaignId: string,
  input: { channel: string; dueAt: string | null; supported: boolean },
): Promise<void> {
  const state = !input.supported ? "unsupported" : input.dueAt ? "pending" : "none";
  const plan = getDb().raw.sql`
    INSERT INTO marketing_email_dispatches
      (id, workspace_id, campaign_id, mode, channel, phase, audience, state, resend_state, resend_due_at, created_at, updated_at)
    VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${campaignId}::uuid, 'track', ${input.channel}, 'done',
      '[]'::jsonb, '{}'::jsonb, ${state}, NULLIF(${input.dueAt ?? ""}, '')::timestamptz, now(), now())
    ON CONFLICT (campaign_id) DO UPDATE
      SET resend_state = CASE WHEN marketing_email_dispatches.resend_state IN ('none', 'pending', 'unsupported')
                              THEN EXCLUDED.resend_state ELSE marketing_email_dispatches.resend_state END,
          resend_due_at = CASE WHEN marketing_email_dispatches.resend_state IN ('none', 'pending', 'unsupported')
                              THEN EXCLUDED.resend_due_at ELSE marketing_email_dispatches.resend_due_at END,
          updated_at = now()
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  await getDb().runtime().query(plan);
}
