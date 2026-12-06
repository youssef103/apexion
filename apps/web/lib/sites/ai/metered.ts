import {
  siteAiPeriod,
  siteAiResetsAt,
  type SiteAiFailureReason,
  type SiteAiUsage,
} from "@systemcraft/shared";
import { SiteAiRunError, usageFromError } from "./run";

/**
 * Quota wrapper around one model call: reserve one unit (atomic in the
 * ledger), run, commit tokens on success. The client request id is the
 * idempotency key.
 *
 * Failure policy: a provider error, timeout or unavailable service never
 * produced a usable answer, so the unit is refunded. An answer the provider
 * did generate (and bill) but we could not use (`invalid_output`: truncated at
 * the token cap, malformed, wrong shape) is charged: the unit stays consumed
 * and the tokens the provider reported are committed. Otherwise a prompt that
 * reliably yields oversized output could be retried for free forever. Because
 * the request is then committed, a retry needs a fresh request id.
 */

export type SiteAiLedger = {
  reserve(input: {
    workspaceId: string;
    requestId: string;
    operation: string;
    period: string;
    limit: number;
  }): Promise<
    | { status: "reserved"; used: number }
    | { status: "exhausted"; used: number }
    | { status: "duplicate" }
  >;
  commit(input: {
    workspaceId: string;
    requestId: string;
    inputTokens: number;
    outputTokens: number;
  }): Promise<unknown>;
  refund(input: { workspaceId: string; requestId: string }): Promise<unknown>;
};

export type SiteAiMeterDeps = {
  ledger: SiteAiLedger;
  now: () => Date;
  limit: number;
  /** Receives non-sensitive diagnostics only (never prompts or outputs). */
  log?: (event: string, details: Record<string, string>) => void;
};

/** Raised for failures the UI renders with a typed code. */
export class SiteAiMeterError extends Error {
  readonly kind: "quota_exhausted" | "failed";
  readonly reason: SiteAiFailureReason | null;
  readonly usage: SiteAiUsage | null;
  constructor(
    kind: "quota_exhausted" | "failed",
    reason: SiteAiFailureReason | null,
    usage: SiteAiUsage | null,
  ) {
    super(
      kind === "quota_exhausted"
        ? "Sites AI quota exhausted"
        : `Sites AI failed: ${reason}`,
    );
    this.name = "SiteAiMeterError";
    this.kind = kind;
    this.reason = reason;
    this.usage = usage;
  }
}

function failureReason(error: unknown): SiteAiFailureReason {
  if (error instanceof SiteAiRunError) return error.reason;
  if (
    error instanceof Error &&
    (error.name === "SiteAiInvalidOutputError" ||
      error.name === "SiteAiLedgerUnavailableError")
  ) {
    return error.name === "SiteAiInvalidOutputError"
      ? "invalid_output"
      : "unavailable";
  }
  return "provider_error";
}

export async function runMetered<T>(
  deps: SiteAiMeterDeps,
  request: { workspaceId: string; requestId: string; operation: string },
  work: () => Promise<{ value: T; inputTokens: number; outputTokens: number }>,
): Promise<{ value: T; usage: SiteAiUsage }> {
  const now = deps.now();
  const period = siteAiPeriod(now);
  const resetsAt = siteAiResetsAt(now);

  let reservation: Awaited<ReturnType<SiteAiLedger["reserve"]>>;
  try {
    reservation = await deps.ledger.reserve({
      ...request,
      period,
      limit: deps.limit,
    });
  } catch (error) {
    deps.log?.("reserve_failed", {
      operation: request.operation,
      error: error instanceof Error ? error.name : "unknown",
    });
    throw new SiteAiMeterError("failed", "unavailable", null);
  }
  if (reservation.status === "exhausted") {
    throw new SiteAiMeterError("quota_exhausted", null, {
      used: Math.min(reservation.used, deps.limit),
      limit: deps.limit,
      resetsAt,
    });
  }
  if (reservation.status === "duplicate") {
    throw new SiteAiMeterError("failed", "duplicate_request", null);
  }

  let result: Awaited<ReturnType<typeof work>>;
  try {
    result = await work();
  } catch (error) {
    const reason = failureReason(error);
    if (reason === "invalid_output") {
      const spent = usageFromError(error);
      try {
        await deps.ledger.commit({
          workspaceId: request.workspaceId,
          requestId: request.requestId,
          inputTokens: spent?.inputTokens ?? 0,
          outputTokens: spent?.outputTokens ?? 0,
        });
      } catch (commitError) {
        deps.log?.("commit_failed", {
          operation: request.operation,
          error: commitError instanceof Error ? commitError.name : "unknown",
        });
      }
    } else {
      try {
        await deps.ledger.refund({
          workspaceId: request.workspaceId,
          requestId: request.requestId,
        });
      } catch (refundError) {
        deps.log?.("refund_failed", {
          operation: request.operation,
          error: refundError instanceof Error ? refundError.name : "unknown",
        });
      }
    }
    deps.log?.("failed", { operation: request.operation, reason });
    throw new SiteAiMeterError("failed", reason, null);
  }

  try {
    await deps.ledger.commit({
      workspaceId: request.workspaceId,
      requestId: request.requestId,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    });
  } catch (error) {
    // The unit stays reserved (counted); the user still gets their result.
    deps.log?.("commit_failed", {
      operation: request.operation,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
  return {
    value: result.value,
    usage: { used: reservation.used, limit: deps.limit, resetsAt },
  };
}
