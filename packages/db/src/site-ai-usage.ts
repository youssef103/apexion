import { getDb } from "./client.ts";

/**
 * Monthly Sites AI quota ledger.
 *
 * `reserve` takes one unit before the model is called, `commit` records the
 * token totals after a good result, `refund` gives the unit back after a
 * failure. `site_ai_requests` holds one row per client request id, which makes
 * every call idempotent: the same id is never reserved twice unless the
 * earlier attempt was refunded.
 */

export type SiteAiReservation =
  | { status: "reserved"; used: number }
  | { status: "exhausted"; used: number }
  /** The request id already reserved or committed a unit; nothing was charged. */
  | { status: "duplicate" };

export type SiteAiUsageRecord = {
  used: number;
  inputTokens: number;
  outputTokens: number;
};

/** The ledger tables are missing (migration not applied). */
export class SiteAiLedgerUnavailableError extends Error {
  constructor() {
    super("The Sites AI usage tables are not available yet.");
    this.name = "SiteAiLedgerUnavailableError";
  }
}

/** Thrown inside the reserve transaction to roll the claim back. */
class QuotaExhausted extends Error {
  readonly used: number;
  constructor(used: number) {
    super("quota exhausted");
    this.used = used;
  }
}

function isMissingRelation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const state =
    "sqlState" in error
      ? error.sqlState
      : "code" in error
        ? error.code
        : undefined;
  if (state === "42P01") return true;
  const message = error instanceof Error ? error.message : "";
  return (
    /site_ai_(usage|requests)/i.test(message) && /does not exist/i.test(message)
  );
}

const MAX_TOKENS = 10_000_000;
function clampTokens(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_TOKENS, Math.max(0, Math.trunc(value)));
}

function usagePlan(workspaceId: string, period: string) {
  return getDb().raw.sql`
    SELECT requests::int AS requests, input_tokens::int AS input_tokens,
      output_tokens::int AS output_tokens
    FROM site_ai_usage
    WHERE workspace_id = ${workspaceId}::uuid AND period = ${period}`
    .returnsRow({
      requests: "pg/int4@1",
      input_tokens: "pg/int4@1",
      output_tokens: "pg/int4@1",
    })
    .build();
}

export async function getSiteAiUsageForPeriod(
  workspaceId: string,
  period: string,
): Promise<SiteAiUsageRecord> {
  const db = getDb();
  try {
    const [row] = await db.runtime().query(usagePlan(workspaceId, period));
    return {
      used: row?.requests ?? 0,
      inputTokens: row?.input_tokens ?? 0,
      outputTokens: row?.output_tokens ?? 0,
    };
  } catch (error) {
    if (isMissingRelation(error)) throw new SiteAiLedgerUnavailableError();
    throw error;
  }
}

/**
 * Atomically claims the request id and one unit of the period's quota.
 *
 * The unit is taken by one guarded upsert (`requests < limit`), whose row lock
 * serializes concurrent callers, so the cap cannot be exceeded. The claim and
 * the unit live in one transaction: when the cap is hit the claim rolls back.
 */
export async function reserveSiteAiRequest(input: {
  workspaceId: string;
  requestId: string;
  operation: string;
  period: string;
  limit: number;
}): Promise<SiteAiReservation> {
  const db = getDb();
  const claim = db.raw.sql`
    INSERT INTO site_ai_requests
      (id, workspace_id, request_id, period, operation, state, updated_at)
    VALUES (gen_random_uuid(), ${input.workspaceId}::uuid, ${input.requestId},
      ${input.period}, ${input.operation}, 'reserved', now())
    ON CONFLICT (workspace_id, request_id) DO UPDATE SET
      state = 'reserved',
      period = EXCLUDED.period,
      operation = EXCLUDED.operation,
      input_tokens = 0,
      output_tokens = 0,
      updated_at = now()
    WHERE site_ai_requests.state = 'refunded'
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const bump = db.raw.sql`
    INSERT INTO site_ai_usage (id, workspace_id, period, requests, updated_at)
    VALUES (gen_random_uuid(), ${input.workspaceId}::uuid, ${input.period}, 1, now())
    ON CONFLICT (workspace_id, period) DO UPDATE SET
      requests = site_ai_usage.requests + 1,
      updated_at = now()
    WHERE site_ai_usage.requests < ${input.limit}::int
    RETURNING requests::int AS requests`
    .returnsRow({ requests: "pg/int4@1" })
    .build();
  const reap = db.raw.sql`
    WITH stale AS (
      UPDATE site_ai_requests SET state = 'refunded', updated_at = now()
      WHERE workspace_id = ${input.workspaceId}::uuid
        AND state = 'reserved'
        AND updated_at < now() - interval '10 minutes'
      RETURNING period
    ), expired AS (
      SELECT period, count(*)::int AS requests FROM stale GROUP BY period
    )
    UPDATE site_ai_usage u SET
      requests = GREATEST(u.requests - expired.requests, 0),
      updated_at = now()
    FROM expired
    WHERE u.workspace_id = ${input.workspaceId}::uuid AND u.period = expired.period`
    .returnsRow({ period: "sql/varchar@1" })
    .build();
  try {
    await db.transaction(async (tx) => {
      await tx.query(reap);
    });
    if (input.limit <= 0) {
      const current = await getSiteAiUsageForPeriod(
        input.workspaceId,
        input.period,
      );
      return { status: "exhausted", used: current.used };
    }
    return await db.transaction(async (tx) => {
      const [claimed] = await tx.query(claim);
      if (!claimed) return { status: "duplicate" } as const;
      const [counted] = await tx.query(bump);
      if (!counted) {
        try {
          const [current] = await tx.query(
            usagePlan(input.workspaceId, input.period),
          );
          throw new QuotaExhausted(current?.requests ?? 0);
        } catch (error) {
          if (error instanceof QuotaExhausted) throw error;
          throw new QuotaExhausted(input.limit);
        }
      }
      return { status: "reserved", used: counted.requests } as const;
    });
  } catch (error) {
    if (error instanceof QuotaExhausted) {
      return { status: "exhausted", used: error.used };
    }
    if (isMissingRelation(error)) throw new SiteAiLedgerUnavailableError();
    throw error;
  }
}

/** Marks a reserved request done and adds its token totals. False when not reserved. */
export async function commitSiteAiRequest(input: {
  workspaceId: string;
  requestId: string;
  inputTokens: number;
  outputTokens: number;
}): Promise<boolean> {
  const db = getDb();
  const tokensIn = clampTokens(input.inputTokens);
  const tokensOut = clampTokens(input.outputTokens);
  const plan = db.raw.sql`
    WITH done AS (
      UPDATE site_ai_requests SET
        state = 'committed',
        input_tokens = ${tokensIn}::int,
        output_tokens = ${tokensOut}::int,
        updated_at = now()
      WHERE workspace_id = ${input.workspaceId}::uuid
        AND request_id = ${input.requestId}
        AND state = 'reserved'
      RETURNING period
    )
    UPDATE site_ai_usage u SET
      input_tokens = LEAST(u.input_tokens + ${tokensIn}::int, 2000000000),
      output_tokens = LEAST(u.output_tokens + ${tokensOut}::int, 2000000000),
      updated_at = now()
    FROM done
    WHERE u.workspace_id = ${input.workspaceId}::uuid AND u.period = done.period
    RETURNING u.requests::int AS requests`
    .returnsRow({ requests: "pg/int4@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}

/**
 * Gives a reserved unit back (failure, timeout, invalid output). Idempotent:
 * only a request still in the reserved state is refunded, and the counter
 * never drops below zero. False when there was nothing to refund.
 */
export async function refundSiteAiRequest(input: {
  workspaceId: string;
  requestId: string;
}): Promise<boolean> {
  const db = getDb();
  const plan = db.raw.sql`
    WITH undone AS (
      UPDATE site_ai_requests SET state = 'refunded', updated_at = now()
      WHERE workspace_id = ${input.workspaceId}::uuid
        AND request_id = ${input.requestId}
        AND state = 'reserved'
      RETURNING period
    )
    UPDATE site_ai_usage u SET
      requests = GREATEST(u.requests - 1, 0),
      updated_at = now()
    FROM undone
    WHERE u.workspace_id = ${input.workspaceId}::uuid AND u.period = undone.period
    RETURNING u.requests::int AS requests`
    .returnsRow({ requests: "pg/int4@1" })
    .build();
  const rows = await db.runtime().query(plan);
  return rows.length > 0;
}
