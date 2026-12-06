import "server-only";
import { randomBytes } from "node:crypto";
import {
  findMembershipByUserId,
  getSiteObject,
  getWorkspaceFeatures,
  listCustomValues,
  type SiteObjectRecord,
} from "@systemcraft/db";
import { ForbiddenError } from "@systemcraft/shared";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth/server";
import { resolveWorkspaceTenant } from "@/lib/orpc/procedures";
import { isRtl, type Locale } from "@/i18n/locales";
import type { PreviewDeps } from "./preview-route";
import {
  captureUsesCustomValues,
  injectCaptureDocumentCustomValues,
} from "../../../../packages/shared/src/sites-capture-journey.ts";
import { renderSnapshots } from "./snapshot";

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

/** Production wiring of the preview route. */
export const previewDeps: PreviewDeps<SiteObjectRecord> = {
  async getSessionUser() {
    const { data } = await auth.getSession();
    if (!data?.user?.id || !data.user.emailVerified) return null;
    return { id: data.user.id };
  },
  resolveWorkspaceId: workspaceFor,
  getFeatures: (workspaceId) => getWorkspaceFeatures(workspaceId),
  getObject: (workspaceId, id) => getSiteObject(workspaceId, id),
  async render(workspaceId, object, document) {
    // Same as publishing: capture pages bake workspace custom values in, so
    // the preview shows what will go live.
    const bakes =
      (document.kind === "forms" ||
        document.kind === "surveys" ||
        document.kind === "quizzes") &&
      captureUsesCustomValues(document);
    const rendered = bakes
      ? injectCaptureDocumentCustomValues(
          document,
          Object.fromEntries(
            (await listCustomValues(workspaceId)).map((value) => [
              value.key,
              value.value,
            ]),
          ),
        )
      : document;
    return renderSnapshots(workspaceId, object, rendered);
  },
  async chrome(kind) {
    const t = await getTranslations("sites");
    const locale = (await getLocale()) as Locale;
    return {
      ribbon: t("editor.previewRibbon"),
      note:
        kind === "stores"
          ? t("editor.previewRibbonStore")
          : t("editor.previewRibbonNote"),
      stubMessage: t("editor.previewSubmitStub"),
      dir: isRtl(locale) ? "rtl" : "ltr",
    };
  },
  nonce: () => randomBytes(16).toString("base64"),
};
