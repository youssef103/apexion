import "server-only";
import type {
  BrandBoardTokens,
  SiteDocument,
  SiteField,
  SitePage,
} from "@systemcraft/shared";
import {
  getBrandBoard,
  getCountdownTimer,
  type SiteObjectRecord,
} from "@systemcraft/db";
import { issueSubmitToken } from "./capability";
import { publishedSitePath } from "@systemcraft/shared";

/** Every value written into a snapshot passes through here. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Post content is owner-authored HTML; strip executable markup before publishing. */
function safeBlogHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
}

/** CSS values are validated before they ever reach a snapshot's style tag. */
function cssColor(value: string): string | null {
  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?([0-9a-fA-F]{2})?$/.test(value) ||
    /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(value)
    ? value
    : null;
}

function cssFont(value: string): string | null {
  return /^[A-Za-z0-9 ,_-]{1,80}$/.test(value) ? value : null;
}

const STYLE_SELECTORS: Record<string, string> = {
  "Heading 1": "h1",
  "Heading 2": "h2",
  "Heading 3": "h3",
  "Subtitle 1": "h2",
  "Subtitle 2": "h3",
  "Body 1": "p",
  "Body 2": "p",
  Caption: "small",
};

function safeCssNumber(value: number, min: number, max: number): number | null {
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function themeCss(tokens: BrandBoardTokens | null): string {
  if (!tokens) return "";
  const declarations: string[] = [];
  const colors = tokens.colors
    .map((color) => cssColor(color.hex))
    .filter((value): value is string => value !== null)
    .slice(0, 10);
  colors.forEach((color, index) =>
    declarations.push(`--brand-color-${index + 1}:${color}`),
  );
  const font = cssFont(tokens.fontFamily);
  if (font) declarations.push(`--brand-font:${font}`);
  const styleRules: string[] = [];
  for (const style of tokens.styles) {
    const selector = STYLE_SELECTORS[style.label];
    if (!selector) continue;
    const rule: string[] = [];
    const family = cssFont(style.fontFamily);
    if (family) rule.push(`font-family:${family}`);
    const size = safeCssNumber(style.fontSize, 8, 96);
    if (size !== null) rule.push(`font-size:${size}px`);
    const weight = safeCssNumber(style.fontWeight, 100, 900);
    if (weight !== null) rule.push(`font-weight:${weight}`);
    if (rule.length) styleRules.push(`${selector}{${rule.join(";")}}`);
  }
  if (!declarations.length && !styleRules.length) return "";
  return `${declarations.length ? `:root{${declarations.join(";")}}` : ""}
body{font-family:var(--brand-font,system-ui),system-ui,-apple-system,Segoe UI,sans-serif}
.button{background:var(--brand-color-1,#18181b);color:#fff}
a{color:var(--brand-color-1,#2563eb)}
.countdown{color:var(--brand-color-1,#18181b)}
${styleRules.join("\n")}
`;
}

/** Only https image URLs with no quotes or whitespace reach a snapshot. */
function safeLogoUrl(value: string | null): string | null {
  if (!value || !/^https:\/\/[^\s"'<>]{1,1000}$/.test(value)) return null;
  return value;
}

function pageShell(
  title: string,
  body: string,
  token: string,
  brandCss = "",
  logoUrl: string | null = null,
): string {
  const logo = logoUrl
    ? `<img class="brand-logo" src="${esc(logoUrl)}" alt="">`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
:root{color-scheme:light;font-family:system-ui,-apple-system,Segoe UI,sans-serif}
body{margin:0;background:#fff;color:#18181b;line-height:1.6}
main{max-width:760px;margin:0 auto;padding:48px 24px}
h1{font-size:2.25rem;line-height:1.15;letter-spacing:-.03em;margin:0 0 16px}
h2{font-size:1.5rem;letter-spacing:-.02em;margin:32px 0 12px}
p{margin:0 0 16px}hr{border:0;border-top:1px solid #e4e4e7;margin:32px 0}
a{color:#2563eb}.button{display:inline-block;background:#18181b;color:#fff;border-radius:8px;padding:10px 18px;text-decoration:none;font-weight:600}
label{display:block;margin:0 0 16px;font-size:.9rem;font-weight:600}
input,select,textarea{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:10px 12px;border:1px solid #d4d4d8;border-radius:8px;font:inherit}
.status{margin-top:16px;font-weight:600}
.countdown{font-size:1.25rem;font-weight:600;font-variant-numeric:tabular-nums;padding:12px 0}
.countdown-simple{font-size:1rem;letter-spacing:.04em;color:var(--brand-color-1,#4f46e5)}
.countdown-progress{display:inline-block;border:2px solid var(--brand-color-2,#10b981);border-radius:999px;padding:10px 18px}
.countdown-ring{display:inline-flex;align-items:center;justify-content:center;width:140px;height:140px;border:6px solid var(--brand-color-1,#e11d48);border-radius:50%;text-align:center;font-size:1rem}
.brand-logo{max-height:64px;max-width:220px;margin-bottom:24px}
${brandCss}
</style></head><body><main>${logo}${body}</main><script nonce="__SC_NONCE__">
fetch('/api/v1/public/sites/view', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: ${JSON.stringify(token)}, path: location.pathname }) }).catch(function () {});
document.querySelectorAll('.countdown').forEach(function (node) {
  var end = new Date(node.getAttribute('data-deadline')).getTime();
  function tick() {
    var left = Math.max(0, end - Date.now());
    var seconds = Math.floor(left / 1000);
    var days = Math.floor(seconds / 86400);
    seconds -= days * 86400;
    var hours = Math.floor(seconds / 3600);
    seconds -= hours * 3600;
    var minutes = Math.floor(seconds / 60);
    seconds -= minutes * 60;
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    node.textContent = days + 'd ' + pad(hours) + 'h ' + pad(minutes) + 'm ' + pad(seconds) + 's';
  }
  tick();
  if (end > Date.now()) setInterval(tick, 1000);
});
</script></body></html>`;
}

function safeMediaUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("https://")) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

function blockStyle(settings: Record<string, string>): string {
  const rules: string[] = [];
  const color = settings["color"];
  const background = settings["background"];
  const align = settings["align"];
  const fontSize = settings["fontSize"];
  const padding = settings["padding"];
  if (color && /^#[\da-f]{3,8}$/i.test(color)) rules.push(`color:${color}`);
  if (background && /^#[\da-f]{3,8}$/i.test(background))
    rules.push(`background:${background}`);
  if (align && ["left", "center", "right", "justify"].includes(align))
    rules.push(`text-align:${align}`);
  if (fontSize && /^\d{1,3}px$/.test(fontSize))
    rules.push(`font-size:${fontSize}`);
  if (padding && /^\d{1,3}px( \d{1,3}px){0,3}$/.test(padding))
    rules.push(`padding:${padding}`);
  return rules.length ? ` style="${rules.join(";")}"` : "";
}

function renderPage(
  page: SitePage,
  timers: Map<string, { endsAt: string; template: string }>,
): string {
  const blocks = page.blocks
    .map((block) => {
      const style = blockStyle(block.settings);
      switch (block.type) {
        case "heading":
          return `<h2${style}>${esc(block.content)}</h2>`;
        case "text":
          return `<p${style}>${esc(block.content)}</p>`;
        case "divider":
          return `<hr${style}>`;
        case "image": {
          const url = safeMediaUrl(block.settings["url"]);
          return url
            ? `<p${style}><img src="${esc(url)}" alt="${esc(block.content)}" style="max-width:100%"></p>`
            : `<p${style}>${esc(block.content || "Image")}</p>`;
        }
        case "video": {
          const url = safeMediaUrl(block.settings["url"]);
          return url
            ? `<p${style}><video src="${esc(url)}" controls style="max-width:100%"></video></p>`
            : `<p${style}>${esc(block.content || "Video")}</p>`;
        }
        case "button": {
          const match = /^(https?:\/\/\S+)\s+(.*)$/.exec(block.content);
          if (!match) return `<p${style}>${esc(block.content)}</p>`;
          return `<p${style}><a class="button" href="${esc(match[1]!)}">${esc(match[2]!)}</a></p>`;
        }
        case "countdown": {
          const timerId = block.settings["timerId"];
          const timer = timerId ? timers.get(timerId) : undefined;
          if (!timer)
            return `<p${style}>${esc(block.content || "Countdown timer")}</p>`;
          const template = [
            "minimalist",
            "simple",
            "progress",
            "ring",
          ].includes(timer.template)
            ? timer.template
            : "minimalist";
          return `<div class="countdown countdown-${template}" data-deadline="${esc(timer.endsAt)}" aria-label="Countdown timer"></div>`;
        }
        default:
          return `<p${style}>${esc(block.content)}</p>`;
      }
    })
    .join("\n");
  return `<h1>${esc(page.name)}</h1>${blocks}`;
}

function renderField(field: SiteField): string {
  const name = esc(field.id);
  const label = esc(field.label);
  const required = field.required ? " required" : "";
  if (field.hidden) {
    return field.queryKey
      ? `<input type="hidden" name="${name}" data-query-key="${esc(field.queryKey)}">`
      : "";
  }
  switch (field.type) {
    case "textarea":
      return `<label>${label}<textarea name="${name}" placeholder="${esc(field.placeholder)}"${required}></textarea></label>`;
    case "select":
      return `<label>${label}<select name="${name}"${required}><option value="">Choose…</option>${field.options
        .map(
          (option) => `<option value="${esc(option)}">${esc(option)}</option>`,
        )
        .join("")}</select></label>`;
    case "checkbox":
      return `<label>${label}<input type="checkbox" name="${name}" value="true"${required}></label>`;
    case "number":
      return `<label>${label}<input type="number" name="${name}" placeholder="${esc(field.placeholder)}"${required}></label>`;
    case "date":
      return `<label>${label}<input type="date" name="${name}"${required}></label>`;
    case "email":
    case "phone":
    case "text": {
      const type =
        field.type === "email" || field.validation === "email"
          ? "email"
          : field.type === "phone" || field.validation === "phone"
            ? "tel"
            : "text";
      return `<label>${label}<input type="${type}" name="${name}" placeholder="${esc(field.placeholder)}"${required}></label>`;
    }
  }
}

/** An unauthenticated form page: submissions go through the public oRPC procedure. */
function renderFormPage(
  title: string,
  fields: SiteField[],
  token: string,
  message: string,
  brandCss = "",
  logoUrl: string | null = null,
): string {
  const form = fields.length
    ? fields.map(renderField).join("\n")
    : "<p>This form has no fields yet.</p>";
  return (
    pageShell(
      title,
      `<h1>${esc(title)}</h1><form id="site-form">${form}<button class="button" type="submit">Submit</button></form><p class="status" id="site-status" role="status"></p><script nonce="__SC_NONCE__">
const siteForm = document.getElementById('site-form');
const query = new URLSearchParams(location.search);
siteForm.querySelectorAll('[data-query-key]').forEach(function (field) {
  field.value = query.get(field.dataset.queryKey) || '';
});
siteForm.addEventListener('submit', async function (event) {
  event.preventDefault();
  const formEl = event.currentTarget;
  const data = {};
  const form = new FormData(formEl);
  for (const [key, value] of form.entries()) data[key] = value;
  const status = document.getElementById('site-status');
  status.textContent = 'Sending…';
  try {
    const response = await fetch('/api/v1/public/sites/submit', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: ${JSON.stringify(token)}, data })
    });
    const result = await response.json();
    status.textContent = response.ok ? (result.message || 'Thanks!') : (result.message || 'Something went wrong.');
    if (response.ok) formEl.reset();
  } catch { status.textContent = 'Could not send your answers. Try again.'; }
});
</script>`,
      token,
      brandCss,
      logoUrl,
    ) + `\n<!-- message:${esc(message)} -->`
  );
}

export type SnapshotDraft = { path: string; html: string };

/**
 * Builds one immutable snapshot per page. All owner-authored text is escaped
 * into static markup; brand tokens are validated before becoming CSS variables.
 */
export async function renderSnapshots(
  workspaceId: string,
  object: SiteObjectRecord,
  document: SiteDocument,
): Promise<SnapshotDraft[]> {
  const brandBoardId =
    document.kind === "funnels" || document.kind === "websites"
      ? document.settings["brandBoardId"]
      : undefined;
  const boardId =
    brandBoardId && /^[0-9a-f-]{36}$/i.test(brandBoardId) ? brandBoardId : null;
  const board = boardId ? await getBrandBoard(workspaceId, boardId) : null;
  const brandCss = themeCss(board?.tokens ?? null);
  const logoUrl = safeLogoUrl(board?.tokens.logoUrl ?? null);

  const timers = new Map<string, { endsAt: string; template: string }>();
  let pagesWithBlocks: readonly SitePage[] = [];
  if (document.kind === "funnels") pagesWithBlocks = document.steps;
  else if (document.kind === "websites") pagesWithBlocks = document.pages;
  const usedTimerIds = pagesWithBlocks
    .flatMap((page) => page.blocks)
    .filter((block) => block.type === "countdown")
    .map((block) => block.settings["timerId"])
    .filter(
      (value): value is string => !!value && /^[0-9a-f-]{36}$/i.test(value),
    );
  for (const timerId of new Set(usedTimerIds)) {
    const timer = await getCountdownTimer(workspaceId, timerId);
    if (timer) {
      timers.set(timer.id, { endsAt: timer.endsAt, template: timer.template });
    }
  }

  const base = publishedSitePath(workspaceId, object.kind, object.slug);
  const token = issueSubmitToken(object.id, object.submitTokenHash);
  switch (document.kind) {
    case "funnels":
      return document.steps.map((page) => ({
        path: `${base}/${page.slug}`,
        html: pageShell(
          page.name,
          renderPage(page, timers),
          token,
          brandCss,
          logoUrl,
        ),
      }));
    case "websites":
      return document.pages.map((page) => ({
        path: `${base}/${page.slug}`,
        html: pageShell(
          page.name,
          renderPage(page, timers),
          token,
          brandCss,
          logoUrl,
        ),
      }));
    case "blogs": {
      const published = document.posts.filter(
        (post) => post.status === "published",
      );
      const index = pageShell(
        object.name,
        `<h1>${esc(object.name)}</h1>${esc(document.metaDescription)}${
          published.length
            ? `<ul>${published
                .map(
                  (post) =>
                    `<li><a href="${esc(`${base}/${post.slug}`)}">${esc(post.title)}</a></li>`,
                )
                .join("")}</ul>`
            : "<p>No published posts yet.</p>"
        }`,
        token,
        brandCss,
        logoUrl,
      );
      return [
        { path: `${base}`, html: index },
        ...published.map((post) => ({
          path: `${base}/${post.slug}`,
          html: pageShell(
            post.title,
            `<article><h1>${esc(post.title)}</h1>${post.description ? `<p>${esc(post.description)}</p>` : ""}${safeBlogHtml(post.content)}</article>`,
            token,
            brandCss,
            logoUrl,
          ),
        })),
      ];
    }
    case "forms":
    case "surveys":
    case "quizzes": {
      const slide = document.slides[0];
      return [
        {
          path: `${base}`,
          html: renderFormPage(
            object.name,
            document.fields,
            token,
            slide?.submitMessage ?? "Thanks for your response.",
            brandCss,
            logoUrl,
          ),
        },
      ];
    }
    default:
      return [
        {
          path: `${base}`,
          html: pageShell(
            object.name,
            `<h1>${esc(object.name)}</h1><p>This page is published at a generated address. Custom domains are coming later.</p>`,
            token,
            brandCss,
            logoUrl,
          ),
        },
      ];
  }
}
