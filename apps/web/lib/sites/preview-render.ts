import type { SiteDocument } from "@systemcraft/shared";
import { sitePreviewPath } from "./preview";

/** The pieces of `SnapshotDraft` the preview needs (kept structural for tests). */
export type PreviewSnapshot = { path: string; html: string };

export type PreviewChrome = {
  /** Banner headline, for example "Preview: draft, not published". */
  ribbon: string;
  /** Second line: what is and is not live in this preview. */
  note: string;
  /** Message the stubbed network calls answer with. */
  stubMessage: string;
  dir: "ltr" | "rtl";
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Blog posts still in draft are the point of a preview, so show them all. */
export function documentForPreview(document: SiteDocument): SiteDocument {
  if (document.kind !== "blogs") return document;
  return {
    ...document,
    posts: document.posts.map((post) => ({ ...post, status: "published" })),
  };
}

/** `""` for the base page (blog index, form, store); otherwise the page slug. */
export function previewPageKey(basePath: string, snapshotPath: string): string {
  return snapshotPath === basePath
    ? ""
    : snapshotPath.startsWith(`${basePath}/`)
      ? snapshotPath.slice(basePath.length + 1)
      : snapshotPath;
}

/** The requested page, or the first one when none was requested. */
export function pickPreviewSnapshot<T extends PreviewSnapshot>(
  snapshots: readonly T[],
  basePath: string,
  page: string | null,
): T | null {
  if (!page) return snapshots[0] ?? null;
  return (
    snapshots.find(
      (snapshot) => previewPageKey(basePath, snapshot.path) === page,
    ) ?? null
  );
}

/**
 * Published links between pages point at addresses that only exist after a
 * publish. Inside a preview they must stay inside the preview.
 */
export function rewritePreviewLinks(
  html: string,
  snapshots: readonly PreviewSnapshot[],
  basePath: string,
  objectId: string,
): string {
  let result = html;
  for (const snapshot of snapshots) {
    const key = previewPageKey(basePath, snapshot.path);
    result = result.replaceAll(
      `href="${escapeHtml(snapshot.path)}"`,
      `href="${escapeHtml(sitePreviewPath(objectId, key ? { page: key } : {}))}"`,
    );
  }
  return result;
}

/**
 * Submit capabilities are `<object id>.<hmac>`. A preview must never carry one:
 * without a token the quiz/survey runtime scores locally and nothing is sent.
 */
const SUBMIT_TOKEN =
  /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}/gi;

export function stripSubmitTokens(html: string): string {
  return html.replace(SUBMIT_TOKEN, "");
}

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Adds the non-indexable meta tag, a banner that cannot be mistaken for the
 * live page, and a script that answers the public submit/view endpoints
 * locally. Rendered HTML carries the `__SC_NONCE__` placeholder; the route
 * swaps it for a per-response nonce afterwards.
 */
export function injectPreviewChrome(
  html: string,
  chrome: PreviewChrome,
): string {
  const banner = `<div role="status" dir="${chrome.dir}" data-preview-ribbon style="position:sticky;top:0;z-index:2147483647;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:8px 16px;background:#fde68a;color:#1c1917;border-bottom:2px solid #b45309;font:600 13px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif"><span style="text-transform:uppercase;letter-spacing:.04em">${escapeHtml(chrome.ribbon)}</span><span style="font-weight:400">${escapeHtml(chrome.note)}</span></div>`;
  const stub = `<script nonce="__SC_NONCE__">
(function () {
  var original = window.fetch;
  var message = ${safeJson(chrome.stubMessage)};
  window.fetch = function (input) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/v1/public/sites/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ ok: true, message: message }), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return original.apply(this, arguments);
  };
})();
</script>`;
  let result = html.replace(
    /<head>/,
    '<head><meta name="robots" content="noindex, nofollow, noarchive">',
  );
  result = result.replace(
    /<body([^>]*)>/,
    (match) => `${match}${banner}${stub}`,
  );
  return result;
}
