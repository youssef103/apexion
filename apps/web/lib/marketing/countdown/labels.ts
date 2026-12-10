/** Unit labels drawn into the countdown image and published timers, per language. */
export const COUNTDOWN_LABELS = {
  en: {
    units: ["DAYS", "HOURS", "MINS", "SECS"],
    short: ["DAYS", "HRS", "MIN", "SEC"],
    title: "Countdown timer",
    ended: "This offer has ended",
  },
  ar: {
    units: ["أيام", "ساعات", "دقائق", "ثواني"],
    short: ["أيام", "ساعات", "دقائق", "ثواني"],
    title: "مؤقت العد التنازلي",
    ended: "انتهى هذا العرض",
  },
} as const satisfies Record<
  "en" | "ar",
  {
    units: readonly [string, string, string, string];
    short: readonly [string, string, string, string];
    title: string;
    ended: string;
  }
>;

export type CountdownLanguage = keyof typeof COUNTDOWN_LABELS;

export function isRtlCountdownLanguage(language: CountdownLanguage): boolean {
  return language === "ar";
}

const ARABIC_INDIC_DIGITS = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";

/** Replaces 0–9 with Arabic-Indic digits ٠–٩ when asked to. */
export function localizeDigits(value: string, digits: "latin" | "arabic"): string {
  if (digits === "latin") return value;
  return value.replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS.charAt(Number(d)));
}
