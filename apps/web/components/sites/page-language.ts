/**
 * Page languages offered by the Global styles panel. The publisher reads the
 * chosen tag from `document.settings["global.lang"]` and, for right-to-left
 * languages, also sets `dir="rtl"` (see `documentLang` in `lib/sites/snapshot.ts`).
 * Names are endonyms so each option is recognizable whatever the editor's UI language.
 */
export const PAGE_LANGUAGE_KEY = "global.lang";

export const DEFAULT_PAGE_LANGUAGE = "en";

export const PAGE_LANGUAGES: readonly { readonly tag: string; readonly label: string }[] = [
  { tag: "en", label: "English" },
  { tag: "ar", label: "العربية" },
  { tag: "fr", label: "Français" },
  { tag: "es", label: "Español" },
  { tag: "de", label: "Deutsch" },
  { tag: "pt", label: "Português" },
  { tag: "it", label: "Italiano" },
  { tag: "nl", label: "Nederlands" },
  { tag: "tr", label: "Türkçe" },
  { tag: "he", label: "עברית" },
  { tag: "fa", label: "فارسی" },
  { tag: "ur", label: "اردو" },
];

/** Primary subtags the publisher renders right-to-left. */
const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur", "ps", "yi", "dv"]);

/** Same shape the publisher accepts: a plain, well-formed subtag list. */
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;

export function isRtlLanguage(tag: string): boolean {
  return RTL_LANGUAGES.has(tag.split("-")[0]!.toLowerCase());
}

/**
 * The value to store for a chosen language: "" for the default (clears the
 * setting), a listed tag as is, or null when the value is not an allowed choice.
 */
export function sanitizePageLanguage(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (value === "" || value === DEFAULT_PAGE_LANGUAGE) return "";
  return PAGE_LANGUAGES.some((language) => language.tag === value) ? value : null;
}

/**
 * The stored tag when it is well formed, else undefined. Tags outside the
 * offered list (set by hand or by an older editor) are kept so the select can
 * still show them instead of silently falling back to the default.
 */
export function storedPageLanguage(value: string | null | undefined): string | undefined {
  const tag = (value ?? "").trim();
  return LANGUAGE_TAG.test(tag) ? tag : undefined;
}
