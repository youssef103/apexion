import type { SiteAiFailureReason } from "@systemcraft/shared";
import type * as z from "zod";

/**
 * The only seam to a model provider. Handlers and the service call
 * `runSiteAi(spec, deps)`; tests pass a fake `generate`.
 */

export type SiteAiRunSpec = {
  /** Fixed instructions. Never contains user content. */
  system: string;
  /** User content as data (a JSON document), never instructions. */
  prompt: string;
  schema: z.ZodType;
  maxOutputTokens: number;
  timeoutMs: number;
};

export type SiteAiGenerateResult = {
  output: unknown;
  usage: { inputTokens: number; outputTokens: number };
};

export type SiteAiGenerate = (
  spec: SiteAiRunSpec,
) => Promise<SiteAiGenerateResult>;

export type SiteAiRunDeps = { generate: SiteAiGenerate };

export type SiteAiTokens = { inputTokens: number; outputTokens: number };

/**
 * A model call that failed. `reason` is safe to show; `cause` is for logs only.
 * `usage` is set when the provider still reported tokens (an invalid or
 * truncated answer was paid for), so the ledger can charge them.
 */
export class SiteAiRunError extends Error {
  readonly reason: Extract<
    SiteAiFailureReason,
    "invalid_output" | "provider_error" | "timeout" | "unavailable"
  >;
  readonly usage: SiteAiTokens | null;
  constructor(
    reason: SiteAiRunError["reason"],
    cause?: unknown,
    usage: SiteAiTokens | null = null,
  ) {
    super(`Sites AI call failed: ${reason}`);
    this.name = "SiteAiRunError";
    this.reason = reason;
    this.usage = usage;
    if (cause !== undefined) this.cause = cause;
  }
}

function cleanTokens(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

/** Token usage the SDK attaches to a failed generation, if any. */
function usageFromCauseChain(error: unknown): SiteAiTokens | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    const usage = (current as { usage?: unknown }).usage;
    if (usage && typeof usage === "object") {
      const record = usage as Record<string, unknown>;
      const inputTokens = cleanTokens(record["inputTokens"]);
      const outputTokens = cleanTokens(record["outputTokens"]);
      if (inputTokens > 0 || outputTokens > 0) {
        return { inputTokens, outputTokens };
      }
    }
    current = current.cause;
  }
  return null;
}

/** Tokens carried by a failure thrown out of `runSiteAi` / `runSiteAiAndBuild`. */
export function usageFromError(error: unknown): SiteAiTokens | null {
  if (error instanceof SiteAiRunError) return error.usage;
  if (error && typeof error === "object" && "usage" in error) {
    const usage = (error as { usage?: unknown }).usage;
    if (usage && typeof usage === "object") {
      const record = usage as Record<string, unknown>;
      return {
        inputTokens: cleanTokens(record["inputTokens"]),
        outputTokens: cleanTokens(record["outputTokens"]),
      };
    }
  }
  return null;
}

/** Error names along the cause chain (the SDK wraps provider errors). */
function errorNames(error: unknown): string[] {
  const names: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    names.push(current.name);
    current = current.cause;
  }
  return names;
}

const INVALID_OUTPUT_NAMES = new Set([
  "AI_NoObjectGeneratedError",
  "NoObjectGeneratedError",
  "AI_JSONParseError",
  "AI_TypeValidationError",
  "ZodError",
]);

function classify(error: unknown): SiteAiRunError["reason"] {
  const names = errorNames(error);
  if (names.some((name) => name === "TimeoutError" || name === "AbortError")) {
    return "timeout";
  }
  if (names.some((name) => INVALID_OUTPUT_NAMES.has(name))) {
    return "invalid_output";
  }
  const message = error instanceof Error ? error.message : "";
  if (
    /isn't configured|api key is required|connection is required/i.test(message)
  ) {
    return "unavailable";
  }
  return "provider_error";
}

/** Runs the model call and normalizes every failure into a `SiteAiRunError`. */
export async function runSiteAi(
  spec: SiteAiRunSpec,
  deps: SiteAiRunDeps,
): Promise<{ output: unknown; inputTokens: number; outputTokens: number }> {
  try {
    const result = await deps.generate(spec);
    return {
      output: result.output,
      inputTokens: Math.max(0, Math.trunc(result.usage.inputTokens || 0)),
      outputTokens: Math.max(0, Math.trunc(result.usage.outputTokens || 0)),
    };
  } catch (error) {
    if (error instanceof SiteAiRunError) throw error;
    const reason = classify(error);
    throw new SiteAiRunError(
      reason,
      error,
      reason === "invalid_output" ? usageFromCauseChain(error) : null,
    );
  }
}

/**
 * `runSiteAi` plus the caller's post-processing. If `build` rejects the
 * output (it was paid for but unusable), the tokens ride on the error so the
 * ledger can charge them.
 */
export async function runSiteAiAndBuild<T>(
  spec: SiteAiRunSpec,
  deps: SiteAiRunDeps,
  build: (output: unknown) => T,
): Promise<{ value: T; inputTokens: number; outputTokens: number }> {
  const result = await runSiteAi(spec, deps);
  try {
    return {
      value: build(result.output),
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    };
  } catch (error) {
    if (error && typeof error === "object") {
      (error as { usage?: SiteAiTokens }).usage = {
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    }
    throw error;
  }
}
