import {
  featureFlagSchema,
  locationFeatureSchema,
  type LocationFeatureId,
  type WorkspaceFeatures,
} from "./schemas/features.ts";

export const calendarProviderFeatures = {
  google: "calendarGoogle", microsoft: "calendarMicrosoft", icloud: "calendarIcloud", ics: "calendarIcs",
} as const;

export const mailboxProviderFeatures = {
  outlook: "mailboxOutlook", google: "mailboxGoogle", yahoo: "mailboxYahoo", imap: "mailboxImap", smtp: "mailboxSmtp", resend: "mailboxResend",
} as const;

export const messagingProviderFeatures = {
  sms: "channelSms", whatsapp: "channelWhatsapp", telegram: "channelTelegram", messenger: "channelMessenger", email: "inboxEmail", widget: "chatWidget",
} as const;

export const marketingEmailProviderFeatures = {
  loops: "marketingEmailLoops", brevo: "marketingEmailBrevo", customerio: "marketingEmailCustomerio", mailchimp: "marketingEmailMailchimp",
} as const;

export const adsProviderFeatures = { meta: "adsMeta", google: "adsGoogle", linkedin: "adsLinkedin" } as const;

const inboxMailboxes = ["mailboxOutlook", "mailboxGoogle", "mailboxYahoo", "mailboxImap", "mailboxResend"] as const;
const allMailboxes = Object.values(mailboxProviderFeatures);

type Dependency = { all?: readonly LocationFeatureId[]; any?: readonly LocationFeatureId[] };

const dependencies: Partial<Record<LocationFeatureId, Dependency>> = {
  agentHandoff: { all: ["agent"] },
  chatWidget: { all: ["inbox"] },
  bookingWidgets: { all: ["appointments", "calendars"] },
  calendarGoogle: { all: ["calendars"] }, calendarMicrosoft: { all: ["calendars"] },
  calendarIcloud: { all: ["calendars"] }, calendarIcs: { all: ["calendars"] },
  mailboxOutlook: { all: ["mailboxes"] }, mailboxGoogle: { all: ["mailboxes"] },
  mailboxYahoo: { all: ["mailboxes"] }, mailboxImap: { all: ["mailboxes"] },
  mailboxSmtp: { all: ["mailboxes"] }, mailboxResend: { all: ["mailboxes"] },
  inboxEmail: { all: ["inbox"], any: inboxMailboxes },
  bookingEmails: { all: ["appointments"], any: allMailboxes },
  workflowEmail: { all: ["workflows"], any: allMailboxes },
  emailSignatures: { any: allMailboxes },
  channelSms: { all: ["inbox"] }, channelWhatsapp: { all: ["inbox"] },
  channelTelegram: { all: ["inbox"] }, channelMessenger: { all: ["inbox"] },
  marketingEmailLoops: { all: ["marketingEmails"] }, marketingEmailBrevo: { all: ["marketingEmails"] },
  marketingEmailCustomerio: { all: ["marketingEmails"] }, marketingEmailMailchimp: { all: ["marketingEmails"] },
  adsMeta: { all: ["adManager"] }, adsGoogle: { all: ["adManager"] }, adsLinkedin: { all: ["adManager"] },
  adPixels: { all: ["adManager"] }, adConversions: { all: ["adManager"] },
  socialCalendar: { all: ["socialPlanner"] }, socialQueue: { all: ["socialPlanner"] },
  socialRecurring: { all: ["socialPlanner"] }, socialRss: { all: ["socialPlanner"] },
  socialBulk: { all: ["socialPlanner"] }, socialInvites: { all: ["socialPlanner"] },
  socialAnalytics: { all: ["socialPlanner"] },
};

type Preferences = Omit<WorkspaceFeatures, "disabledLocationFeatures" | "disabledSocialPlatforms"> & {
  disabledLocationFeatures?: readonly string[];
  disabledSocialPlatforms?: readonly string[];
};

export function isLocationFeaturePreferred(features: Preferences, feature: LocationFeatureId): boolean {
  const core = featureFlagSchema.safeParse(feature);
  if (core.success) return features[core.data];
  if (feature.startsWith("social:")) return !features.disabledSocialPlatforms?.includes(feature.slice(7));
  return !features.disabledLocationFeatures?.includes(feature);
}

export function locationFeatureBlockers(features: Preferences, feature: LocationFeatureId): LocationFeatureId[] {
  const rules: Dependency | undefined = feature.startsWith("social:")
    ? { all: ["socialPlanner"] }
    : dependencies[feature];
  const blocked = rules?.all?.filter((id) => !isLocationFeatureEnabled(features, id)) ?? [];
  if (rules?.any?.every((id) => !isLocationFeatureEnabled(features, id))) blocked.push(...rules.any);
  return blocked;
}

export function isLocationFeatureEnabled(features: Preferences, feature: LocationFeatureId): boolean {
  return isLocationFeaturePreferred(features, feature) && locationFeatureBlockers(features, feature).length === 0;
}

export function previewLocationFeatureDisable(features: WorkspaceFeatures, feature: LocationFeatureId): LocationFeatureId[] {
  const core = featureFlagSchema.safeParse(feature);
  const disabled = core.success
    ? { ...features, [core.data]: false }
    : feature.startsWith("social:")
      ? { ...features, disabledSocialPlatforms: [...features.disabledSocialPlatforms, feature.slice(7)] }
      : { ...features, disabledLocationFeatures: [...features.disabledLocationFeatures, feature] };
  return locationFeatureSchema.options.filter((id) => id !== feature && isLocationFeatureEnabled(features, id) && !isLocationFeatureEnabled(disabled, id));
}
