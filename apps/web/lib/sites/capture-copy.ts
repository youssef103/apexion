/**
 * Public capture copy. Published HTML has no next-intl provider, so the
 * renderer uses these plain sentence-case strings. EN/AR equivalents for the
 * dashboard editor and this runtime live in .opencode/capture-copy.json for
 * the owner of the locale catalogs to merge.
 */
export const CAPTURE_COPY_EN = {
  next: "Next",
  back: "Back",
  submit: "Submit",
  choose: "Choose an option",
  sending: "Sending…",
  error: "Couldn't send your answers. Try again.",
  previewNote: "Preview only — nothing is sent.",
  noSlides: "This capture has no slides yet.",
  noFields: "This capture has no fields yet.",
  required: "Required",
  invalidEmail: "Enter a valid email address",
  invalidPhone: "Enter a valid phone number",
  invalidNumber: "Enter a number",
  invalidDate: "Enter a date",
  step: "Step {current} of {total}",
  confirmationTitle: "Thanks for your response.",
  score: "Score: {score}",
  tier: "Result: {label}",
} as const;

export type CaptureCopy = Record<keyof typeof CAPTURE_COPY_EN, string>;
