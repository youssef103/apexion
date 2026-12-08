import {
  type CalendarWidgetFeatures,
  type CalendarWidgetSettings,
  type CalendarWidgetSettingsInput,
  calendarWidgetSettingsSchema,
  normalizeCalendarWidgetFeatures,
} from "@systemcraft/shared";

/** Select value for `calendarId: null`, the workspace's own calendar. */
export const WORKSPACE_CALENDAR_VALUE = "workspace";

export type CalendarWidgetFormValues = CalendarWidgetSettingsInput;

export const CALENDAR_WIDGET_FEATURE_KEYS = [
  "typeStep",
  "notes",
  "meetingDetails",
  "manageLink",
] as const satisfies readonly (keyof CalendarWidgetFeatures)[];

/** Loads saved settings into the form; features missing from older rows fall back to the defaults. */
export function toFormValues(
  settings: CalendarWidgetSettings,
): CalendarWidgetFormValues {
  return {
    mode: settings.mode,
    position: settings.position,
    color: settings.color,
    provider: settings.provider,
    calendarId: settings.calendarId ?? null,
    title: settings.title ?? "",
    buttonLabel: settings.buttonLabel ?? "",
    confirmationMessage: settings.confirmationMessage ?? "",
    features: normalizeCalendarWidgetFeatures(settings.features),
    allowedDomains: [...settings.allowedDomains],
  };
}

export type SettingsParseResult =
  { success: true; settings: CalendarWidgetSettings } | { success: false };

/** Form values to the settings the API stores: trimmed copy, "" for a default, deduplicated domains. */
export function toSettings(values: unknown): SettingsParseResult {
  const parsed = calendarWidgetSettingsSchema.safeParse(values);
  return parsed.success
    ? { success: true, settings: parsed.data }
    : { success: false };
}

/** Key-order independent, so a response with reordered keys still reads as unchanged. */
export function serializeSettings(settings: CalendarWidgetSettings): string {
  return JSON.stringify([
    settings.mode,
    settings.position,
    settings.color.toLowerCase(),
    settings.provider,
    settings.calendarId,
    settings.title,
    settings.buttonLabel,
    settings.confirmationMessage,
    CALENDAR_WIDGET_FEATURE_KEYS.map((key) => settings.features[key]),
    settings.allowedDomains,
  ]);
}

export function calendarSelectValue(calendarId: string | null): string {
  return calendarId ?? WORKSPACE_CALENDAR_VALUE;
}

export function calendarIdFromSelectValue(value: string): string | null {
  return value === WORKSPACE_CALENDAR_VALUE ? null : value;
}

/** The text a visitor sees: the owner's copy, or the translated default when it's blank. */
export function resolveCopy(value: string, fallback: string): string {
  return value.trim() || fallback;
}
