/**
 * A failure that retrying cannot fix: bad configuration, an expression that
 * does not parse, or a destination that is never allowed. The job fails on its
 * first attempt instead of spending the retry budget.
 */
export class PermanentStepError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentStepError";
  }
}

export const STEP_TIMEOUT_MS = 45_000;

/** Message and stack, as stored on the failed job for the run's error panel. */
export function errorDetails(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ? `${error.message}\n${error.stack}` : error.message;
  }
  return String(error);
}

export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms / 1000}s`)),
      ms,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
