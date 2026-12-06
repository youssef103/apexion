import { error } from "@orpc/contract";
import * as z from "zod";
import { FeatureDisabledError, ownerErrors } from "./errors.ts";
import {
  siteAiFailureReasonSchema,
  siteAiUsageSchema,
} from "./schemas/sites-ai.ts";

// Typed, recoverable failures for the Sites AI and template procedures.
// `FEATURE_DISABLED` (flag `siteAi`) is reused from the shared errors.

/** The workspace used its monthly AI requests. */
export const SiteAiQuotaExhaustedError = error("SITE_AI_QUOTA_EXHAUSTED", {
  message: "This workspace has used its AI requests for this month.",
  data: siteAiUsageSchema,
});

/** Too many AI requests in a short window for this workspace. */
export const SiteAiRateLimitedError = error("SITE_AI_RATE_LIMITED", {
  message: "Too many AI requests. Try again shortly.",
  data: z.object({ retryAfterSeconds: z.number().int() }),
});

/**
 * The model call did not produce a usable result. The request did not consume
 * quota. `reason` tells the UI what to say; every reason is retryable except
 * `duplicate_request` (the same request id already ran: use a new id).
 */
export const SiteAiFailedError = error("SITE_AI_FAILED", {
  message: "The AI couldn't complete that request. Try again.",
  data: z.object({ reason: siteAiFailureReasonSchema }),
});

export const SiteTemplateNotFoundError = error("NOT_FOUND", {
  message: "This template doesn't exist.",
});

export const SiteTemplateLimitError = error("SITE_TEMPLATE_LIMIT", {
  message: "This workspace reached the saved template limit.",
  data: z.object({ limit: z.number().int() }),
});

export const siteTemplateErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [SiteTemplateNotFoundError.code]: SiteTemplateNotFoundError,
  [SiteTemplateLimitError.code]: SiteTemplateLimitError,
};

export const siteAiErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [SiteAiQuotaExhaustedError.code]: SiteAiQuotaExhaustedError,
  [SiteAiRateLimitedError.code]: SiteAiRateLimitedError,
  [SiteAiFailedError.code]: SiteAiFailedError,
};

export const siteAiUsageErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
};
