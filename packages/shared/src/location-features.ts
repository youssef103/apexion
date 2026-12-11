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

export const agentProviderFeatures = { openai: "agentOpenai", gemini: "agentGemini", custom: "agentCustom" } as const;

export const voiceProviderFeatures = { elevenlabs: "voiceElevenlabs", chatterbox: "voiceChatterbox" } as const;

const inboxMailboxes = ["mailboxOutlook", "mailboxGoogle", "mailboxYahoo", "mailboxImap", "mailboxResend"] as const;
const siteBuilders = ["funnels", "websites", "blogs", "stores", "webinars"] as const;
const crmAreas = ["contacts", "companies", "pipeline"] as const;
const allMailboxes = Object.values(mailboxProviderFeatures);

type Dependency = { all?: readonly LocationFeatureId[]; any?: readonly LocationFeatureId[] };

const dependencies: Partial<Record<LocationFeatureId, Dependency>> = {
  agent: { all: ["inbox"] },
  knowledge: { all: ["agent"] },
  agentHandoff: { all: ["agent"] },
  snippets: { all: ["inbox"] },
  agentOpenai: { all: ["agent"] }, agentGemini: { all: ["agent"] }, agentCustom: { all: ["agent"] },
  voiceCalls: { all: ["phoneSystem"] }, voiceAi: { all: ["phoneSystem", "agent"] },
  voiceElevenlabs: { all: ["voiceAi"] }, voiceChatterbox: { all: ["voiceAi"] },
  analytics: { any: siteBuilders }, siteAi: { any: siteBuilders },
  crmImports: { any: crmAreas },
  aiAssistInbox: { all: ["inbox"] },
  aiAssistMarketing: { all: ["marketingEmails"] },
  aiAssistWorkflows: { all: ["workflows"] },
  aiAssistNotes: { all: ["contacts"] },
  reportAgent: { all: ["reports", "agent"] },
  reportAppointment: { all: ["reports", "appointments"] },
  reportAttribution: { all: ["reports"] },
  reportCall: { all: ["reports", "phoneSystem"] },
  reportCustom: { all: ["reports"] },
  reportGoogleAds: { all: ["reports", "adsGoogle"] },
  reportMetaAds: { all: ["reports", "adsMeta"] },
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
  channelSms: { all: ["inbox", "phoneSystem"] }, channelWhatsapp: { all: ["inbox"] },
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

export type LocationFeatureChange = { feature: LocationFeatureId; enabled: boolean };

/** The saved preferences after `changes`, in order; nothing else moves. */
export function applyLocationFeatureChanges(
  features: WorkspaceFeatures,
  changes: readonly LocationFeatureChange[],
): WorkspaceFeatures {
  let next: WorkspaceFeatures = { ...features };
  for (const { feature, enabled } of changes) {
    const core = featureFlagSchema.safeParse(feature);
    if (core.success) {
      next = { ...next, [core.data]: enabled };
      continue;
    }
    const social = feature.startsWith("social:");
    const field = social ? "disabledSocialPlatforms" : "disabledLocationFeatures";
    const id = social ? feature.slice(7) : feature;
    const ids = next[field].filter((item) => item !== id);
    next = { ...next, [field]: enabled ? ids : [...ids, id] };
  }
  return next;
}

/**
 * Features that are working now and would stop working after `changes`,
 * leaving out the ones `changes` itself turns off.
 */
export function previewLocationFeatureChanges(
  features: WorkspaceFeatures,
  changes: readonly LocationFeatureChange[],
): LocationFeatureId[] {
  const next = applyLocationFeatureChanges(features, changes);
  const turnedOff = new Set(changes.filter((change) => !change.enabled).map((change) => change.feature));
  return locationFeatureSchema.options.filter(
    (id) => !turnedOff.has(id) && isLocationFeatureEnabled(features, id) && !isLocationFeatureEnabled(next, id),
  );
}

export function previewLocationFeatureDisable(features: WorkspaceFeatures, feature: LocationFeatureId): LocationFeatureId[] {
  return previewLocationFeatureChanges(features, [{ feature, enabled: false }]);
}

/** The rule a feature needs to work, as declared (social platforms need the Social Planner). */
export function locationFeatureDependency(feature: LocationFeatureId): { all: readonly LocationFeatureId[]; any: readonly LocationFeatureId[] } {
  const rules: Dependency | undefined = feature.startsWith("social:") ? { all: ["socialPlanner"] } : dependencies[feature];
  return { all: rules?.all ?? [], any: rules?.any ?? [] };
}
