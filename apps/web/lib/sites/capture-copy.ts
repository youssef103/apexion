/**
 * Public capture copy. Published HTML has no next-intl provider, so the
 * renderer uses these plain sentence-case strings. Pick a catalog with
 * `captureCopyFor(locale)`; unknown locales fall back to English.
 */
export const CAPTURE_COPY_EN = {
  next: "Next",
  back: "Back",
  submit: "Submit",
  choose: "Choose an option",
  sending: "Sending…",
  error: "Couldn't send your answers. Try again.",
  rateLimited: "Too many attempts. Wait a moment and try again.",
  previewNote: "Preview only — nothing is sent.",
  noSlides: "This capture has no slides yet.",
  noFields: "This capture has no fields yet.",
  required: "This field is required",
  requiredLabel: "required",
  invalidEmail: "Enter a valid email address",
  invalidPhone: "Enter a valid phone number",
  invalidNumber: "Enter a number",
  invalidDate: "Enter a date",
  fixErrors: "Check the highlighted fields and try again.",
  step: "Step {current} of {total}",
  confirmationTitle: "Thank you",
  score: "Score: {score}",
  tier: "Result: {label}",
} as const;

export type CaptureCopy = Record<keyof typeof CAPTURE_COPY_EN, string>;

export const CAPTURE_COPY_AR: CaptureCopy = {
  next: "التالي",
  back: "رجوع",
  submit: "إرسال",
  choose: "اختر خيارًا",
  sending: "جارٍ الإرسال…",
  error: "تعذّر إرسال إجاباتك. حاول مرة أخرى.",
  rateLimited: "محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.",
  previewNote: "معاينة فقط — لن يتم إرسال أي شيء.",
  noSlides: "لا توجد شرائح في هذا النموذج بعد.",
  noFields: "لا توجد حقول في هذا النموذج بعد.",
  required: "هذا الحقل مطلوب",
  requiredLabel: "مطلوب",
  invalidEmail: "أدخل بريدًا إلكترونيًا صالحًا",
  invalidPhone: "أدخل رقم هاتف صالحًا",
  invalidNumber: "أدخل رقمًا",
  invalidDate: "أدخل تاريخًا",
  fixErrors: "راجع الحقول المميّزة ثم حاول مرة أخرى.",
  step: "الخطوة {current} من {total}",
  confirmationTitle: "شكرًا لك",
  score: "النتيجة: {score}",
  tier: "التقييم: {label}",
};

export type CaptureLocale = "en" | "ar";

export function captureCopyFor(locale: string | undefined): CaptureCopy {
  return locale === "ar" ? CAPTURE_COPY_AR : CAPTURE_COPY_EN;
}

export function captureDirection(locale: string | undefined): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}
