import "server-only";
import type {
  SiteBlock,
  SiteDocument,
  SiteField,
  SitePage,
} from "@systemcraft/shared";
import {
  getBrandBoard,
  getCalendarWidget,
  findCountdownBrandColors,
  getCountdownTimer,
  getPublishedSiteDocument,
  getSiteObject,
  listCustomValues,
  type SiteObjectRecord,
} from "@systemcraft/db";
import { issueSubmitToken } from "./capability";
import {
  globalStyleToCss,
  hasStyle,
  parseFaqItems,
  parseLogos,
  publishedSitePath,
  resolveStyle,
  sanitizeSiteUrl,
  siteDocumentSchema,
  sitePageBlocks,
  styleClassName,
  stylesToCss,
  type StyleCssEntry,
  type StyleScope,
} from "@systemcraft/shared";
import { safeHref, sanitizedHtmlToText, sanitizeHtml } from "./html-sanitize";
import { safeLogoUrl, themeCss } from "./brand-theme";
import { publicSiteCss } from "./snapshot-style";
import { renderCapture } from "./capture-render";
import { createSiteMerger, type SiteMerger } from "./merge-publish";
import { countdownLanguageFor, countdownMarkup, runCountdowns } from "./countdown";
import { expiredImageTarget } from "../marketing/countdown/expired-image";
import {
  brandBoardCountdownColors,
  resolveCountdownColors,
} from "../marketing/countdown/palette";
import { readCountdownSettings } from "../marketing/countdown/settings";
import {
  CALENDAR_EMBED_SCRIPT_URL,
  calendarSiteEmbedSnippet,
} from "../calendar-widget/embed-snippet";

/** Every value written into a snapshot passes through here. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Post content is owner-authored HTML served from our origin: allowlist-sanitize it. */
const safeBlogHtml = sanitizeHtml;

export type PageMeta = {
  /** Document title; falls back to the page name when `seoTitle` is empty. */
  title: string;
  seoTitle?: string;
  description?: string;
  /** `og:type`; defaults to "website". */
  type?: "website" | "article";
  author?: string;
  /** BCP 47-ish language tag from the document settings, if valid. */
  lang?: string;
};

const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur", "ps", "yi", "dv"]);

/** A language tag is only emitted when it is a plain, well-formed subtag list. */
function safeLang(value: string | undefined): string | null {
  const tag = (value ?? "").trim();
  return /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/.test(tag) ? tag : null;
}

function oneLine(value: string | undefined, max: number): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

/** `<html>` attributes and `<head>` tags derived from a page's SEO fields. */
function headMeta(meta: PageMeta): {
  htmlAttrs: string;
  head: string;
  title: string;
} {
  const title = oneLine(meta.seoTitle, 160) || oneLine(meta.title, 160);
  const description = oneLine(meta.description, 300);
  const lang = safeLang(meta.lang);
  const rtl =
    lang !== null && RTL_LANGUAGES.has(lang.split("-")[0]!.toLowerCase());
  const tags = [
    description
      ? `<meta name="description" content="${esc(description)}">`
      : "",
    meta.author
      ? `<meta name="author" content="${esc(oneLine(meta.author, 80))}">`
      : "",
    `<meta property="og:title" content="${esc(title)}">`,
    description
      ? `<meta property="og:description" content="${esc(description)}">`
      : "",
    `<meta property="og:type" content="${meta.type ?? "website"}">`,
    `<meta name="twitter:card" content="summary">`,
  ].filter(Boolean);
  return {
    title,
    htmlAttrs: `lang="${esc(lang ?? "en")}"${rtl ? ' dir="rtl"' : ""}`,
    head: tags.join(""),
  };
}

function documentLang(document: SiteDocument): string | undefined {
  return document.kind === "funnels" || document.kind === "websites"
    ? document.settings["global.lang"]
    : undefined;
}

function pageShell(
  meta: PageMeta,
  body: string,
  token: string,
  brandCss = "",
  logoUrl: string | null = null,
  pageCss = "",
): string {
  const logo = logoUrl
    ? `<img class="brand-logo" src="${esc(logoUrl)}" alt="">`
    : "";
  const head = headMeta(meta);
  return `<!doctype html><html ${head.htmlAttrs}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(head.title)}</title>${head.head}<style>
${publicSiteCss()}
${brandCss}
${pageCss}
</style></head><body class="site-body"><main class="site-shell"><div class="site-content">${logo}${body}</div></main><script nonce="__SC_NONCE__">
fetch('/api/v1/public/sites/view', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: ${JSON.stringify(token)}, path: location.pathname }) }).catch(function () {});
(${runCountdowns.toString()})(document);
 document.querySelectorAll('[data-popup-open]').forEach(function (trigger) {
   trigger.addEventListener('click', function () {
     var dialog = document.getElementById(trigger.getAttribute('data-popup-open'));
     if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
   });
 });
 document.querySelectorAll('[data-popup-close]').forEach(function (close) {
   close.addEventListener('click', function () {
     var dialog = close.closest('dialog');
     if (dialog) dialog.close();
   });
 });
</script></body></html>`;
}

function safeMediaUrl(value: string | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("https://")) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

/**
 * Styling reaches a snapshot only as CSS rules in the page's `<style>` block,
 * addressed by a class derived from the block/section id. Values come from the
 * shared `sites-style` module, which validates every one of them.
 */
function createStyleCollector() {
  const entries: StyleCssEntry[] = [];
  const used = new Map<string, number>();
  return {
    entries,
    /** Registers an element's styles; returns its class name or "" when it has none. */
    classFor(
      kind: "b" | "s",
      id: string,
      settings: Record<string, string>,
      scope: StyleScope,
    ): string {
      if (!hasStyle(settings, scope)) return "";
      const base = styleClassName(kind, id);
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      // The same id twice on one page must not share rules.
      const name = seen === 0 ? base : `${base}-${seen + 1}`;
      entries.push({
        selector:
          kind === "s"
            ? `.site-content .site-section.${name}`
            : `.site-content .${name}`,
        settings,
        scope,
      });
      return name;
    },
    css: () => stylesToCss(entries),
  };
}

function classAttr(...names: string[]): string {
  const value = names.filter(Boolean).join(" ");
  return value ? ` class="${value}"` : "";
}

function logoAlt(url: string, alt: string, index: number): string {
  if (alt) return alt;
  try {
    const host = new URL(url, "https://site.invalid").hostname;
    if (host && host !== "site.invalid") return host.replace(/^www\./, "");
  } catch {
    // fall through
  }
  return `Logo ${index + 1}`;
}

function renderPage(
  page: SitePage,
  timers: Map<string, { markup: string }>,
  forms: Map<string, { fields: SiteField[]; token: string }>,
  widgets: Set<string>,
  merger: SiteMerger,
): { body: string; css: string } {
  const styles = createStyleCollector();
  const renderBlock = (source: SiteBlock): string => {
    // Merge fields resolve first; every renderer below then validates and
    // escapes the resolved text and URLs exactly as it does for typed ones.
    const block = merger.block(source);
    const scope: StyleScope = block.type === "spacer" ? "spacer" : "block";
    // A spacer's height defaults to 32px and is capped at 400px, as before.
    const settings =
      block.type === "spacer"
        ? {
            ...block.settings,
            height: String(
              /^\d{1,3}$/.test(block.settings["height"] ?? "")
                ? Math.min(Number(block.settings["height"]), 400)
                : 32,
            ),
          }
        : block.settings;
    const cls = styles.classFor("b", block.id, settings, scope);
    const style = classAttr(cls);
    switch (block.type) {
      case "heading":
        return `<h2${style}>${esc(block.content)}</h2>`;
      case "text":
        return `<p${style}>${esc(block.content)}</p>`;
      case "divider":
        return `<hr${style}>`;
      case "spacer":
        return `<div${style} aria-hidden="true"></div>`;
      case "form": {
        const form = forms.get(block.settings["formId"] ?? "");
        if (!form) return "";
        return `<section${style}>${block.content ? `<h2>${esc(block.content)}</h2>` : ""}${renderForm(block.id, form.fields, form.token)}</section>`;
      }
      case "booking": {
        const widgetId = block.settings["widgetId"] ?? "";
        // Only calendar widgets of this workspace are ever embedded.
        if (!widgets.has(widgetId.toLowerCase())) return "";
        return `<section${style}>${calendarSiteEmbedSnippet(CALENDAR_EMBED_SCRIPT_URL, widgetId, "inline")}</section>`;
      }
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
        const href = match ? safeHref(match[1]!) : null;
        if (!match || !href) return `<p${style}>${esc(block.content)}</p>`;
        return `<p${style}><a class="button" href="${esc(href)}">${esc(match[2]!)}</a></p>`;
      }
      case "countdown": {
        const timerId = block.settings["timerId"];
        const timer = timerId ? timers.get(timerId) : undefined;
        if (!timer)
          return `<p${style}>${esc(block.content || "Countdown timer")}</p>`;
        const countdown = timer.markup;
        return cls ? `<div${style}>${countdown}</div>` : countdown;
      }
      case "popup": {
        const popupId = `site-popup-${block.id}`;
        return `<div${style}><button class="button" type="button" data-popup-open="${esc(popupId)}">${esc(block.content || "Learn more")}</button><dialog id="${esc(popupId)}" aria-labelledby="${esc(popupId)}-title"><h2 id="${esc(popupId)}-title">${esc(block.settings["title"] || block.content || "Learn more")}</h2><p>${esc(block.settings["message"] || "Thanks for visiting.")}</p><button type="button" data-popup-close>Close</button></dialog></div>`;
      }
      case "testimonial": {
        const avatar = sanitizeSiteUrl(block.settings["avatar"]);
        const author = (block.settings["author"] ?? "").trim();
        const role = (block.settings["role"] ?? "").trim();
        if (!block.content.trim() && !author) return "";
        const caption =
          author || role || avatar
            ? `<figcaption>${avatar ? `<img class="testimonial-avatar" src="${esc(avatar)}" alt="" loading="lazy">` : ""}<span>${author ? `<strong>${esc(author)}</strong>` : ""}${role ? `<span class="testimonial-role">${esc(role)}</span>` : ""}</span></figcaption>`
            : "";
        return `<figure class="testimonial${cls ? ` ${cls}` : ""}"><blockquote><p>${esc(block.content)}</p></blockquote>${caption}</figure>`;
      }
      case "faq": {
        const items = parseFaqItems(block.content);
        if (!items.length) return "";
        return `<div class="faq${cls ? ` ${cls}` : ""}">${items
          .map(
            (item) =>
              `<details><summary>${esc(item.question)}</summary>${item.answer.map((line) => `<p>${esc(line)}</p>`).join("")}</details>`,
          )
          .join("")}</div>`;
      }
      case "logos": {
        const logos = parseLogos(block.settings["urls"] ?? "");
        if (!logos.length) return "";
        const caption = block.content.trim()
          ? `<p class="logos-caption">${esc(block.content.trim())}</p>`
          : "";
        return `<div class="logos${cls ? ` ${cls}` : ""}">${caption}<ul>${logos
          .map(
            (logo, index) =>
              `<li><img src="${esc(logo.url)}" alt="${esc(logoAlt(logo.url, logo.alt, index))}" loading="lazy"></li>`,
          )
          .join("")}</ul></div>`;
      }
      default:
        return `<p${style}>${esc(block.content)}</p>`;
    }
  };

  const renderSection = (
    section: NonNullable<SitePage["sections"]>[number],
  ) => {
    const cls = styles.classFor(
      "s",
      section.id,
      section.settings ?? {},
      "section",
    );
    // Sections with their own surface or vertical padding also get side padding.
    const surfaced = ["background", "paddingY", "backgroundImage"].some(
      (prop) =>
        prop in resolveStyle(section.settings ?? {}, "phone", "section"),
    );
    return `<div${classAttr("site-section", cls, surfaced ? "is-styled" : "")}><div class="site-columns" style="--cols:${section.columns.length}">${section.columns
      .map(
        (column) =>
          `<div class="site-column">${column.blocks.map(renderBlock).join("\n")}</div>`,
      )
      .join("")}</div></div>`;
  };

  // Section mode wins over the flat list, matching `sitePageBlocks` and the
  // builder, so what the editor shows is what gets published.
  const body =
    page.sections && page.sections.length > 0
      ? page.sections.map(renderSection).join("\n")
      : page.blocks.map(renderBlock).join("\n");
  return { body: `<h1>${esc(page.name)}</h1>${body}`, css: styles.css() };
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

/** Submissions use the selected form's own public submission capability. */
function renderForm(id: string, fields: SiteField[], token: string): string {
  const form = fields.length
    ? fields.map(renderField).join("\n")
    : "<p>This form has no fields yet.</p>";
  const formId = `site-form-${id}`;
  return `<form id="${esc(formId)}">${form}<button class="button" type="submit">Submit</button></form><p class="status" role="status"></p><script nonce="__SC_NONCE__">
(function () {
const siteForm = document.getElementById(${JSON.stringify(formId)});
const status = siteForm.nextElementSibling;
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
})();
</script>`;
}

export type SnapshotDraft = { path: string; html: string };

/**
 * Builds one immutable snapshot per page. Block and section styling is emitted
 * as class-addressed CSS rules from the shared `sites-style` module; brand
 * tokens and global styles are validated before becoming CSS.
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
  // Global styles come after the brand board theme so they override it.
  const globalCss =
    document.kind === "funnels" || document.kind === "websites"
      ? globalStyleToCss(document.settings)
      : "";
  const brandCss = `${themeCss(board?.tokens ?? null)}${globalCss}`;
  const logoUrl = safeLogoUrl(board?.tokens.logoUrl ?? null);

  const timers = new Map<string, { markup: string }>();
  let pagesWithBlocks: readonly SitePage[] = [];
  if (document.kind === "funnels") pagesWithBlocks = document.steps;
  else if (document.kind === "websites") pagesWithBlocks = document.pages;
  const usedTimerIds = pagesWithBlocks
    .flatMap(sitePageBlocks)
    .filter((block) => block.type === "countdown")
    .map((block) => block.settings["timerId"])
    .filter(
      (value): value is string => !!value && /^[0-9a-f-]{36}$/i.test(value),
    );
  const countdownLanguage = countdownLanguageFor(documentLang(document));
  // Same-origin expired images resolve against the app, not the site's domain.
  const countdownOrigin = process.env["NEXT_PUBLIC_APP_URL"] ?? null;
  for (const timerId of new Set(usedTimerIds)) {
    const timer = await getCountdownTimer(workspaceId, timerId);
    if (!timer) continue;
    const config = readCountdownSettings(timer.settings);
    const explicit = config.colors;
    const hasExplicit = !!(explicit.background || explicit.text || explicit.accent);
    // Colours: the timer's own, else its linked board, else the site's board
    // (already in the page's CSS variables), else the workspace default board.
    const needsBrand = !(explicit.background && explicit.text && explicit.accent);
    const brandColors =
      needsBrand && (config.brandBoardId || !board)
        ? await Promise.resolve(findCountdownBrandColors(workspaceId, config.brandBoardId)).catch(() => null)
        : null;
    const colors =
      hasExplicit || brandColors
        ? resolveCountdownColors({
            explicit,
            brand: brandColors ? brandBoardCountdownColors(brandColors) : null,
          })
        : null;
    timers.set(timer.id, {
      markup: countdownMarkup({
        id: timer.id,
        name: timer.name,
        template: timer.template,
        endsAt: timer.endsAt,
        createdAt: timer.createdAt,
        mode: config.mode,
        evergreenHours: config.evergreenHours,
        expiredAction: config.expiredAction,
        expiredText: config.expiredText,
        expiredImageUrl: expiredImageTarget(config.expiredImageUrl, countdownOrigin),
        digits: config.digits,
        language: countdownLanguage,
        colors,
      }),
    });
  }
  const formIds = new Set(
    pagesWithBlocks
      .flatMap(sitePageBlocks)
      .filter((block) => block.type === "form")
      .map((block) => block.settings["formId"])
      .filter((id) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)),
  );
  const forms = new Map<string, { fields: SiteField[]; token: string }>();
  await Promise.all(
    [...formIds].map(async (id) => {
      const form = await getSiteObject(workspaceId, id);
      if (
        form?.kind !== "forms" ||
        form.status !== "published" ||
        form.publishedVersion === null
      )
        return;
      const parsed = siteDocumentSchema.safeParse(
        await getPublishedSiteDocument(workspaceId, id, form.publishedVersion),
      );
      if (!parsed.success || parsed.data.kind !== "forms") return;
      forms.set(id, {
        fields: parsed.data.fields,
        token: issueSubmitToken(form.id, form.submitTokenHash),
      });
    }),
  );

  const widgets = new Set<string>();
  const appOrigin = process.env.NEXT_PUBLIC_APP_URL;
  const widgetIds = new Set(
    pagesWithBlocks
      .flatMap(sitePageBlocks)
      .filter((block) => block.type === "booking")
      .map((block) => block.settings["widgetId"] ?? "")
      .filter((id) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)),
  );
  if (widgetIds.size > 0 && !appOrigin) {
    // The snapshot is immutable: a relative script URL would be baked in.
    throw new Error(
      "NEXT_PUBLIC_APP_URL must be set to publish a booking block.",
    );
  }
  await Promise.all(
    [...widgetIds].map(async (id) => {
      if (await getCalendarWidget(workspaceId, id))
        widgets.add(id.toLowerCase());
    }),
  );

  // `{{custom_values.*}}` are baked in at publish time: one read per render,
  // and only when a page mentions one. A failed read fails the publish rather
  // than shipping pages with raw tokens.
  const usesCustomValues = /custom_values\./i.test(
    JSON.stringify(pagesWithBlocks),
  );
  const merger = createSiteMerger({
    customValues: usesCustomValues
      ? (await listCustomValues(workspaceId)).map((value) => ({
          key: value.key,
          name: value.name,
          value: value.value,
          folderName: value.folderName,
        }))
      : [],
  });

  const lang = documentLang(document);
  const base = publishedSitePath(workspaceId, object.kind, object.slug);
  const token = issueSubmitToken(object.id, object.submitTokenHash);
  switch (document.kind) {
    case "funnels":
      return document.steps.map((page) => {
        const rendered = renderPage(page, timers, forms, widgets, merger);
        return {
          path: `${base}/${page.slug}`,
          html: pageShell(
            {
              title: page.name,
              seoTitle: merger.text(page.seo.title),
              description: merger.text(page.seo.description),
              lang,
            },
            rendered.body,
            token,
            brandCss,
            logoUrl,
            rendered.css,
          ),
        };
      });
    case "websites":
      return document.pages.map((page) => {
        const rendered = renderPage(page, timers, forms, widgets, merger);
        return {
          path: `${base}/${page.slug}`,
          html: pageShell(
            {
              title: page.name,
              seoTitle: merger.text(page.seo.title),
              description: merger.text(page.seo.description),
              lang,
            },
            rendered.body,
            token,
            brandCss,
            logoUrl,
            rendered.css,
          ),
        };
      });
    case "blogs": {
      const published = document.posts.filter(
        (post) => post.status === "published",
      );
      const index = pageShell(
        { title: object.name, description: document.metaDescription, lang },
        `<h1>${esc(object.name)}</h1>${document.metaDescription ? `<p>${esc(document.metaDescription)}</p>` : ""}${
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
        ...published.map((post) => {
          const content = safeBlogHtml(post.content);
          return {
            path: `${base}/${post.slug}`,
            html: pageShell(
              {
                title: post.title,
                seoTitle: post.seo.title,
                description:
                  post.seo.description ||
                  post.description ||
                  sanitizedHtmlToText(content),
                type: "article",
                author: post.author,
                lang,
              },
              `<article><h1>${esc(post.title)}</h1>${post.description ? `<p>${esc(post.description)}</p>` : ""}${content}</article>`,
              token,
              brandCss,
              logoUrl,
            ),
          };
        }),
      ];
    }
    case "forms":
    case "surveys":
    case "quizzes": {
      return [
        {
          path: `${base}`,
          html: pageShell(
            { title: object.name },
            renderCapture({ id: object.id, document, token }),
            token,
            brandCss,
            logoUrl,
          ),
        },
      ];
    }
    case "stores": {
      const price = new Intl.NumberFormat("en", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      const products = document.products.map(
        (product) =>
          `<li><strong>${esc(product.name)}</strong> — ${esc(price.format(product.price))}</li>`,
      );
      return [
        {
          path: base,
          html: pageShell(
            { title: object.name },
            `<h1>${esc(object.name)}</h1>${products.length ? `<ul>${products.join("")}</ul>` : ""}`,
            token,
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
            { title: object.name },
            `<h1>${esc(object.name)}</h1><p>This page is published at a generated address. Custom domains are coming later.</p>`,
            token,
            brandCss,
            logoUrl,
          ),
        },
      ];
  }
}
