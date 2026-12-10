import { headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import type { Locale } from "./locales";

export const LOCALE_HEADER = "x-systemcraft-locale";

const namespaces = [
  "common",
  "nav",
  "notifications",
  "landing",
  "auth",
  "dashboard",
  "widget",
  "inbox",
  "crm",
  "sites",
  "workflows",
  "settings",
  "agentConfig",
  "marketing",
  "growth",
  "reports",
  "media",
  "appointments",
  "channels",
  "calendarWidgets",
  "calendarEmbed",
  "a11y",
] as const;

type Namespace = (typeof namespaces)[number];
type Loader = () => Promise<{ default: Record<string, unknown> }>;

const loaders: Record<Locale, Record<Namespace, Loader>> = {
  en: {
    common: () => import("./messages/en/common.json"),
    nav: () => import("./messages/en/nav.json"),
    notifications: () => import("./messages/en/notifications.json"),
    landing: () => import("./messages/en/landing.json"),
    auth: () => import("./messages/en/auth.json"),
    dashboard: () => import("./messages/en/dashboard.json"),
    widget: () => import("./messages/en/widget.json"),
    inbox: () => import("./messages/en/inbox.json"),
    crm: () => import("./messages/en/crm.json"),
    sites: () => import("./messages/en/sites.json"),
    workflows: () => import("./messages/en/workflows.json"),
    settings: () => import("./messages/en/settings.json"),
    agentConfig: () => import("./messages/en/agentConfig.json"),
    marketing: () => import("./messages/en/marketing.json"),
    growth: () => import("./messages/en/growth.json"),
    reports: () => import("./messages/en/reports.json"),
    media: () => import("./messages/en/media.json"),
    appointments: () => import("./messages/en/appointments.json"),
    channels: () => import("./messages/en/channels.json"),
    calendarWidgets: () => import("./messages/en/calendarWidgets.json"),
    calendarEmbed: () => import("./messages/en/calendarEmbed.json"),
    a11y: () => import("./messages/en/a11y.json"),
  },
  ar: {
    common: () => import("./messages/ar/common.json"),
    nav: () => import("./messages/ar/nav.json"),
    notifications: () => import("./messages/ar/notifications.json"),
    landing: () => import("./messages/ar/landing.json"),
    auth: () => import("./messages/ar/auth.json"),
    dashboard: () => import("./messages/ar/dashboard.json"),
    widget: () => import("./messages/ar/widget.json"),
    inbox: () => import("./messages/ar/inbox.json"),
    crm: () => import("./messages/ar/crm.json"),
    sites: () => import("./messages/ar/sites.json"),
    workflows: () => import("./messages/ar/workflows.json"),
    settings: () => import("./messages/ar/settings.json"),
    agentConfig: () => import("./messages/ar/agentConfig.json"),
    marketing: () => import("./messages/ar/marketing.json"),
    growth: () => import("./messages/ar/growth.json"),
    reports: () => import("./messages/ar/reports.json"),
    media: () => import("./messages/ar/media.json"),
    appointments: () => import("./messages/ar/appointments.json"),
    channels: () => import("./messages/ar/channels.json"),
    calendarWidgets: () => import("./messages/ar/calendarWidgets.json"),
    calendarEmbed: () => import("./messages/ar/calendarEmbed.json"),
    a11y: () => import("./messages/ar/a11y.json"),
  },
};

export default getRequestConfig(async () => {
  const store = await headers();
  const requested = store.get(LOCALE_HEADER) ?? routing.defaultLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const loaded = await Promise.all(
    namespaces.map(
      async (namespace) => (await loaders[locale][namespace]()).default,
    ),
  );

  return {
    locale,
    messages: Object.assign({}, ...loaded),
  };
});
