import * as z from "zod";
import { emailSchema } from "./auth.ts";
import { scheduleDateSchema, timeZoneSchema } from "./appointments.ts";
import { crmTagSchema } from "./crm-tags.ts";
import { crmCustomValueSchema } from "./crm-custom-fields.ts";

/**
 * An optional, clearable text value: the record carries `null` when unset,
 * and an empty string in a save clears the value instead of storing `""`.
 */
const clearableTextSchema = (max: number, error: string) =>
  z
    .union([z.string().trim().max(max, { error }), z.literal("")])
    .nullish()
    .transform((value) => (value === "" ? null : value));

const clearableEmailSchema = z
  .union([emailSchema, z.literal("")])
  .nullish()
  .transform((value) => (value === "" ? null : value));

const crmMaxLengthError = (max: number, what: string) =>
  `Keep the ${what} under ${max} characters.`;

// ---------------------------------------------------------------------------
// CRM settings and pipeline stages

export const CRM_STAGE_NAME_MAX_LENGTH = 60;

/** Uppercase three-letter currency code, e.g. `USD`. */
export const crmCurrencySchema = z.string().regex(/^[A-Z]{3}$/, {
  error: "Use a three-letter currency code like USD.",
});

export const crmStageSchema = z.object({
  id: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the stage a name." })
    .max(CRM_STAGE_NAME_MAX_LENGTH, {
      error: `Keep the stage name under ${CRM_STAGE_NAME_MAX_LENGTH} characters.`,
    }),
  position: z.number().int().min(0, {
    error: "Stages are ordered from the top.",
  }),
});
export type CrmStage = z.infer<typeof crmStageSchema>;

/** A stage in a settings update; `id` is absent for stages being created. */
export const saveCrmStageSchema = crmStageSchema.extend({
  id: z.string().uuid().optional(),
});
export type SaveCrmStageInput = z.infer<typeof saveCrmStageSchema>;

/** A stage as configured inside a pipeline, with reporting metadata. */
export const crmStageConfigSchema = crmStageSchema.extend({
  probability: z.number().int().min(0).max(100).default(0),
  showInFunnelChart: z.boolean().default(true),
  showInStageDistribution: z.boolean().default(true),
});
export type CrmStageConfig = z.infer<typeof crmStageConfigSchema>;

export const saveCrmStageConfigSchema = crmStageSchema.extend({
  id: z.string().uuid().optional(),
  probability: z.number().int().min(0).max(100).optional(),
  showInFunnelChart: z.boolean().optional(),
  showInStageDistribution: z.boolean().optional(),
});
export type SaveCrmStageConfigInput = z.infer<typeof saveCrmStageConfigSchema>;

export const crmSettingsSchema = z.object({
  currency: crmCurrencySchema.default("USD"),
  stages: z.array(crmStageConfigSchema),
  riskHighSlips: z.number().int().min(1).default(2),
  riskHighDays: z.number().int().min(1).default(14),
  riskMediumSlips: z.number().int().min(1).default(1),
  riskMediumDays: z.number().int().min(1).default(7),
});
export type CrmSettings = z.infer<typeof crmSettingsSchema>;

/**
 * The owner's settings edit. Each key is optional; a given stages list is the
 * complete ordered set, so the handler applies it as one atomic update.
 */
export const saveCrmSettingsSchema = z.object({
  currency: crmCurrencySchema.optional(),
  stages: z.array(saveCrmStageConfigSchema).optional(),
  riskHighSlips: z.number().int().min(1).optional(),
  riskHighDays: z.number().int().min(1).optional(),
  riskMediumSlips: z.number().int().min(1).optional(),
  riskMediumDays: z.number().int().min(1).optional(),
});
export type SaveCrmSettingsInput = z.infer<typeof saveCrmSettingsSchema>;

// ---------------------------------------------------------------------------
// Companies

export const CRM_COMPANY_NAME_MAX_LENGTH = 120;
export const CRM_WEBSITE_MAX_LENGTH = 2048;
export const CRM_NOTES_MAX_LENGTH = 5000;
export const CRM_PHONE_MAX_LENGTH = 40;
export const CRM_DOMAIN_MAX_LENGTH = 255;
export const CRM_STREET_MAX_LENGTH = 200;
export const CRM_CITY_MAX_LENGTH = 100;
export const CRM_POSTAL_CODE_MAX_LENGTH = 20;

export const crmCompanySchema = z.object({
  id: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the company a name." })
    .max(CRM_COMPANY_NAME_MAX_LENGTH, {
      error: `Keep the name under ${CRM_COMPANY_NAME_MAX_LENGTH} characters.`,
    }),
  website: z
    .string()
    .trim()
    .max(CRM_WEBSITE_MAX_LENGTH, {
      error: `Keep the website under ${CRM_WEBSITE_MAX_LENGTH} characters.`,
    })
    .nullish(),
  notes: z
    .string()
    .trim()
    .max(CRM_NOTES_MAX_LENGTH, {
      error: `Keep the notes under ${CRM_NOTES_MAX_LENGTH} characters.`,
    })
    .nullish(),
  /** A free-form host or URL text; it's not validated as a URL. */
  domain: clearableTextSchema(
    CRM_DOMAIN_MAX_LENGTH,
    crmMaxLengthError(CRM_DOMAIN_MAX_LENGTH, "domain"),
  ),
  phone: clearableTextSchema(
    CRM_PHONE_MAX_LENGTH,
    crmMaxLengthError(CRM_PHONE_MAX_LENGTH, "phone number"),
  ),
  email: clearableEmailSchema,
  street: clearableTextSchema(
    CRM_STREET_MAX_LENGTH,
    crmMaxLengthError(CRM_STREET_MAX_LENGTH, "street"),
  ),
  city: clearableTextSchema(
    CRM_CITY_MAX_LENGTH,
    crmMaxLengthError(CRM_CITY_MAX_LENGTH, "city"),
  ),
  state: clearableTextSchema(
    CRM_CITY_MAX_LENGTH,
    crmMaxLengthError(CRM_CITY_MAX_LENGTH, "state"),
  ),
  country: clearableTextSchema(
    CRM_CITY_MAX_LENGTH,
    crmMaxLengthError(CRM_CITY_MAX_LENGTH, "country"),
  ),
  postalCode: clearableTextSchema(
    CRM_POSTAL_CODE_MAX_LENGTH,
    crmMaxLengthError(CRM_POSTAL_CODE_MAX_LENGTH, "postal code"),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmCompany = z.infer<typeof crmCompanySchema>;

export const saveCrmCompanySchema = crmCompanySchema.pick({
  name: true,
  website: true,
  notes: true,
  domain: true,
  phone: true,
  email: true,
  street: true,
  city: true,
  state: true,
  country: true,
  postalCode: true,
});
export type SaveCrmCompanyInput = z.infer<typeof saveCrmCompanySchema>;

// ---------------------------------------------------------------------------
// Contacts

export const CRM_CONTACT_NAME_MAX_LENGTH = 120;
export const CRM_JOB_TITLE_MAX_LENGTH = 120;
export const CRM_CONTACT_SOURCE_MAX_LENGTH = 60;

export const CRM_CONTACT_TYPES = [
  "lead",
  "customer",
  "prospect",
  "partner",
  "vendor",
] as const;
export const crmContactTypeSchema = z.enum(CRM_CONTACT_TYPES);
export type CrmContactType = z.infer<typeof crmContactTypeSchema>;

/** One ordered email of a contact; the first entry is the primary one. */
export const crmContactEmailEntrySchema = z.object({
  id: z.string().uuid(),
  value: emailSchema,
  position: z.number().int().min(0),
});
export type CrmContactEmailEntry = z.infer<typeof crmContactEmailEntrySchema>;

/** One ordered phone of a contact; the first entry is the primary one. */
export const crmContactPhoneEntrySchema = z.object({
  id: z.string().uuid(),
  value: z
    .string()
    .trim()
    .max(CRM_PHONE_MAX_LENGTH, {
      error: `Keep the phone number under ${CRM_PHONE_MAX_LENGTH} characters.`,
    }),
  position: z.number().int().min(0),
});
export type CrmContactPhoneEntry = z.infer<typeof crmContactPhoneEntrySchema>;

export const crmContactSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid().nullable(),
  companyName: z.string().nullable(),
  /** The owner who manages the contact; set by the server, never by input. */
  ownerId: z.string().uuid().nullable(),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give the contact a name." })
    .max(CRM_CONTACT_NAME_MAX_LENGTH, {
      error: `Keep the name under ${CRM_CONTACT_NAME_MAX_LENGTH} characters.`,
    }),
  jobTitle: z
    .string()
    .trim()
    .max(CRM_JOB_TITLE_MAX_LENGTH, {
      error: `Keep the job title under ${CRM_JOB_TITLE_MAX_LENGTH} characters.`,
    })
    .nullish(),
  /** The contact's birthday, `YYYY-MM-DD`, without a year of birth semantics. */
  dateOfBirth: scheduleDateSchema.nullish(),
  /** Where the contact came from, free text. */
  source: clearableTextSchema(
    CRM_CONTACT_SOURCE_MAX_LENGTH,
    crmMaxLengthError(CRM_CONTACT_SOURCE_MAX_LENGTH, "source"),
  ),
  /** The storage key of the contact's image; set by an upload flow, never input. */
  avatarKey: z.string().nullable(),
  type: crmContactTypeSchema.nullable(),
  timeZone: timeZoneSchema.nullable(),
  /** Ordered by position; the first entry is the primary one. */
  emails: z.array(crmContactEmailEntrySchema),
  phones: z.array(crmContactPhoneEntrySchema),
  tags: z.array(crmTagSchema),
  customValues: z.array(crmCustomValueSchema),
  /** Do-not-disturb switches; data-only in v1. */
  dnd: z.boolean(),
  dndEmail: z.boolean(),
  dndSms: z.boolean(),
  dndCalls: z.boolean(),
  dndInbound: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmContact = z.infer<typeof crmContactSchema>;

/**
 * One incoming email or phone value. Ids and positions are server-owned:
 * a save carries values only, in display order, and any id or position sent
 * along is stripped.
 */
export const saveCrmContactEmailSchema = z.object({ value: emailSchema });
export const saveCrmContactPhoneSchema = z.object({
  value: z
    .string()
    .trim()
    .max(CRM_PHONE_MAX_LENGTH, {
      error: `Keep the phone number under ${CRM_PHONE_MAX_LENGTH} characters.`,
    }),
});

/**
 * The owner's contact edit. Each key is optional; a given emails or phones
 * list is the complete ordered set, so a given empty list clears the entries
 * while a missing key leaves them untouched.
 */
export const saveCrmContactSchema = crmContactSchema
  .pick({
    companyId: true,
    name: true,
    jobTitle: true,
    dateOfBirth: true,
    source: true,
  })
  .extend({
    // A nullish company id lets a save clear a contact's company.
    companyId: z.string().uuid().nullish(),
    type: crmContactTypeSchema.nullish(),
    timeZone: timeZoneSchema.nullish(),
    emails: z.array(saveCrmContactEmailSchema).optional(),
    phones: z.array(saveCrmContactPhoneSchema).optional(),
    /** The key from the contact image upload flow; `null` removes the image. */
    avatarKey: z.string().nullable().optional(),
    dnd: z.boolean().optional(),
    dndEmail: z.boolean().optional(),
    dndSms: z.boolean().optional(),
    dndCalls: z.boolean().optional(),
    dndInbound: z.boolean().optional(),
  });
export type SaveCrmContactInput = z.infer<typeof saveCrmContactSchema>;

// ---------------------------------------------------------------------------
// Contact merge

export const CRM_MERGE_PICKS = ["survivor", "loser"] as const;
export const crmMergePickSchema = z.enum(CRM_MERGE_PICKS);
export type CrmMergePick = z.infer<typeof crmMergePickSchema>;

/**
 * Which side of the merge keeps each contested field's value, keyed by field
 * name; fields left unpicked keep the survivor's value.
 */
export const mergeCrmContactsInputSchema = z
  .object({
    survivorId: z.string().uuid(),
    loserId: z.string().uuid(),
    picks: z.record(z.string(), crmMergePickSchema),
  })
  .refine((input) => input.survivorId !== input.loserId, {
    error: "Pick two different contacts to merge.",
  });
export type MergeCrmContactsInput = z.infer<typeof mergeCrmContactsInputSchema>;

// ---------------------------------------------------------------------------
// Opportunities

export const CRM_OPPORTUNITY_TITLE_MAX_LENGTH = 140;
export const CRM_OPPORTUNITY_STATUSES = [
  "open",
  "won",
  "lost",
  "abandon",
] as const;
export const crmOpportunityStatusSchema = z.enum(CRM_OPPORTUNITY_STATUSES);
export type CrmOpportunityStatus = z.infer<typeof crmOpportunityStatusSchema>;

export const crmOpportunitySchema = z.object({
  id: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(1, { error: "Give the opportunity a title." })
    .max(CRM_OPPORTUNITY_TITLE_MAX_LENGTH, {
      error: `Keep the title under ${CRM_OPPORTUNITY_TITLE_MAX_LENGTH} characters.`,
    }),
  companyId: z.string().uuid().nullable(),
  companyName: z.string().nullable(),
  primaryContactId: z.string().uuid().nullish(),
  /** Snapshot of the primary contact's name at read time. */
  primaryContactName: z.string().nullable(),
  /** The owner who manages the opportunity; set by the server, never by input. */
  ownerId: z.string().uuid().nullable(),
  stageId: z.string().uuid(),
  /** Snapshots of the stage at read time; they come from the settings' stages. */
  stageName: z.string(),
  stagePosition: z.number().int(),
  status: crmOpportunityStatusSchema.default("open"),
  amount: z
    .number()
    .min(0, {
      error: "The amount can't be negative.",
    })
    .nullish(),
  expectedCloseDate: scheduleDateSchema.nullish(),
  notes: z
    .string()
    .trim()
    .max(CRM_NOTES_MAX_LENGTH, {
      error: `Keep the notes under ${CRM_NOTES_MAX_LENGTH} characters.`,
    })
    .nullish(),
  /** The conversation the opportunity was created from, when there was one. */
  conversationId: z.string().uuid().nullish(),
  pipelineId: z.string().uuid().nullish(),
  primaryEmail: z.string().max(320).nullish(),
  primaryPhone: z.string().max(50).nullish(),
  businessName: z.string().max(160).nullish(),
  source: z.string().max(120).nullish(),
  lostReason: z.string().max(200).nullish(),
  probability: z.number().int().min(0).max(100).nullish(),
  tagIds: z.array(z.string().uuid()).default([]),
  contactIds: z.array(z.string().uuid()).max(10).default([]),
  followerIds: z.array(z.string().uuid()).default([]),
  customValues: z
    .array(
      z.object({
        fieldId: z.string().uuid(),
        value: z.string().max(1000).nullable(),
      }),
    )
    .default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CrmOpportunity = z.infer<typeof crmOpportunitySchema>;

export const saveCrmOpportunitySchema = crmOpportunitySchema
  .pick({
    title: true,
    companyId: true,
    primaryContactId: true,
    stageId: true,
    status: true,
    amount: true,
    expectedCloseDate: true,
    notes: true,
    conversationId: true,
    pipelineId: true,
    primaryEmail: true,
    primaryPhone: true,
    businessName: true,
    source: true,
    lostReason: true,
    probability: true,
    tagIds: true,
    contactIds: true,
    followerIds: true,
    customValues: true,
  })
  .extend({
    tagIds: z
      .array(z.string().uuid())
      .refine((ids) => new Set(ids).size === ids.length, {
        error: "A tag can only be attached once.",
      })
      .optional(),
    contactIds: z
      .array(z.string().uuid())
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, {
        error: "A contact can only be attached once.",
      })
      .optional(),
    followerIds: z
      .array(z.string().uuid())
      .refine((ids) => new Set(ids).size === ids.length, {
        error: "A member can only follow once.",
      })
      .optional(),
    customValues: z
      .array(
        z.object({
          fieldId: z.string().uuid(),
          value: z.string().max(1000).nullable(),
        }),
      )
      .refine(
        (values) =>
          new Set(values.map((value) => value.fieldId)).size === values.length,
        {
          error: "A custom field can only have one value.",
        },
      )
      .optional(),
  });
export type SaveCrmOpportunityInput = z.infer<typeof saveCrmOpportunitySchema>;
