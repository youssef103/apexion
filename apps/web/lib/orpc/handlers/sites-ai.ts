import "server-only";
import {
  commitSiteAiRequest,
  getSiteAiUsageForPeriod,
  refundSiteAiRequest,
  reserveSiteAiRequest,
} from "@systemcraft/db";
import {
  SITE_AI_BURST_LIMIT,
  SiteAiFailedError,
  SiteAiQuotaExhaustedError,
  SiteAiRateLimitedError,
  resolveSiteAiMonthlyLimit,
  siteAiPeriod,
  siteAiResetsAt,
} from "@systemcraft/shared";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { generateWithProvider } from "@/lib/sites/ai/generate";
import { SiteAiMeterError } from "@/lib/sites/ai/metered";
import {
  generateSection,
  rewriteText,
  suggestSeo,
  translateTexts,
  type SiteAiServiceDeps,
} from "@/lib/sites/ai/service";
import { ownerProcedure } from "../procedures";
import { assertFeature } from "../feature-guard";
import { env } from "@/platform/config/env";

function serviceDeps(): SiteAiServiceDeps {
  return {
    generate: generateWithProvider,
    now: () => new Date(),
    limit: resolveSiteAiMonthlyLimit(env.SITE_AI_MONTHLY_LIMIT),
    ledger: {
      reserve: reserveSiteAiRequest,
      commit: commitSiteAiRequest,
      refund: refundSiteAiRequest,
    },
    // Diagnostics only: event names and error class names, never prompts.
    log: (event, details) => {
      console.warn("sites-ai", event, details);
    },
  };
}

/** Feature flag, then the per-workspace burst window. */
async function admit(
  features: Parameters<typeof assertFeature>[0],
  workspaceId: string,
): Promise<void> {
  assertFeature(features, "siteAi");
  const burst = await checkSharedLimit({
    key: `site-ai:${workspaceId}`,
    limit: SITE_AI_BURST_LIMIT.limit,
    windowMs: SITE_AI_BURST_LIMIT.windowMs,
  });
  if (!burst.allowed) {
    throw new SiteAiRateLimitedError({
      data: {
        retryAfterSeconds: Math.max(1, Math.ceil(burst.retryAfterMs / 1000)),
      },
    });
  }
}

/** Maps service failures onto the typed errors the UI renders. */
async function metered<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SiteAiMeterError) {
      if (error.kind === "quota_exhausted" && error.usage) {
        throw new SiteAiQuotaExhaustedError({ data: error.usage });
      }
      throw new SiteAiFailedError({
        data: { reason: error.reason ?? "provider_error" },
      });
    }
    throw error;
  }
}

export const getAiUsage = ownerProcedure.sites.getAiUsage.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "siteAi");
    const now = new Date();
    const limit = resolveSiteAiMonthlyLimit(env.SITE_AI_MONTHLY_LIMIT);
    // Before the migration is applied the ledger is empty. Any other failure
    // (connection, permissions) must surface, not read as "0 used".
    const usage = await getSiteAiUsageForPeriod(
      context.workspaceId,
      siteAiPeriod(now),
    ).catch((error: unknown) => {
      if (
        error instanceof Error &&
        error.name === "SiteAiLedgerUnavailableError"
      ) {
        return { used: 0, inputTokens: 0, outputTokens: 0 };
      }
      throw error;
    });
    return {
      used: Math.min(usage.used, limit),
      limit,
      resetsAt: siteAiResetsAt(now),
    };
  },
);

export const aiGenerateSection = ownerProcedure.sites.aiGenerateSection.handler(
  async ({ context, input }) => {
    await admit(context.workspaceFeatures, context.workspaceId);
    return metered(() =>
      generateSection(
        serviceDeps(),
        { workspaceId: context.workspaceId, requestId: input.requestId },
        input,
      ),
    );
  },
);

export const aiRewrite = ownerProcedure.sites.aiRewrite.handler(
  async ({ context, input }) => {
    await admit(context.workspaceFeatures, context.workspaceId);
    return metered(() =>
      rewriteText(
        serviceDeps(),
        { workspaceId: context.workspaceId, requestId: input.requestId },
        input,
      ),
    );
  },
);

export const aiSeo = ownerProcedure.sites.aiSeo.handler(
  async ({ context, input }) => {
    await admit(context.workspaceFeatures, context.workspaceId);
    return metered(() =>
      suggestSeo(
        serviceDeps(),
        { workspaceId: context.workspaceId, requestId: input.requestId },
        input,
      ),
    );
  },
);

export const aiTranslate = ownerProcedure.sites.aiTranslate.handler(
  async ({ context, input }) => {
    await admit(context.workspaceFeatures, context.workspaceId);
    return metered(() =>
      translateTexts(
        serviceDeps(),
        { workspaceId: context.workspaceId, requestId: input.requestId },
        input,
      ),
    );
  },
);
