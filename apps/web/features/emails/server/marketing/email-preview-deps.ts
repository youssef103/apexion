import "server-only";
import {
  findMembershipByUserId,
  getWorkspaceFeatures,
  getEmailTemplate,
} from "@systemcraft/db";
import { ForbiddenError } from "@systemcraft/shared";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/platform/auth/server";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import { resolveWorkspaceTenant } from "@/lib/orpc/procedures";
import { isRtl, type Locale } from "@/i18n/locales";
import type { EmailPreviewDeps } from "./email-preview-route";
import { loadWorkspaceMergeContext } from "./merge-context";

/**
 * The signed-in workspace, matching the dashboard: a tenant session wins, and
 * otherwise the caller's own membership. Never a workspace id from the URL.
 */
async function workspaceFor(
  headers: Headers,
  userId: string,
): Promise<string | null> {
  try {
    const tenant = await resolveWorkspaceTenant(headers, userId);
    if (tenant) return tenant.workspaceId;
  } catch (error) {
    if (error instanceof ForbiddenError) return null;
    throw error;
  }
  const membership = await findMembershipByUserId(userId);
  return membership?.workspace.id ?? null;
}

/** Production wiring of the email preview route. */
export const emailPreviewDeps: EmailPreviewDeps = {
  async getSessionUser() {
    const { data } = await auth.getSession();
    if (!data?.user?.id || !data.user.emailVerified) return null;
    return { id: data.user.id };
  },
  resolveWorkspaceId: workspaceFor,
  getFeatures: (workspaceId) => getWorkspaceFeatures(workspaceId),
  async rateLimitedMessage() {
    const t = await getTranslations("marketing");
    return t("emails.builder.previewRateLimited");
  },
  getTemplate: (workspaceId, id) => getEmailTemplate(workspaceId, id),
  async checkRateLimit({ workspaceId }) {
    return checkSharedLimit({
      key: `email-preview:${workspaceId}`,
      limit: 30,
      windowMs: 60_000,
    });
  },
  async loadMergeContext({ workspaceId, sampleContactId }) {
    return loadWorkspaceMergeContext({
      workspaceId,
      features: await getWorkspaceFeatures(workspaceId),
      sampleContactId,
    });
  },
  async chrome({ sampleName }) {
    const t = await getTranslations("marketing");
    const locale = (await getLocale()) as Locale;
    return {
      title: t("emails.builder.previewPageTitle"),
      label: t("emails.builder.previewBannerLabel"),
      note: sampleName
        ? t("emails.builder.previewBannerNote", { name: sampleName })
        : t("emails.builder.previewBannerNoteGeneric"),
      dir: isRtl(locale) ? "rtl" : "ltr",
    };
  },
};
