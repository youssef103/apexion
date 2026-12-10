import {
  countdownSettingsSchema,
  type CountdownSettings,
} from "@systemcraft/shared";

type SettingKey = keyof CountdownSettings;

/**
 * Reads a timer's stored settings field by field: a value that no longer
 * validates (an old shape, a hand-edited row) falls back to its own default
 * instead of resetting every other setting.
 */
export function readCountdownSettings(raw: unknown): CountdownSettings {
  const whole = countdownSettingsSchema.safeParse(raw ?? {});
  if (whole.success) return whole.data;
  const source =
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const defaults = countdownSettingsSchema.parse({});
  const out: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(countdownSettingsSchema.shape) as SettingKey[]) {
    const field = countdownSettingsSchema.shape[key].safeParse(source[key]);
    if (field.success && field.data !== undefined) out[key] = field.data;
  }
  return countdownSettingsSchema.parse(out);
}

/** The `?lang=` request override, when it names a supported language. */
export function countdownLanguageParam(value: string | null): "en" | "ar" | null {
  const base = value?.trim().toLowerCase().split(/[-_]/)[0];
  return base === "ar" || base === "en" ? base : null;
}

/** The `?digits=` request override. */
export function countdownDigitsParam(value: string | null): "latin" | "arabic" | null {
  return value === "arabic" || value === "latin" ? value : null;
}

/**
 * Settings a dashboard save may store: the first problem as a sentence, or
 * null when they validate. Unknown keys are left alone (older clients).
 */
export function countdownSettingsProblem(raw: unknown): string | null {
  const parsed = countdownSettingsSchema.safeParse(raw ?? {});
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const field = issue?.path.map(String).join(".") ?? "";
  if (field === "expiredImageUrl") return "Use an https:// image URL for the expired image.";
  if (field.startsWith("colors")) return "Timer colours must be #RRGGBB values.";
  if (field === "brandBoardId") return "Choose an existing brand board.";
  return issue?.message ?? "These timer settings aren't valid.";
}
