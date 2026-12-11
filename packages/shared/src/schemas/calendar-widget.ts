import * as z from "zod";
import { allowedDomainSchema, widgetColorSchema } from "./widget";

export const CALENDAR_WIDGET_MODES = ["floating", "inline"] as const;
export const calendarWidgetModeSchema = z.enum(CALENDAR_WIDGET_MODES);
export type CalendarWidgetMode = z.infer<typeof calendarWidgetModeSchema>;
export const DEFAULT_CALENDAR_WIDGET_MODE: CalendarWidgetMode = "floating";

export const CALENDAR_WIDGET_POSITIONS = [
  "bottom-left",
  "bottom-right",
] as const;
export const calendarWidgetPositionSchema = z.enum(CALENDAR_WIDGET_POSITIONS);
export type CalendarWidgetPosition = z.infer<
  typeof calendarWidgetPositionSchema
>;

/** Only Google has an implementation; the rest of the list grows with the provider seam. */
export const CALENDAR_WIDGET_PROVIDERS = ["google"] as const;
export const calendarWidgetProviderSchema = z.enum(CALENDAR_WIDGET_PROVIDERS);
export type CalendarWidgetProvider = z.infer<
  typeof calendarWidgetProviderSchema
>;
export const DEFAULT_CALENDAR_WIDGET_PROVIDER: CalendarWidgetProvider =
  "google";

export const CALENDAR_WIDGET_TITLE_MAX = 80;
export const CALENDAR_WIDGET_BUTTON_LABEL_MAX = 40;
/** Visible characters; the stored value is sanitized HTML, capped separately. */
export const CALENDAR_WIDGET_CONFIRMATION_MAX = 300;
export const CALENDAR_WIDGET_CONFIRMATION_HTML_MAX = 3000;
export const CALENDAR_WIDGET_DOMAINS_MAX = 50;
export const CALENDAR_WIDGET_NAME_MAX = 80;

/** Which parts of the booking flow the visitor sees. */
export const calendarWidgetFeaturesSchema = z.object({
  /** Offer the appointment type step. With a single type it is skipped either way. */
  typeStep: z.boolean(),
  /** Ask for optional notes on the details step. */
  notes: z.boolean(),
  /** Show the meeting location or video-call info on the confirmation. */
  meetingDetails: z.boolean(),
  /** Show the manage link (reschedule or cancel) on the confirmation. */
  manageLink: z.boolean(),
});
export type CalendarWidgetFeatures = z.infer<
  typeof calendarWidgetFeaturesSchema
>;

export const DEFAULT_CALENDAR_WIDGET_FEATURES: CalendarWidgetFeatures = {
  typeStep: true,
  notes: true,
  meetingDetails: true,
  manageLink: true,
};

/** Stored features are untrusted JSON; missing or invalid keys fall back to the defaults. */
export function normalizeCalendarWidgetFeatures(
  raw: unknown,
): CalendarWidgetFeatures {
  const merged =
    typeof raw === "object" && raw !== null
      ? { ...DEFAULT_CALENDAR_WIDGET_FEATURES, ...raw }
      : DEFAULT_CALENDAR_WIDGET_FEATURES;
  const parsed = calendarWidgetFeaturesSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_CALENDAR_WIDGET_FEATURES };
}

export const calendarWidgetIdSchema = z.object({
  widgetId: z.string().uuid(),
});

export const calendarWidgetNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the widget a name." })
  .max(CALENDAR_WIDGET_NAME_MAX, {
    error: `Keep the name under ${CALENDAR_WIDGET_NAME_MAX} characters.`,
  });

export const createCalendarWidgetSchema = z.object({
  name: calendarWidgetNameSchema,
});
export type CreateCalendarWidgetInput = z.infer<
  typeof createCalendarWidgetSchema
>;

export const renameCalendarWidgetSchema = calendarWidgetIdSchema.extend({
  name: calendarWidgetNameSchema,
});

export const calendarWidgetSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  mode: calendarWidgetModeSchema,
});
export type CalendarWidgetSummary = z.infer<typeof calendarWidgetSummarySchema>;

/** The owner-editable settings. Empty copy fields mean "use the translated default". */
export const calendarWidgetSettingsSchema = z.object({
  mode: calendarWidgetModeSchema,
  position: calendarWidgetPositionSchema,
  color: widgetColorSchema,
  provider: calendarWidgetProviderSchema,
  /** `null` serves the workspace's own calendar. */
  /** A workspace calendar's id; null follows the workspace default. */
  calendarId: z.uuid().nullable(),
  title: z
    .string()
    .trim()
    .max(CALENDAR_WIDGET_TITLE_MAX, {
      error: `Keep the title under ${CALENDAR_WIDGET_TITLE_MAX} characters.`,
    }),
  buttonLabel: z
    .string()
    .trim()
    .max(CALENDAR_WIDGET_BUTTON_LABEL_MAX, {
      error: `Keep the label under ${CALENDAR_WIDGET_BUTTON_LABEL_MAX} characters.`,
    }),
  confirmationMessage: z
    .string()
    .trim()
    .max(CALENDAR_WIDGET_CONFIRMATION_HTML_MAX, {
      error: `Keep the message under ${CALENDAR_WIDGET_CONFIRMATION_MAX} characters.`,
    })
    .refine(
      (value) => value.replace(/<[^>]*>/g, "").length <= CALENDAR_WIDGET_CONFIRMATION_MAX,
      { error: `Keep the message under ${CALENDAR_WIDGET_CONFIRMATION_MAX} characters.` },
    ),
  features: calendarWidgetFeaturesSchema,
  allowedDomains: z
    .array(allowedDomainSchema)
    .max(CALENDAR_WIDGET_DOMAINS_MAX)
    .transform((domains) => [...new Set(domains)]),
});
export type CalendarWidgetSettingsInput = z.input<
  typeof calendarWidgetSettingsSchema
>;
export type CalendarWidgetSettings = z.output<
  typeof calendarWidgetSettingsSchema
>;

export const updateCalendarWidgetSettingsSchema = calendarWidgetIdSchema.extend(
  calendarWidgetSettingsSchema.shape,
);

/** The calendar the widget serves, as the console shows it. */
export const calendarWidgetCalendarSchema = z.object({
  connected: z.boolean(),
  provider: calendarWidgetProviderSchema,
  name: z.string().nullable(),
});
export type CalendarWidgetCalendar = z.infer<
  typeof calendarWidgetCalendarSchema
>;

export const savedCalendarWidgetSchema = z.object({
  widget: calendarWidgetSummarySchema,
  settings: calendarWidgetSettingsSchema,
  calendar: calendarWidgetCalendarSchema,
  snippetInstalledAt: z.string().nullable(),
});
export type SavedCalendarWidget = z.infer<typeof savedCalendarWidgetSchema>;

/** What the embedded iframe needs to render; nothing about the workspace beyond it. */
export const publicCalendarWidgetConfigSchema = z.object({
  id: z.string().uuid(),
  mode: calendarWidgetModeSchema,
  position: calendarWidgetPositionSchema,
  color: widgetColorSchema,
  title: z.string().nullable(),
  buttonLabel: z.string().nullable(),
  confirmationMessage: z.string().nullable(),
  features: calendarWidgetFeaturesSchema,
});
export type PublicCalendarWidgetConfig = z.infer<
  typeof publicCalendarWidgetConfigSchema
>;
