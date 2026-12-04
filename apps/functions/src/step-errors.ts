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

/** Message and stack, as stored on the failed job for the run's error panel. */
export function errorDetails(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ? `${error.message}\n${error.stack}` : error.message;
  }
  return String(error);
}

/**
 * A step that ran past its time limit. It gets fewer retries than other
 * failures, because each retry costs the whole timeout again.
 */
export class StepTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StepTimeoutError";
  }
}

/** `cancel` runs when the limit passes, so work that outlives it is stopped. */
export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  label: string,
  cancel?: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      cancel?.();
      reject(new StepTimeoutError(`${label} timed out after ${ms / 1000}s`));
    }, ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
