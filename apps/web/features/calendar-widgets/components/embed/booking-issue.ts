import {
  BookingConflictError,
  CalendarNotConnectedError,
  FeatureDisabledError,
  SiteRateLimitedError,
  SlotUnavailableError,
} from "@systemcraft/shared";

export type BookingIssue =
  "unavailable" | "slotTaken" | "conflict" | "rateLimited" | "generic";

/** How the embed reacts to a failed call; `unavailable` ends the flow without a retry. */
export function bookingIssue(error: unknown): BookingIssue {
  if (
    error instanceof CalendarNotConnectedError ||
    error instanceof FeatureDisabledError
  ) {
    return "unavailable";
  }
  if (error instanceof SlotUnavailableError) return "slotTaken";
  if (error instanceof BookingConflictError) return "conflict";
  if (error instanceof SiteRateLimitedError) return "rateLimited";
  return "generic";
}
