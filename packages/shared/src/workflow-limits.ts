/** Longest a single Wait step may pause a run. Longer waits run as this long. */
export const WORKFLOW_MAX_WAIT_MS = 30 * 86_400_000;

/** Longest a run may stay unfinished, waits included, before it is ended. */
export const WORKFLOW_MAX_RUN_MS = 60 * 86_400_000;

const WAIT_UNIT_MS: Record<string, number> = {
  seconds: 1_000,
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};

/** The wait a step's config asks for, with no cap applied; zero when unset. */
export function requestedWaitMs(config: Record<string, unknown>): number {
  const amount = Number(config["timePeriod"] ?? config["amount"] ?? 0);
  const unit = String(config["unit"] ?? "days");
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  return safeAmount * (WAIT_UNIT_MS[unit] ?? 0);
}

/** Wait duration in milliseconds from a node's config; defaults to zero. */
export function waitDurationMs(config: Record<string, unknown>): number {
  return Math.min(requestedWaitMs(config), WORKFLOW_MAX_WAIT_MS);
}
