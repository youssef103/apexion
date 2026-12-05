import {
  captureSlidePath,
  type CaptureDocument,
} from "../../../../packages/shared/src/sites-capture-journey.ts";
import {
  CAPTURE_COPY_EN,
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

const CAPTURE_CSS = `
.sc-capture{max-width:680px;margin:0 auto;color:#18181b}
.sc-capture .sc-progress{margin:0 0 18px;font-size:.875rem;color:#52525b}
.sc-capture h2{margin:0 0 20px;font-size:1.35rem;line-height:1.2;letter-spacing:normal}
.sc-capture label{display:block;margin:0 0 16px;font-size:.9rem;font-weight:600;color:#27272a}
.sc-capture input,.sc-capture select,.sc-capture textarea{display:block;box-sizing:border-box;width:100%;margin-top:7px;padding:11px 13px;border:1px solid #d4d4d8;border-radius:12px;background:#fff;color:inherit;font:inherit;outline:none}
.sc-capture input:focus,.sc-capture select:focus,.sc-capture textarea:focus{border-color:#18181b;box-shadow:0 0 0 3px rgb(24 24 27 / .12)}
.sc-capture .sc-check{display:flex;align-items:center;gap:10px}
.sc-capture .sc-check input{width:auto;margin:0}
.sc-capture .sc-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
.sc-capture button{min-height:42px;border:1px solid #18181b;border-radius:12px;padding:10px 18px;background:#18181b;color:#fff;font:inherit;font-weight:600;cursor:pointer}
.sc-capture button.sc-back{background:#fff;color:#18181b}
.sc-capture button:disabled{opacity:.6;cursor:default}
.sc-capture .sc-status{margin-top:16px;font-size:.9rem;color:#b42318}
.sc-capture .sc-result{margin-top:18px;padding:20px;border:1px solid #d4d4d8;border-radius:16px;background:#fafafa}
.sc-capture .sc-result p{margin:0 0 10px;max-width:65ch;color:#3f3f46}
.sc-capture [hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){.sc-capture button{transition:none}}
`;

function renderField(
  field: CaptureRuntimeField & {
    placeholder: string;
    options: readonly string[];
    alignment: "left" | "center" | "right";
    width: number;
  },
  copy: CaptureCopy,
): string {
  const name = esc(field.id);
  const label = esc(field.label);
  const required = field.required ? " required" : "";
  const width = Number.isFinite(field.width)
    ? Math.max(10, Math.min(100, Math.round(field.width)))
    : 100;
  const alignment = ["left", "center", "right"].includes(field.alignment)
    ? field.alignment
    : "left";

  if (field.hidden) {
    return `<input type="hidden" name="${name}" data-query-key="${esc(field.queryKey)}">`;
  }

  const style = ` style="max-width:${width}%;text-align:${alignment}"`;
  const placeholder = esc(field.placeholder);
  let control: string;
  switch (field.type) {
    case "textarea":
      control = `<textarea name="${name}" placeholder="${placeholder}"${required}></textarea>`;
      break;
    case "select":
      control = `<select name="${name}"${required}><option value="">${esc(copy.choose)}</option>${field.options
        .map((option) => `<option value="${esc(option)}">${esc(option)}</option>`)
        .join("")}</select>`;
      break;
    case "checkbox":
      return `<label class="sc-check"${style}><span>${label}</span><input type="checkbox" name="${name}" value="true"${required}></label>`;
    case "number":
      control = `<input type="number" name="${name}" placeholder="${placeholder}"${required}>`;
      break;
    case "date":
      control = `<input type="date" name="${name}"${required}>`;
      break;
    case "email":
    case "phone":
    case "text": {
      const type =
        field.type === "email" || field.validation === "email"
          ? "email"
          : field.type === "phone" || field.validation === "phone"
            ? "tel"
            : "text";
      control = `<input type="${type}" name="${name}" placeholder="${placeholder}"${required}>`;
      break;
    }
  }
  return `<div class="sc-field"${style}><label>${label}${control}</label></div>`;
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
}: {
  id: string;
  document: CaptureDocument;
  token?: string;
}): string {
  const copy = CAPTURE_COPY_EN;
  const rootId = `sc-capture-${id}`;
  const fieldById = new Map(document.fields.map((field) => [field.id, field]));
  const hasAssignments = document.slides.some(
    (slide) => slide.fieldIds.length > 0,
  );
  const slideFieldIds = document.slides.map((slide, index) => {
    const assigned = hasAssignments
      ? slide.fieldIds.filter((fieldId) => fieldById.has(fieldId))
      : index === 0
        ? document.fields.map((field) => field.id)
        : [];
    const queryFields =
      index === 0
        ? document.fields.filter((field) => field.hidden).map((field) => field.id)
        : [];
    return [...new Set([...assigned, ...queryFields])];
  });
  const path = captureSlidePath(document.slides)
    .map((slideId) => document.slides.findIndex((slide) => slide.id === slideId))
    .filter((index) => index >= 0);
  const finalSlide = document.slides[path[path.length - 1] ?? -1];
  const finalMessage = finalSlide?.submitMessage || copy.confirmationTitle;

  const slidesHtml = document.slides
    .map((slide, index) => {
      const fields = slideFieldIds[index]!
        .map((fieldId) => fieldById.get(fieldId))
        .filter(
          (field): field is NonNullable<typeof field> => field !== undefined,
        )
        .map((field) => renderField(field, copy))
        .join("\n");
      return `<div class="sc-slide" data-slide-id="${esc(slide.id)}"${index === 0 ? "" : " hidden"}><h2>${esc(slide.title)}</h2>${fields || `<p>${esc(copy.noFields)}</p>`}</div>`;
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
    fields: document.fields.map(
      (field): CaptureRuntimeField => ({
        id: field.id,
        type: field.type,
        label: field.label,
        required: field.required,
         hidden: field.hidden,
         validation: field.validation,
         queryKey: field.queryKey,
      }),
    ),
    tiers: document.kind === "quizzes" ? [...document.tiers] : [],
    finalMessage,
    copy,
  };

  const body = document.slides.length
    ? `<form class="sc-form"><div class="sc-slides">${slidesHtml}</div><div class="sc-actions"><button class="sc-back" type="button" hidden>${esc(copy.back)}</button><button class="sc-next" type="button">${esc(copy.next)}</button><button class="sc-submit" type="submit" hidden>${esc(copy.submit)}</button></div></form>`
    : `<p>${esc(copy.noSlides)}</p><form class="sc-form" hidden></form><div class="sc-actions" hidden><button class="sc-back" type="button"></button><button class="sc-next" type="button"></button><button class="sc-submit" type="submit"></button></div>`;

  return `<section class="sc-capture" id="${esc(rootId)}" data-capture-id="${esc(id)}"><div class="sc-progress" aria-live="polite"></div>${body}<div class="rc-status sc-status" role="status" aria-live="polite"></div><div class="sc-result" hidden></div></section><style>${CAPTURE_CSS}</style><script nonce="__SC_NONCE__">
${captureRuntimeScript(runtime)}
</script>`;
}
