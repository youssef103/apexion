import "server-only";
import type { PortalLanguage } from "./portal-ui";

/**
 * Messages for a portal visitor's language. The owner picks the portal's
 * language in settings; it applies to every visitor regardless of their own
 * locale cookie, so the portal layout wraps its tree in a provider built here.
 */
const loaders: Record<
  PortalLanguage,
  () => Promise<Record<string, unknown>[]>
> = {
  en: async () =>
    Promise.all([
      import("@/i18n/messages/en/sites.json"),
      import("@/i18n/messages/en/a11y.json"),
      import("@/i18n/messages/en/common.json"),
    ]).then((modules) => modules.map((module) => module.default)),
  ar: async () =>
    Promise.all([
      import("@/i18n/messages/ar/sites.json"),
      import("@/i18n/messages/ar/a11y.json"),
      import("@/i18n/messages/ar/common.json"),
    ]).then((modules) => modules.map((module) => module.default)),
};

export async function loadPortalMessages(
  language: PortalLanguage,
): Promise<Record<string, unknown>> {
  return Object.assign({}, ...(await loaders[language]()));
}
