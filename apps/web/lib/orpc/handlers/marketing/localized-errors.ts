import "server-only";
import { ORPCError } from "@orpc/server";
import { getTranslations } from "next-intl/server";

export type MarketingErrorKey =
  | "currencyMismatch"
  | "adCampaignNotFound"
  | "adAccountNotFound"
  | "adPixelNotFound";

/**
 * Message in the caller's locale (from `growth.errors`), falling back to the
 * domain error's English text when no request locale is available, e.g. in
 * tests or a background job.
 */
export async function localizedMessage(
  key: MarketingErrorKey,
  fallback: string,
  values: Record<string, string | number> = {},
): Promise<string> {
  try {
    const t = await getTranslations("growth.errors");
    return t(key, values);
  } catch {
    return fallback;
  }
}

export async function localizedError(
  code: "BAD_REQUEST" | "NOT_FOUND",
  key: MarketingErrorKey,
  fallback: string,
  values?: Record<string, string | number>,
): Promise<ORPCError<typeof code, undefined>> {
  return new ORPCError(code, { message: await localizedMessage(key, fallback, values) });
}
