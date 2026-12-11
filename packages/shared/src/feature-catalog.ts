import type { LocationFeatureId } from "./schemas/features.ts";

export const featureCategories = [
  "conversations",
  "ai",
  "crm",
  "scheduling",
  "email",
  "phone",
  "marketing",
  "social",
  "ads",
  "sites",
  "automation",
  "reports",
  "workspace",
] as const;
export type FeatureCategory = (typeof featureCategories)[number];

/** Headings that gather a parent's integrations in the UI. */
export const featureGroups = [
  "channels",
  "aiProviders",
  "calendarProviders",
  "mailboxProviders",
  "emailProviders",
  "voiceProviders",
  "socialPlatforms",
  "adPlatforms",
  "reports",
] as const;
export type FeatureGroup = (typeof featureGroups)[number];

export type FeatureCatalogChild = {
  id: LocationFeatureId;
  group?: FeatureGroup;
};
export type FeatureCatalogEntry = {
  id: LocationFeatureId;
  category: FeatureCategory;
  children: readonly FeatureCatalogChild[];
};

const kids = (
  group: FeatureGroup | undefined,
  ids: readonly LocationFeatureId[],
): FeatureCatalogChild[] => ids.map((id) => (group ? { id, group } : { id }));
const entry = (
  category: FeatureCategory,
  id: LocationFeatureId,
  ...children: FeatureCatalogChild[][]
): FeatureCatalogEntry => ({
  id,
  category,
  children: children.flat(),
});

/**
 * Every feature the Features page shows, in display order. A child sits under
 * the parent whose switch is its group switch: turning the parent off blocks
 * the child without changing the child's own saved choice.
 */
export const featureCatalog: readonly FeatureCatalogEntry[] = [
  entry(
    "conversations",
    "inbox",
    kids(undefined, ["inboxEmail", "snippets", "aiAssistInbox"]),
    kids("channels", [
      "channelSms",
      "channelWhatsapp",
      "channelTelegram",
      "channelMessenger",
    ]),
  ),
  entry(
    "ai",
    "agent",
    kids(undefined, ["agentHandoff", "knowledge"]),
    kids("aiProviders", ["agentOpenai", "agentGemini", "agentCustom"]),
  ),
  entry("crm", "contacts", kids(undefined, ["aiAssistNotes"])),
  entry("crm", "companies"),
  entry("crm", "pipeline"),
  entry("crm", "crmImports"),
  entry(
    "scheduling",
    "appointments",
    kids(undefined, ["bookingWidgets", "bookingEmails"]),
  ),
  entry(
    "scheduling",
    "calendars",
    kids("calendarProviders", [
      "calendarGoogle",
      "calendarMicrosoft",
      "calendarIcloud",
      "calendarIcs",
    ]),
  ),
  entry(
    "email",
    "mailboxes",
    kids(undefined, ["emailSignatures"]),
    kids("mailboxProviders", [
      "mailboxOutlook",
      "mailboxGoogle",
      "mailboxYahoo",
      "mailboxImap",
      "mailboxSmtp",
      "mailboxResend",
    ]),
  ),
  entry(
    "email",
    "marketingEmails",
    kids(undefined, ["aiAssistMarketing"]),
    kids("emailProviders", [
      "marketingEmailLoops",
      "marketingEmailBrevo",
      "marketingEmailCustomerio",
      "marketingEmailMailchimp",
    ]),
  ),
  entry(
    "phone",
    "phoneSystem",
    kids(undefined, ["voiceCalls", "voiceAi"]),
    kids("voiceProviders", ["voiceElevenlabs", "voiceChatterbox"]),
  ),
  entry(
    "social",
    "socialPlanner",
    kids(undefined, [
      "socialCalendar",
      "socialQueue",
      "socialRecurring",
      "socialRss",
      "socialBulk",
      "socialInvites",
      "socialAnalytics",
    ]),
    kids("socialPlatforms", [
      "social:facebook",
      "social:instagram",
      "social:linkedin",
      "social:tiktok",
      "social:youtube",
      "social:pinterest",
      "social:threads",
      "social:bluesky",
      "social:gbp",
      "social:community",
    ]),
  ),
  entry(
    "ads",
    "adManager",
    kids("adPlatforms", ["adsMeta", "adsGoogle", "adsLinkedin"]),
    kids(undefined, ["adPixels", "adConversions"]),
  ),
  entry("marketing", "countdownTimers"),
  entry("marketing", "triggerLinks"),
  entry("marketing", "brandBoards"),
  entry("marketing", "affiliates"),
  entry("sites", "funnels"),
  entry("sites", "websites"),
  entry("sites", "stores"),
  entry("sites", "webinars"),
  entry("sites", "blogs"),
  entry("sites", "wordpress"),
  entry("sites", "clientPortal"),
  entry("sites", "forms"),
  entry("sites", "surveys"),
  entry("sites", "quizzes"),
  entry("sites", "chatWidget"),
  entry("sites", "qrCodes"),
  entry("sites", "analytics"),
  entry("sites", "siteAi"),
  entry(
    "automation",
    "workflows",
    kids(undefined, ["workflowEmail", "aiAssistWorkflows"]),
  ),
  entry(
    "reports",
    "reports",
    kids("reports", [
      "reportAgent",
      "reportAppointment",
      "reportAttribution",
      "reportCall",
      "reportCustom",
      "reportGoogleAds",
      "reportMetaAds",
    ]),
  ),
  entry("workspace", "mediaStorage"),
  entry("workspace", "auditLogs"),
];

/** The message key for a feature's name and description (`social:x` → `social_x`). */
export function featureMessageKey(id: LocationFeatureId): string {
  return id.replace(":", "_");
}

export function featureCatalogParent(
  id: LocationFeatureId,
): LocationFeatureId | undefined {
  return featureCatalog.find((item) =>
    item.children.some((child) => child.id === id),
  )?.id;
}
