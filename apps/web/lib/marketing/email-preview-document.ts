import { sanitizeEmailPreviewHtml } from "./email-preview-sanitize";

/**
 * The standalone page behind "Preview in new tab", shared by the server route
 * (saved templates) and the editor (unsaved state, opened from a Blob URL).
 * The email is always sanitized here, so no caller can skip it.
 */

/**
 * Dark mode approximation. Real clients differ: Apple Mail honours the
 * email's own `prefers-color-scheme` rules, while Gmail and Outlook apps
 * re-colour the message themselves. We imitate the second, most common
 * behaviour ("full invert") by inverting the whole document and rotating hue
 * back so brand colours stay recognisable, then inverting images a second time
 * so photos and logos keep their original colours. It shows contrast and
 * transparency problems, but it is a preview aid, not a guarantee.
 */
export const DARK_APPROXIMATION_CSS =
  "html{filter:invert(1) hue-rotate(180deg);}img{filter:invert(1) hue-rotate(180deg);}";

/**
 * No scripts, frames, forms, or connections; images over https only. Sent as a
 * `<meta>` as well as a header, because a Blob page has no headers and because
 * a proxy that rewrites the header must not be able to loosen the page.
 */
export const EMAIL_PREVIEW_META_CSP = [
  "default-src 'none'",
  "img-src https: data:",
  "style-src 'unsafe-inline'",
  "font-src https:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/**
 * The response header for the saved-template route. The sandbox (without
 * `allow-scripts` or `allow-same-origin`) gives the page an opaque origin on
 * top of the missing script source; popups are allowed so links can open.
 */
export const EMAIL_PREVIEW_HEADER_CSP = [
  EMAIL_PREVIEW_META_CSP,
  "frame-ancestors 'none'",
  "sandbox allow-popups allow-popups-to-escape-sandbox",
].join("; ");

export type EmailPreviewBanner = {
  /** Short badge, for example "Preview". */
  label: string;
  /** One quiet line, for example which sample data fills the merge fields. */
  note: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PAGE_CSS = [
  "html{background:#f3f4f6;}",
  "body{margin:0;min-height:100vh;background:#f3f4f6;}",
  ".sc-pv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 16px;border-bottom:1px solid #e5e7eb;background:#ffffff;color:#4b5563;font:12px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;}",
  ".sc-pv-badge{padding:2px 8px;border-radius:999px;background:#e5e7eb;color:#111827;font-weight:600;}",
  ".sc-pv-body{padding:24px 0;}",
].join("");

/** Dark approximation applies to the email only, never the banner. */
const DARK_BODY_CSS =
  ".sc-pv-body{filter:invert(1) hue-rotate(180deg);background:#f3f4f6;}.sc-pv-body img{filter:invert(1) hue-rotate(180deg);}";

export function buildEmailPreviewDocument(input: {
  /** Rendered email HTML with merge fields already filled in. */
  html: string;
  dark?: boolean;
  dir?: "ltr" | "rtl";
  title: string;
  banner: EmailPreviewBanner;
}): string {
  const dir = input.dir === "rtl" ? "rtl" : "ltr";
  const email = sanitizeEmailPreviewHtml(input.html);
  return (
    `<!doctype html><html dir="${dir}"><head><meta charset="utf-8" />` +
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(EMAIL_PREVIEW_META_CSP)}" />` +
    `<meta name="referrer" content="no-referrer" />` +
    `<meta name="robots" content="noindex, nofollow, noarchive" />` +
    `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
    `<title>${escapeHtml(input.title)}</title>` +
    `<style>${PAGE_CSS}${input.dark ? DARK_BODY_CSS : ""}</style></head>` +
    `<body><div class="sc-pv-bar" role="note"><span class="sc-pv-badge">${escapeHtml(input.banner.label)}</span><span>${escapeHtml(input.banner.note)}</span></div>` +
    `<div class="sc-pv-body" dir="ltr">${email}</div></body></html>`
  );
}
