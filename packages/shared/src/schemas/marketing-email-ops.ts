import { z } from "zod";

/**
 * Email marketing operations beyond plain CRUD: folders, content versions and
 * autosave, send-mode settings (at / batch / RSS / Smart Send), A/B variants,
 * resend-to-unopened and the deliverability checklist. Pure helpers live here
 * too so the server and the UI apply the same rules.
 */

const idSchema = z.uuid();

// ---------------------------------------------------------------------------
// Folders

export const EMAIL_FOLDER_SCOPES = ["campaign", "template"] as const;
export const emailFolderScopeSchema = z.enum(EMAIL_FOLDER_SCOPES);
export type EmailFolderScope = z.infer<typeof emailFolderScopeSchema>;

export const emailFolderNameSchema = z.string().trim().min(1).max(80);

export const marketingEmailFolderSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  scope: emailFolderScopeSchema,
  name: z.string(),
  itemCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MarketingEmailFolder = z.infer<typeof marketingEmailFolderSchema>;

export const listEmailFoldersInputSchema = z.object({
  scope: emailFolderScopeSchema,
});
export const createEmailFolderSchema = z.object({
  scope: emailFolderScopeSchema,
  name: emailFolderNameSchema,
});
export const renameEmailFolderSchema = z.object({
  id: idSchema,
  name: emailFolderNameSchema,
});
export const moveToEmailFolderSchema = z.object({
  scope: emailFolderScopeSchema,
  ids: z.array(idSchema).min(1).max(100),
  /** null moves the items out of any folder. */
  folderId: idSchema.nullable(),
});

/** Case- and space-insensitive key used to refuse near-duplicate folder names. */
export function emailFolderNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

// ---------------------------------------------------------------------------
// Content versions and autosave

export const EMAIL_VERSION_SOURCES = ["manual", "autosave", "restore"] as const;
export const emailVersionSourceSchema = z.enum(EMAIL_VERSION_SOURCES);
export type EmailVersionSource = z.infer<typeof emailVersionSourceSchema>;

/** How many versions are kept per campaign or template. */
export const EMAIL_VERSION_LIMIT = 50;
/** Autosaves record a version at most this often (explicit saves always do). */
export const EMAIL_AUTOSAVE_VERSION_INTERVAL_MS = 10 * 60_000;

export const marketingEmailVersionSchema = z.object({
  id: idSchema,
  number: z.number().int().positive(),
  source: emailVersionSourceSchema,
  name: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string().nullable(),
  previewText: z.string().nullable(),
  createdAt: z.string(),
});
export type MarketingEmailVersion = z.infer<typeof marketingEmailVersionSchema>;

export const listEmailVersionsInputSchema = z.object({ id: idSchema });
export const restoreEmailVersionSchema = z.object({
  id: idSchema,
  versionId: idSchema,
});

const autosaveFields = {
  id: idSchema,
  /** The `updatedAt` the editor loaded; a different stored value is a conflict. */
  expectedUpdatedAt: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(300),
  html: z.string().max(200_000),
  text: z.string().max(100_000).nullable(),
  /** true for an explicit Save: always records a version when content changed. */
  checkpoint: z.boolean().default(false),
  /** Skip the conflict check ("keep mine" after a conflict). */
  force: z.boolean().default(false),
};
export const autosaveEmailTemplateSchema = z.object(autosaveFields);
export const autosaveEmailCampaignSchema = z.object({
  ...autosaveFields,
  name: z.string().trim().min(1).max(160),
  previewText: z.string().max(300).nullable().optional(),
});

export type EmailContentSnapshot = {
  name: string;
  subject: string;
  html: string;
  text: string | null;
  previewText?: string | null;
};

export function sameEmailContent(
  a: EmailContentSnapshot,
  b: EmailContentSnapshot,
): boolean {
  return (
    a.name === b.name &&
    a.subject === b.subject &&
    a.html === b.html &&
    (a.text ?? null) === (b.text ?? null) &&
    (a.previewText ?? null) === (b.previewText ?? null)
  );
}

/**
 * Whether a save should also record a version. Identical content never adds
 * one; explicit saves (checkpoints) always do; autosaves at most every
 * `EMAIL_AUTOSAVE_VERSION_INTERVAL_MS`.
 */
export function shouldRecordEmailVersion(input: {
  latest: (EmailContentSnapshot & { createdAt: string }) | null;
  next: EmailContentSnapshot;
  now: number;
  checkpoint: boolean;
}): boolean {
  if (!input.latest) return true;
  if (sameEmailContent(input.latest, input.next)) return false;
  if (input.checkpoint) return true;
  const last = Date.parse(input.latest.createdAt);
  if (!Number.isFinite(last)) return true;
  return input.now - last >= EMAIL_AUTOSAVE_VERSION_INTERVAL_MS;
}

/**
 * Versions to delete so at most `limit` remain: the oldest autosaves go first,
 * then the oldest of the rest. `versions` may be in any order.
 */
export function emailVersionsToPrune<
  T extends { id: string; number: number; source: EmailVersionSource },
>(versions: readonly T[], limit = EMAIL_VERSION_LIMIT): string[] {
  const excess = versions.length - limit;
  if (excess <= 0) return [];
  const byAge = [...versions].sort((a, b) => a.number - b.number);
  const newest = byAge.at(-1)?.id;
  const autosaves = byAge.filter((v) => v.source === "autosave" && v.id !== newest);
  const others = byAge.filter((v) => v.source !== "autosave" && v.id !== newest);
  return [...autosaves, ...others].slice(0, excess).map((v) => v.id);
}

// ---------------------------------------------------------------------------
// Send-mode settings

export const EMAIL_WEEKDAYS = [
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
] as const;
export type EmailWeekday = (typeof EMAIL_WEEKDAYS)[number];

const TIME_OF_DAY = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const timeOfDaySchema = z.string().regex(TIME_OF_DAY, {
  error: "Use a 24-hour time like 08:30.",
});

export function isValidIanaTimeZone(value: string): boolean {
  if (!value || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * ISO instant for a wall-clock time ("2026-03-29T02:30") in an IANA zone.
 * Times skipped by a DST jump resolve forward; repeated times take the first.
 * Returns null for malformed input or an unknown zone.
 */
export function zonedWallTimeToIso(local: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match || !isValidIanaTimeZone(timeZone)) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as number[];
  const guess = Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0);
  if (!Number.isFinite(guess)) return null;
  // Offsets a day either side bracket any DST change near this time.
  const before = guess - zoneOffsetMs(guess - 86_400_000, timeZone);
  const after = guess - zoneOffsetMs(guess + 86_400_000, timeZone);
  const valid = [before, after].filter(
    (candidate) => zoneOffsetMs(candidate, timeZone) === guess - candidate,
  );
  // No valid candidate = a skipped time: keep the pre-change offset (moves forward).
  const result = valid.length > 0 ? Math.min(...valid) : before;
  return new Date(result).toISOString();
}

/** "YYYY-MM-DDTHH:MM" wall-clock time of an instant in an IANA zone. */
export function isoToZonedWallTime(iso: string, timeZone: string): string {
  const instant = Date.parse(iso);
  if (!Number.isFinite(instant) || !isValidIanaTimeZone(timeZone)) return "";
  const wall = new Date(instant + zoneOffsetMs(instant, timeZone));
  return wall.toISOString().slice(0, 16);
}

const timeZoneSchema = z.string().refine(isValidIanaTimeZone, {
  error: "Choose a valid time zone.",
});
const startSchema = z.iso.datetime({ offset: true });

function minutesOf(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Literal IPs, localhost and single-label hosts are refused for feeds. */
export function isPublicFeedUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".")) return false;
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  if (host.startsWith("[")) return false;
  return true;
}

export const emailAtScheduleSchema = z.object({
  mode: z.literal("at"),
  at: startSchema,
  timezone: timeZoneSchema,
});

export const emailBatchScheduleSchema = z
  .object({
    mode: z.literal("batch"),
    start: startSchema,
    size: z.int().min(1).max(100_000),
    everyHours: z.int().min(1).max(168),
    days: z.array(z.enum(EMAIL_WEEKDAYS)).min(1).max(7),
    window: z
      .object({ start: timeOfDaySchema, end: timeOfDaySchema })
      .optional(),
    timezone: timeZoneSchema,
  })
  .refine((v) => new Set(v.days).size === v.days.length, {
    error: "Each weekday can only be chosen once.",
    path: ["days"],
  })
  .refine(
    (v) => !v.window || minutesOf(v.window.start) < minutesOf(v.window.end),
    { error: "The sending window must end after it starts.", path: ["window"] },
  );

export const emailRssScheduleSchema = z
  .object({
    mode: z.literal("rss"),
    feedUrl: z.url().max(2000).refine(isPublicFeedUrl, {
      error: "Use a public https feed address.",
    }),
    frequency: z.enum(["daily", "weekly"]),
    weekday: z.enum(EMAIL_WEEKDAYS).optional(),
    time: timeOfDaySchema,
    maxItems: z.int().min(1).max(20),
    /** Skip the send when the feed has nothing new since the last run. */
    skipIfEmpty: z.boolean().default(true),
    timezone: timeZoneSchema,
  })
  .refine((v) => v.frequency !== "weekly" || !!v.weekday, {
    error: "Choose the weekday for a weekly digest.",
    path: ["weekday"],
  });

export const emailSmartScheduleSchema = z.object({
  mode: z.literal("smart"),
  start: startSchema,
  /** Each recipient gets the email at their predicted best hour inside this window. */
  windowHours: z.int().min(1).max(48),
  timezone: timeZoneSchema,
});

export const emailSendScheduleSchema = z.union([
  emailAtScheduleSchema,
  emailBatchScheduleSchema,
  emailRssScheduleSchema,
  emailSmartScheduleSchema,
]);
export type EmailSendSchedule = z.infer<typeof emailSendScheduleSchema>;

export const saveEmailSendScheduleSchema = z.object({
  id: idSchema,
  /** null clears saved settings. */
  schedule: emailSendScheduleSchema.nullable(),
});

/** Smart Send personalises only above this many deliveries in 60 days. */
export const SMART_SEND_MIN_DELIVERED = 1000;

/** Number of batches a batch schedule needs for `recipients` contacts. */
export function emailBatchCount(size: number, recipients: number): number {
  if (!Number.isFinite(size) || size < 1 || recipients <= 0) return 0;
  return Math.ceil(recipients / Math.floor(size));
}

/** Weekday mask (bit 0 = Monday) as stored by the send scheduler. */
export function emailWeekdayMask(days: readonly EmailWeekday[]): number {
  return days.reduce((mask, day) => mask | (1 << EMAIL_WEEKDAYS.indexOf(day)), 0);
}


// ---------------------------------------------------------------------------
// A/B testing

export const EMAIL_VARIANT_LABELS = ["A", "B", "C"] as const;
export const emailAbMetricSchema = z.enum(["clicks", "opens"]);

export const emailAbSettingsSchema = z.object({
  /** Share of the audience that receives the test variants. */
  testPercent: z.int().min(5).max(50),
  /** How long the test runs before the winner goes to the rest. */
  windowHours: z.int().min(1).max(72),
  /** Unique clicks by default; opens exclude machine (privacy-proxy) opens. */
  metric: emailAbMetricSchema,
});
export type EmailAbSettings = z.infer<typeof emailAbSettingsSchema>;

/** Longest variant body accepted (same bound as campaign autosave). */
export const EMAIL_VARIANT_HTML_MAX = 200_000;

export const emailVariantInputSchema = z.object({
  label: z.enum(EMAIL_VARIANT_LABELS),
  subject: z.string().trim().min(1).max(300),
  previewText: z.string().trim().max(300).nullable().default(null),
  /**
   * Own email body for this variant; null sends the campaign's body. A body
   * that is only whitespace or has no visible content is refused.
   */
  html: z
    .string()
    .max(EMAIL_VARIANT_HTML_MAX)
    .nullable()
    .default(null)
    .refine((value) => value === null || variantHtmlIssue(value) === null, {
      error: "Give the variant's custom content some visible text or images, or use the campaign content.",
    }),
  /** Plain-text body for a custom HTML body; null derives it from the HTML. */
  text: z.string().max(100_000).nullable().default(null),
  /** Share among test variants in basis points (all variants sum to 10 000). */
  weightBp: z.int().min(1).max(10_000),
});

export type VariantHtmlIssue = "empty" | "no_content";

/** Why a variant's custom HTML body can't be sent, or null. */
export function variantHtmlIssue(html: string): VariantHtmlIssue | null {
  if (!html.trim()) return "empty";
  const visible = html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const hasText = visible.replace(/<[^>]*>/g, "").replace(/&nbsp;|\s/g, "").length > 0;
  const hasImage = /<img\b/i.test(visible);
  return hasText || hasImage ? null : "no_content";
}

export const marketingEmailVariantSchema = z.object({
  id: idSchema,
  label: z.enum(EMAIL_VARIANT_LABELS),
  subject: z.string(),
  previewText: z.string().nullable(),
  /** Custom body, or null when the variant sends the campaign's body. */
  html: z.string().nullable(),
  text: z.string().nullable(),
  weightBp: z.number().int(),
  winner: z.boolean(),
  /** Provider statistics of the test send, once the winner was picked. */
  stats: z
    .object({ sent: z.number(), opens: z.number(), clicks: z.number() })
    .nullable(),
});
export type MarketingEmailVariant = z.infer<typeof marketingEmailVariantSchema>;

export const saveEmailAbTestSchema = z
  .object({
    id: idSchema,
    /** null (with no variants) turns A/B testing off. */
    settings: emailAbSettingsSchema.nullable(),
    variants: z.array(emailVariantInputSchema).max(3),
  })
  .superRefine((value, ctx) => {
    const issue = abTestIssue(value.settings, value.variants);
    if (issue) {
      ctx.addIssue({
        code: "custom",
        message: AB_TEST_ISSUE_MESSAGES[issue],
        path: ["variants"],
      });
    }
  });

export type AbTestIssue =
  | "variants_without_test"
  | "too_few_variants"
  | "duplicate_labels"
  | "label_order"
  | "weights_sum";

export const AB_TEST_ISSUE_MESSAGES: Record<AbTestIssue, string> = {
  variants_without_test: "Turn the test on to save variants.",
  too_few_variants: "An A/B test needs at least two variants.",
  duplicate_labels: "Each variant needs its own label.",
  label_order: "Label variants A, B and C in order.",
  weights_sum: "Variant weights must add up to 100%.",
};

/** The first rule an A/B configuration breaks, or null. */
export function abTestIssue(
  settings: EmailAbSettings | null,
  variants: readonly { label: string; weightBp: number }[],
): AbTestIssue | null {
  if (!settings) {
    return variants.length === 0 ? null : "variants_without_test";
  }
  if (variants.length < 2) return "too_few_variants";
  const labels = variants.map((v) => v.label);
  if (new Set(labels).size !== labels.length) return "duplicate_labels";
  const expected = EMAIL_VARIANT_LABELS.slice(0, variants.length);
  if (labels.some((label, index) => label !== expected[index])) {
    return "label_order";
  }
  const total = variants.reduce((sum, v) => sum + v.weightBp, 0);
  if (total !== 10_000) return "weights_sum";
  return null;
}

/** Even split in basis points that sums to exactly 10 000. */
export function evenVariantWeights(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(10_000 / count);
  return Array.from({ length: count }, (_, index) =>
    index === 0 ? 10_000 - base * (count - 1) : base,
  );
}

// ---------------------------------------------------------------------------
// Resend to unopened

export const emailResendSettingsSchema = z.object({
  enabled: z.boolean(),
  /** Hours after the original send before non-openers get the resend. */
  afterHours: z.int().min(24).max(168),
  /** Optional new subject line for the resend. */
  subject: z.string().trim().max(300).nullable().default(null),
});
export type EmailResendSettings = z.infer<typeof emailResendSettingsSchema>;

export const saveEmailResendSettingsSchema = z.object({
  id: idSchema,
  settings: emailResendSettingsSchema.nullable(),
});

export const resendEmailToUnopenedSchema = z.object({
  id: idSchema,
  subject: z.string().trim().max(300).nullable().default(null),
});

/** Providers whose API can create a resend to non-openers. */
export const EMAIL_RESEND_PROVIDERS = ["mailchimp"] as const;

export type EmailResendBlocker =
  | "not_sent"
  | "provider_unsupported"
  | "no_provider_campaign"
  | "already_resend"
  | "too_early";

/** Why a campaign cannot be resent to non-openers yet, or null when it can. */
export function emailResendBlocker(
  campaign: {
    status: string;
    provider: string | null;
    providerCampaignId: string | null;
    sentAt: string | null;
    parentCampaignId: string | null;
  },
  now: number,
  minHours = 24,
): EmailResendBlocker | null {
  if (campaign.parentCampaignId) return "already_resend";
  if (campaign.status !== "sent") return "not_sent";
  if (
    !campaign.provider ||
    !(EMAIL_RESEND_PROVIDERS as readonly string[]).includes(campaign.provider)
  ) {
    return "provider_unsupported";
  }
  if (!campaign.providerCampaignId) return "no_provider_campaign";
  const sent = campaign.sentAt ? Date.parse(campaign.sentAt) : NaN;
  if (Number.isFinite(sent) && now - sent < minHours * 3_600_000) {
    return "too_early";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Campaign settings bundle (read)

export const marketingEmailCampaignSettingsSchema = z.object({
  id: idSchema,
  schedule: emailSendScheduleSchema.nullable(),
  abTest: emailAbSettingsSchema.nullable(),
  variants: z.array(marketingEmailVariantSchema),
  resend: emailResendSettingsSchema.nullable(),
  resendBlocker: z
    .enum([
      "not_sent",
      "provider_unsupported",
      "no_provider_campaign",
      "already_resend",
      "too_early",
    ])
    .nullable(),
});
export type MarketingEmailCampaignSettings = z.infer<
  typeof marketingEmailCampaignSettingsSchema
>;

// ---------------------------------------------------------------------------
// Deliverability

const DOMAIN =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const SELECTOR = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Lower-cased sending domain from a domain or an email address, or null. */
export function normalizeSendingDomain(value: string): string | null {
  const raw = value.trim().toLowerCase();
  const domain = (raw.includes("@") ? raw.slice(raw.lastIndexOf("@") + 1) : raw)
    .replace(/\.$/, "");
  return DOMAIN.test(domain) ? domain : null;
}

export const DEFAULT_DKIM_SELECTORS = [
  "default",
  "selector1",
  "selector2",
  "google",
  "k1",
  "k2",
  "k3",
  "mail",
  "brevo1",
  "brevo2",
] as const;

export const deliverabilityInputSchema = z.object({
  domain: z
    .string()
    .max(320)
    .refine((v) => normalizeSendingDomain(v) !== null, {
      error: "Enter a domain like example.com.",
    }),
  dkimSelectors: z
    .array(z.string().trim().toLowerCase().regex(SELECTOR))
    .max(5)
    .default([]),
});

const dnsStatus = z.enum(["pass", "warn", "fail", "error"]);
export type DeliverabilityStatus = z.infer<typeof dnsStatus>;

export const deliverabilityReportSchema = z.object({
  domain: z.string(),
  checkedAt: z.string(),
  spf: z.object({
    status: dnsStatus,
    record: z.string().nullable(),
    issue: z.string().nullable(),
  }),
  dkim: z.object({
    status: dnsStatus,
    found: z.array(z.object({ selector: z.string(), record: z.string() })),
    checked: z.array(z.string()),
  }),
  dmarc: z.object({
    status: dnsStatus,
    record: z.string().nullable(),
    policy: z.enum(["none", "quarantine", "reject"]).nullable(),
    issue: z.string().nullable(),
  }),
  mx: z.object({ status: dnsStatus, hosts: z.array(z.string()) }),
  providers: z.array(
    z.object({
      provider: z.string(),
      status: z.enum([
        "verified",
        "pending",
        "not_found",
        "unsupported",
        "error",
      ]),
      detail: z.string().nullable(),
      records: z.array(
        z.object({
          purpose: z.string(),
          type: z.string(),
          host: z.string(),
          value: z.string(),
          ok: z.boolean().nullable(),
        }),
      ),
    }),
  ),
});
export type DeliverabilityReport = z.infer<typeof deliverabilityReportSchema>;

export const senderDomainsSchema = z.array(
  z.object({ domain: z.string(), campaigns: z.number().int().nonnegative() }),
);

/** Joins DNS TXT chunks and keeps only those that look like `prefix` records. */
function txtMatching(records: readonly (readonly string[])[], prefix: RegExp) {
  return records.map((chunks) => chunks.join("")).filter((r) => prefix.test(r.trim()));
}

/** SPF verdict for a domain's TXT records (RFC 7208: exactly one v=spf1). */
export function analyzeSpf(records: readonly (readonly string[])[]): {
  status: DeliverabilityStatus;
  record: string | null;
  issue: string | null;
} {
  const spf = txtMatching(records, /^v=spf1(\s|$)/i);
  if (spf.length === 0) {
    return { status: "fail", record: null, issue: "missing" };
  }
  if (spf.length > 1) {
    return { status: "fail", record: spf[0] ?? null, issue: "multiple" };
  }
  const record = spf[0] ?? "";
  const terms = record.trim().split(/\s+/).slice(1);
  const lookups = terms.filter((term) =>
    /^[+?~-]?(include:|a(:|\/|$)|mx(:|\/|$)|ptr|exists:|redirect=)/i.test(term),
  ).length;
  if (lookups > 10) return { status: "fail", record, issue: "too_many_lookups" };
  const all = terms.find((term) => /^[+?~-]?all$/i.test(term));
  if (all && /^\+?all$/i.test(all)) {
    return { status: "fail", record, issue: "allows_all" };
  }
  if (!all && !terms.some((term) => /^redirect=/i.test(term))) {
    return { status: "warn", record, issue: "no_all" };
  }
  if (all && /^\?all$/i.test(all)) {
    return { status: "warn", record, issue: "neutral_all" };
  }
  return { status: "pass", record, issue: null };
}

/** DMARC verdict for the TXT records at `_dmarc.<domain>`. */
export function analyzeDmarc(records: readonly (readonly string[])[]): {
  status: DeliverabilityStatus;
  record: string | null;
  policy: "none" | "quarantine" | "reject" | null;
  issue: string | null;
} {
  const dmarc = txtMatching(records, /^v=DMARC1\s*(;|$)/i);
  if (dmarc.length === 0) {
    return { status: "fail", record: null, policy: null, issue: "missing" };
  }
  if (dmarc.length > 1) {
    return { status: "fail", record: dmarc[0] ?? null, policy: null, issue: "multiple" };
  }
  const record = dmarc[0] ?? "";
  const tags = new Map(
    record
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const at = part.indexOf("=");
        return [
          part.slice(0, at).trim().toLowerCase(),
          part.slice(at + 1).trim().toLowerCase(),
        ] as const;
      }),
  );
  const p = tags.get("p");
  if (p !== "none" && p !== "quarantine" && p !== "reject") {
    return { status: "fail", record, policy: null, issue: "no_policy" };
  }
  if (p === "none") {
    return { status: "warn", record, policy: p, issue: "monitor_only" };
  }
  return { status: "pass", record, policy: p, issue: null };
}

/** DKIM verdict: any selector publishing a `p=` key passes. */
export function analyzeDkim(
  bySelector: readonly { selector: string; records: readonly (readonly string[])[] }[],
): {
  status: DeliverabilityStatus;
  found: { selector: string; record: string }[];
} {
  const found = bySelector.flatMap(({ selector, records }) => {
    const key = records
      .map((chunks) => chunks.join(""))
      .find((r) => /(^|;)\s*p=[A-Za-z0-9+/=]{20,}/.test(r));
    return key ? [{ selector, record: key }] : [];
  });
  return { status: found.length > 0 ? "pass" : "fail", found };
}
