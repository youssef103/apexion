import {
  captureSlidePath,
  compileCaptureText,
  resolveCaptureText,
  type CaptureDocument,
} from "@systemcraft/shared";
import {
  captureCopyFor,
  captureDirection,
  type CaptureCopy,
} from "./capture-copy.ts";
import {
  captureRuntimeScript,
  type CaptureRuntimeConfig,
  type CaptureRuntimeField,
} from "./capture-runtime.ts";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Browsers cap a text control well before the 4000 character server limit. */
const TEXT_MAX = 1000;
const TEXTAREA_MAX = 4000;

const CAPTURE_CSS = `
.sc-capture{max-width:680px;margin:0 auto;color:#18181b}
.sc-capture .sc-progress{margin:0 0 18px;font-size:.875rem;color:#52525b}
.sc-capture .sc-bar{height:4px;margin-top:8px;border-radius:2px;background:#e4e4e7;overflow:hidden}
.sc-capture .sc-bar span{display:block;height:100%;background:#18181b;transform-origin:left center;transform:scaleX(0)}
.sc-capture[dir=rtl] .sc-bar span{transform-origin:right center}
.sc-capture h2{margin:0 0 20px;font-size:1.35rem;line-height:1.2;letter-spacing:normal}
.sc-capture h2:focus{outline:none}
.sc-capture .sc-desc{margin:-8px 0 18px;color:#52525b;line-height:1.5;white-space:pre-line}
.sc-capture .sc-help{margin:4px 0 0;font-size:.85rem;color:#52525b;white-space:pre-line}
.sc-capture .sc-check .sc-help{flex-basis:100%}
.sc-capture .sc-fields{display:flex;flex-wrap:wrap;margin-inline:-8px}
.sc-capture .sc-field{box-sizing:border-box;width:var(--sc-w,100%);min-width:0;padding-inline:8px;margin:0 0 16px}
.sc-capture label{display:block;font-size:.9rem;font-weight:600;color:#27272a}
.sc-capture .sc-req{margin-inline-start:3px;color:#b42318}
.sc-capture input,.sc-capture select,.sc-capture textarea{display:block;box-sizing:border-box;width:100%;margin-top:7px;padding:11px 13px;border:1px solid #a1a1aa;border-radius:12px;background:#fff;color:inherit;font:inherit;outline:2px solid transparent}
.sc-capture textarea{min-height:104px;resize:vertical}
.sc-capture input::placeholder,.sc-capture textarea::placeholder{color:#71717a}
.sc-capture input:focus,.sc-capture select:focus,.sc-capture textarea:focus{border-color:#18181b;box-shadow:0 0 0 3px rgb(24 24 27 / .16)}
.sc-capture [aria-invalid=true]{border-color:#b42318}
.sc-capture .sc-check{display:flex;flex-wrap:wrap;align-items:center;gap:0 10px}
.sc-capture .sc-check input{width:20px;height:20px;margin:0;accent-color:#18181b}
.sc-capture .sc-check .sc-error{flex-basis:100%}
.sc-capture .sc-error{margin:6px 0 0;font-size:.85rem;color:#b42318}
.sc-capture .sc-hp{position:absolute;inset-inline-start:-10000px;width:1px;height:1px;overflow:hidden}
.sc-capture .sc-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
.sc-capture button{min-height:44px;border:1px solid #18181b;border-radius:12px;padding:10px 18px;background:#18181b;color:#fff;font:inherit;font-weight:600;cursor:pointer}
.sc-capture button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.sc-capture button.sc-back{background:#fff;color:#18181b}
.sc-capture button:disabled{opacity:.6;cursor:default}
.sc-capture .sc-status{margin-top:16px;font-size:.9rem;color:#3f3f46}
.sc-capture .sc-alert{margin-top:16px;font-size:.9rem;font-weight:600;color:#b42318}
.sc-capture .sc-result{margin-top:18px;padding:20px;border:1px solid #d4d4d8;border-radius:16px;background:#fafafa}
.sc-capture .sc-result h2{margin-top:0}
.sc-capture .sc-result h2:focus{outline:none}
.sc-capture .sc-result p{margin:0 0 10px;max-width:65ch;color:#3f3f46}
.sc-capture [hidden]{display:none!important}
@media (max-width:560px){.sc-capture .sc-field{width:100%}}
@media (forced-colors:active){.sc-capture input:focus,.sc-capture select:focus,.sc-capture textarea:focus{outline:2px solid Highlight}}
`;

type RenderableField = Omit<CaptureRuntimeField, "crm"> & {
  placeholder: string;
  options: readonly string[];
  alignment: "left" | "center" | "right";
  width: number;
  /** Already resolved help text, or empty. */
  help: string;
};

/** Options as the server compares them: non-empty and unique. */
export function captureSelectOptions(options: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const option of options) {
    if (!option || seen.has(option)) continue;
    seen.add(option);
    out.push(option);
  }
  return out;
}

export function captureControlId(rootId: string, fieldId: string): string {
  return `${rootId}-c-${fieldId}`;
}

function renderField(
  field: RenderableField,
  rootId: string,
  copy: CaptureCopy,
  text: (value: string) => string,
): string {
  const name = esc(field.id);
  if (field.hidden) {
    return `<input type="hidden" name="${name}" data-query-key="${esc(field.queryKey)}">`;
  }

  const controlId = captureControlId(rootId, field.id);
  const id = esc(controlId);
  const errId = `${id}-err`;
  const label = esc(text(field.label));
  const helpId = `${id}-help`;
  const help = field.help
    ? `<p class="sc-help" id="${helpId}">${esc(field.help)}</p>`
    : "";
  const marker = field.required
    ? `<span class="sc-req" aria-hidden="true">*</span>`
    : "";
  const required = field.required ? ` aria-required="true"` : "";
  const width = Number.isFinite(field.width)
    ? Math.max(10, Math.min(100, Math.round(field.width)))
    : 100;
  const alignment =
    field.alignment === "center"
      ? "center"
      : field.alignment === "right"
        ? "end"
        : "start";
  const style = ` style="--sc-w:${width}%;text-align:${alignment}"`;
  const placeholder = field.placeholder
    ? ` placeholder="${esc(field.placeholder)}"`
    : "";
  const common = ` id="${id}" name="${name}" data-fid="${name}" aria-describedby="${field.help ? `${helpId} ` : ""}${errId}"${required}`;
  const error = `<p class="sc-error" id="${errId}" hidden></p>`;

  if (field.type === "checkbox") {
    return `<div class="sc-field sc-check"${style}><input type="checkbox"${common} value="true"><label for="${id}">${label}${marker}</label>${help}${error}</div>`;
  }

  let control: string;
  switch (field.type) {
    case "textarea":
      control = `<textarea${common}${placeholder} rows="4" maxlength="${TEXTAREA_MAX}"></textarea>`;
      break;
    case "select":
      control = `<select${common}><option value="">${esc(copy.choose)}</option>${captureSelectOptions(
        field.options,
      )
        .map(
          (option) => `<option value="${esc(option)}">${esc(option)}</option>`,
        )
        .join("")}</select>`;
      break;
    case "number":
      control = `<input type="number"${common}${placeholder} inputmode="decimal" step="any">`;
      break;
    case "date":
      control = `<input type="date"${common}>`;
      break;
    case "email":
    case "phone":
    case "text": {
      const kind =
        field.type === "email" || field.validation === "email"
          ? "email"
          : field.type === "phone" || field.validation === "phone"
            ? "tel"
            : "text";
      const extra =
        kind === "email"
          ? ` autocomplete="email" inputmode="email"`
          : kind === "tel"
            ? ` autocomplete="tel" inputmode="tel"`
            : "";
      control = `<input type="${kind}"${common}${placeholder}${extra} maxlength="${TEXT_MAX}">`;
      break;
    }
  }
  return `<div class="sc-field"${style}><label for="${id}">${label}${marker}</label>${help}${control}${error}</div>`;
}

/**
 * Renders one self-contained capture page. Owner document text is escaped in
 * markup and JSON-escaped in the inline script; no owner HTML is rendered and
 * the only network call (when a token exists) is the existing submit endpoint.
 */
export function renderCapture({
  id,
  document,
  token,
  locale,
  customValues,
}: {
  id: string;
  document: CaptureDocument;
  token?: string;
  locale?: string;
  /**
   * Workspace custom values by key, for `{{custom_values.<key>}}`. Contact
   * tokens never resolve here: the page only knows the submitter's own
   * answers, and the runtime fills the messages from them.
   */
  customValues?: Readonly<Record<string, string>>;
}): string {
  const values = customValues ?? {};
  // Static copy: custom values in, contact tokens to their fallback.
  const text = (value: string) => resolveCaptureText(value, values);
  const copy = captureCopyFor(locale);
  const dir = captureDirection(locale);
  const rootId = `sc-capture-${id}`;
  const fieldById = new Map(document.fields.map((field) => [field.id, field]));
  const hasAssignments = document.slides.some(
    (slide) => slide.fieldIds.length > 0,
  );
  const pathIds = captureSlidePath(document.slides);
  const onPath = new Set(pathIds);
  const placed = new Set<string>();
  const slideFieldIds = document.slides.map((slide, index) => {
    const assigned = hasAssignments
      ? onPath.has(slide.id)
        ? slide.fieldIds.filter((fieldId) => fieldById.has(fieldId))
        : []
      : index === 0
        ? document.fields.map((field) => field.id)
        : [];
    const queryFields =
      index === 0
        ? document.fields
            .filter((field) => field.hidden)
            .map((field) => field.id)
        : [];
    // A field renders once, on the first visited slide that lists it: duplicate
    // controls would share one name and one element id.
    const unique = [...new Set([...assigned, ...queryFields])].filter(
      (fieldId) => {
        if (placed.has(fieldId)) return false;
        placed.add(fieldId);
        return true;
      },
    );
    return unique;
  });
  const path = pathIds
    .map((slideId) =>
      document.slides.findIndex((slide) => slide.id === slideId),
    )
    .filter((index) => index >= 0);
  const finalSlide = document.slides[path[path.length - 1] ?? -1];
  const finalMessage = compileCaptureText(finalSlide?.submitMessage || "", values);

  const slidesHtml = document.slides
    .map((slide, index) => {
      const fields = slideFieldIds[index]!
        .map((fieldId) => fieldById.get(fieldId))
        .filter(
          (field): field is NonNullable<typeof field> => field !== undefined,
        )
        .map((field) => ({
          ...field,
          help: field.helpText ? text(field.helpText).trim() : "",
        }));
      const hiddenHtml = fields
        .filter((field) => field.hidden)
        .map((field) => renderField(field, rootId, copy, text))
        .join("");
      const visibleHtml = fields
        .filter((field) => !field.hidden)
        .map((field) => renderField(field, rootId, copy, text))
        .join("\n");
      const titleId = `${rootId}-t${index}`;
      return `<div class="sc-slide" data-slide-id="${esc(slide.id)}" role="group" aria-labelledby="${esc(titleId)}"${index === 0 ? "" : " hidden"}><h2 id="${esc(titleId)}" tabindex="-1">${esc(text(slide.title))}</h2>${
        slide.description && text(slide.description).trim()
          ? `<p class="sc-desc">${esc(text(slide.description).trim())}</p>`
          : ""
      }${hiddenHtml}${
        visibleHtml
          ? `<div class="sc-fields">${visibleHtml}</div>`
          : hiddenHtml
            ? ""
            : `<p>${esc(copy.noFields)}</p>`
      }</div>`;
    })
    .join("\n");

  const runtime: CaptureRuntimeConfig = {
    rootId,
    token: token && token.length > 0 ? token : null,
    kind: document.kind,
    path,
    slides: document.slides.map((slide) => ({
      id: slide.id,
      fieldIds: slide.fieldIds,
    })),
    slideFieldIds,
    fields: document.fields.map((field): CaptureRuntimeField => ({
      id: field.id,
      type: field.type,
      label: text(field.label),
      required: field.required,
      hidden: field.hidden,
      validation: field.validation,
      queryKey: field.queryKey,
      crm: field.crmField ?? null,
    })),
    tiers:
      document.kind === "quizzes"
        ? document.tiers.map((tier) => ({ ...tier, message: "" }))
        : [],
    tierMessages:
      document.kind === "quizzes"
        ? document.tiers.map((tier) => compileCaptureText(tier.message, values))
        : [],
    finalMessage,
    copy,
  };

  const honeypot = `<div class="sc-hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off" data-hp></label></div>`;
  const body = document.slides.length
    ? `<form class="sc-form" novalidate><div class="sc-slides">${slidesHtml}</div>${honeypot}<div class="sc-actions"><button class="sc-back" type="button" hidden>${esc(copy.back)}</button><button class="sc-next" type="button">${esc(copy.next)}</button><button class="sc-submit" type="submit" hidden>${esc(copy.submit)}</button></div></form>`
    : `<p>${esc(copy.noSlides)}</p><form class="sc-form" hidden></form><div class="sc-actions" hidden><button class="sc-back" type="button"></button><button class="sc-next" type="button"></button><button class="sc-submit" type="submit"></button></div>`;

  return `<section class="sc-capture" id="${esc(rootId)}" data-capture-id="${esc(id)}" dir="${dir}"${locale === "ar" ? ' lang="ar"' : ""}><div class="sc-progress"><span class="sc-progress-text" aria-live="polite"></span><div class="sc-bar" aria-hidden="true"><span></span></div></div>${body}<div class="rc-status sc-status" role="status" aria-live="polite"></div><div class="sc-alert" role="alert"></div><div class="sc-result" hidden></div></section><style>${CAPTURE_CSS}</style><script nonce="__SC_NONCE__">
${captureRuntimeScript(runtime)}
</script>`;
}
