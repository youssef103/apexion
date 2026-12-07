import * as z from "zod";

/** Counts the CRM "in use" errors attach when a record can't be removed yet. */
const inUseDataSchema = z.object({
  contactCount: z.number().int().optional(),
  opportunityCount: z.number().int().optional(),
});

/**
 * A failed call's human sentence, plus the record counts the server sends
 * with the "still in use" errors when they're there.
 */
export function crmErrorMessage(
  error: { message?: string; data?: unknown } | null | undefined,
  fallback: string,
): string {
  if (!error?.message) return fallback;
  const data = inUseDataSchema.safeParse(error.data);
  if (!data.success) return error.message;
  const counts: string[] = [];
  if (data.data.contactCount !== undefined) {
    counts.push(
      `${data.data.contactCount} contact${data.data.contactCount === 1 ? "" : "s"}`,
    );
  }
  if (data.data.opportunityCount !== undefined) {
    counts.push(
      `${data.data.opportunityCount} opportunit${data.data.opportunityCount === 1 ? "y" : "ies"}`,
    );
  }
  return counts.length > 0
    ? `${error.message} (${counts.join(", ")})`
    : error.message;
}
