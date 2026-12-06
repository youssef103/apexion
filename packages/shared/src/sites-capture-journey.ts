import { CONTACT_MERGE_KEYS, parseMergeTokens } from "./merge-fields.ts";
import type {
  QuizTier,
  SiteDocument,
  SiteField,
  SiteSlide,
} from "./schemas/sites.ts";
import {
  CAPTURE_CONTACT_TARGETS,
  captureCrmFieldSchema,
  validateSiteAnswers,
} from "./schemas/sites.ts";

/** The three Sites kinds that use the slide-and-field builder. */
export type CaptureDocument = Extract<
  SiteDocument,
  { kind: "forms" | "surveys" | "quizzes" }
>;

export type CaptureAnswer = string | number | boolean | null;
export type CaptureAnswers = Record<string, CaptureAnswer>;

type JumpSlide = Pick<SiteSlide, "id" | "jumpTo">;

/**
 * A slide's jump is an unconditional forward move to a named slide. A missing,
 * self or backward target falls back to the normal next slide so a published
 * page can never loop or strand a visitor.
 */
export function resolveCaptureJump(
  slides: readonly JumpSlide[],
  index: number,
): number | null {
  const current = slides[index];
  if (!current || !current.jumpTo) return null;
  const target = slides.findIndex((slide) => slide.id === current.jumpTo);
  return target > index ? target : null;
}

export function captureJumpIssue(
  slides: readonly JumpSlide[],
  index: number,
): "missing" | "notForward" | null {
  const current = slides[index];
  if (!current?.jumpTo) return null;
  const target = slides.findIndex((slide) => slide.id === current.jumpTo);
  if (target === -1) return "missing";
  if (target <= index) return "notForward";
  return null;
}

/** Owner edits use this so an invalid jump is stored as a cleared jump. */
export function updateCaptureJump(
  slides: readonly SiteSlide[],
  slideId: string,
  targetId: string | null,
): SiteSlide[] {
  const index = slides.findIndex((slide) => slide.id === slideId);
  if (index < 0) return [...slides];
  const target = targetId ? slides.findIndex((slide) => slide.id === targetId) : -1;
  const jumpTo = target > index ? targetId : null;
  return slides.map((slide) =>
    slide.id === slideId ? { ...slide, jumpTo } : slide,
  );
}

/** Ordered slide ids a visitor sees, from the first slide to the final one. */
export function captureSlidePath(slides: readonly JumpSlide[]): string[] {
  const path: string[] = [];
  const seen = new Set<number>();
  let index = 0;
  while (index >= 0 && index < slides.length && !seen.has(index)) {
    seen.add(index);
    path.push(slides[index]!.id);
    const jump = resolveCaptureJump(slides, index);
    index = jump === null ? index + 1 : jump;
  }
  return path;
}

/**
 * Only fields on the path are authoritative. Documents created before slides
 * had field assignments still use every field; hidden query fields travel on
 * the first slide of every path.
 */
export function captureFieldsOnPath(document: CaptureDocument): SiteField[] {
  const onPath = new Set(captureSlidePath(document.slides));
  const assigned = document.slides.some((slide) => slide.fieldIds.length > 0);
  const ids = new Set<string>();
  for (const slide of document.slides) {
    if (!onPath.has(slide.id)) continue;
    for (const id of slide.fieldIds) ids.add(id);
  }
  if (!assigned) {
    for (const field of document.fields) ids.add(field.id);
  }
  for (const field of document.fields) {
    if (field.hidden) ids.add(field.id);
  }
  return document.fields.filter((field) => ids.has(field.id));
}

export function validateCaptureJourney(
  document: CaptureDocument,
  input: CaptureAnswers,
): ReturnType<typeof validateSiteAnswers> {
  return validateSiteAnswers(captureFieldsOnPath(document), input);
}

/** The slide a visitor finishes on: the last slide of their path. */
export function captureFinalSlide(
  document: CaptureDocument,
): SiteSlide | undefined {
  const path = captureSlidePath(document.slides);
  const finalId = path[path.length - 1];
  return document.slides.find((slide) => slide.id === finalId);
}

export const DEFAULT_CAPTURE_SUBMIT_MESSAGE = "Thanks for your response.";

/**
 * The confirmation message the submit endpoint returns. It is the message of
 * the final slide on the visitor's path, matching the published runtime.
 */
export function captureSubmitMessage(document: CaptureDocument): string {
  return (
    captureFinalSlide(document)?.submitMessage ||
    DEFAULT_CAPTURE_SUBMIT_MESSAGE
  );
}

/**
 * Mirrors the public submit handler: only numeric and dropdown answers carry
 * points. Kept here so the preview and the stored submission use the same set.
 */
export function captureScoredAnswers(
  document: CaptureDocument,
  data: CaptureAnswers,
): CaptureAnswers {
  const scored: CaptureAnswers = {};
  for (const field of document.fields) {
    if (field.type !== "number" && field.type !== "select") continue;
    const answer = data[field.id];
    if (answer !== undefined && answer !== null && answer !== "") {
      scored[field.id] = answer;
    }
  }
  return scored;
}

/**
 * Self-contained on purpose: the standalone snapshot script embeds this exact
 * function with `toString()`, so preview and server scoring cannot drift.
 */
export function scoreCaptureJourney(
  answers: CaptureAnswers,
  fields: readonly Pick<SiteField, "id" | "type">[],
  tiers: readonly QuizTier[],
): { score: number; label: string | null; message: string } {
  let score = 0;
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index]!;
    if (field.type !== "number" && field.type !== "select") continue;
    const value = answers[field.id];
    if (typeof value === "number" && Number.isFinite(value)) score += value;
    else if (typeof value === "string" && /^\d+$/.test(value)) {
      score += Number(value);
    }
  }
  score = Math.round(Math.max(0, Math.min(100, score)));
  const tier = tiers.find((item) => score >= item.min && score <= item.max);
  return { score, label: tier?.label ?? null, message: tier?.message ?? "" };
}

export function scoreCaptureDocument(
  document: CaptureDocument,
  data: CaptureAnswers,
): { score: number | null; label: string | null; message: string } {
  if (document.kind !== "quizzes" || document.tiers.length === 0) {
    return { score: null, label: null, message: "" };
  }
  const scored = scoreCaptureJourney(data, document.fields, document.tiers);
  return { score: scored.score, label: scored.label, message: scored.message };
}

// ---------------------------------------------------------------------------
// Merge tokens and CRM field mapping
//
// A capture text may hold `{{contact.first_name | there}}`,
// `{{custom_fields.<slug>}}` and `{{custom_values.<key>}}`. A visitor is not a
// CRM contact yet, so on a public page:
// - `custom_values.*` come from the workspace (owner data, resolved when the
//   page is published and again by the submit endpoint);
// - `contact.*` and `custom_fields.*` come only from the submitter's own
//   answers, through the field's `crmField` mapping. Never from any contact
//   record. A missing value becomes the token's fallback, else nothing.
// Resolved text is always shown as text (never parsed as HTML or as tokens).

/** A resolved-or-pending piece of text: a literal, or `[tokenId, fallback]`. */
export type CaptureTextPart = string | readonly [string, string | null];

/** Longest mapped answer used inside a message. */
export const CAPTURE_MERGE_VALUE_MAX = 200;

/** A custom value cannot smuggle `{{` into a later token pass. */
function neutralizeBraces(value: string): string {
  return value.replace(/\{\{/g, "{\u200b{");
}

function cleanValue(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Replaces only `{{custom_values.*}}` tokens (a missing value becomes its
 * fallback, else nothing). Contact tokens stay for the submitter's answers.
 */
export function injectCaptureCustomValues(
  text: string,
  customValues: Readonly<Record<string, string>>,
): string {
  if (!text.includes("{{")) return text;
  let out = "";
  let last = 0;
  for (const token of parseMergeTokens(text)) {
    if (token.namespace !== "custom_values") continue;
    const value = Object.hasOwn(customValues, token.key)
      ? cleanValue(customValues[token.key])
      : "";
    out += text.slice(last, token.start);
    out += neutralizeBraces(value || token.fallback || "");
    last = token.end;
  }
  return out + text.slice(last);
}

/**
 * Splits text into literals and pending tokens. Every `custom_values` token is
 * resolved now; `contact.*` and `custom_fields.*` tokens wait for the
 * submitter's answers. A token that names nothing (a typo, another namespace)
 * becomes its fallback or nothing: visitors never see raw braces.
 */
export function compileCaptureText(
  text: string,
  customValues: Readonly<Record<string, string>> = {},
): CaptureTextPart[] {
  const parts: CaptureTextPart[] = [];
  const push = (part: CaptureTextPart) => {
    const previous = parts[parts.length - 1];
    if (typeof part === "string") {
      if (part === "") return;
      if (typeof previous === "string") {
        parts[parts.length - 1] = previous + part;
        return;
      }
    }
    parts.push(part);
  };
  let last = 0;
  for (const token of parseMergeTokens(text)) {
    push(text.slice(last, token.start));
    last = token.end;
    if (token.namespace === "custom_values") {
      const value = Object.hasOwn(customValues, token.key)
        ? cleanValue(customValues[token.key])
        : "";
      push(neutralizeBraces(value || token.fallback || ""));
    } else if (token.namespace === "contact") {
      const key = token.key.toLowerCase();
      push(
        (CONTACT_MERGE_KEYS as readonly string[]).includes(key)
          ? [`contact.${key}`, token.fallback]
          : (token.fallback ?? ""),
      );
    } else if (token.namespace === "custom_fields") {
      push([token.id, token.fallback]);
    } else {
      push(token.fallback ?? "");
    }
  }
  push(text.slice(last));
  return parts;
}

/**
 * Self-contained on purpose: the published page embeds this exact function
 * with `toString()`. The output is plain text; the page only ever assigns it
 * with `textContent`.
 */
export function fillCaptureParts(
  parts: readonly (string | readonly [string, string | null])[],
  values: Readonly<Record<string, string>>,
): string {
  let out = "";
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    if (typeof part === "string") {
      out += part;
      continue;
    }
    const value = Object.prototype.hasOwnProperty.call(values, part[0])
      ? values[part[0]]
      : "";
    out += value ? value : part[1] || "";
  }
  return out;
}

/** Text with every token resolved: `values` holds the submitter's answers. */
export function resolveCaptureText(
  text: string,
  customValues: Readonly<Record<string, string>> = {},
  values: Readonly<Record<string, string>> = {},
): string {
  return fillCaptureParts(compileCaptureText(text, customValues), values);
}

/**
 * Self-contained (embedded in the published page with `toString()`): the
 * mapped answers of one submission as `{ "contact.email": "a@b.co" }`. The
 * first field (in document order) with a usable answer wins a target.
 * `accept` lets the server reject values a target cannot hold. Full name,
 * first name and last name fill in for each other.
 */
export function captureMergeValues(
  answers: Readonly<Record<string, unknown>>,
  fields: readonly { id: string; crm?: string | null; hidden?: boolean }[],
  accept?: ((target: string, value: string) => boolean) | null,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index]!;
    if (field.hidden) continue;
    const target = field.crm;
    if (!target || Object.prototype.hasOwnProperty.call(values, target)) {
      continue;
    }
    const raw = answers[field.id];
    if (raw === null || raw === undefined || typeof raw === "boolean") continue;
    const text = String(raw)
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    if (!text) continue;
    if (accept && !accept(target, text)) continue;
    values[target] = text;
  }
  const first = values["contact.first_name"];
  const last = values["contact.last_name"];
  const full = values["contact.full_name"];
  if (full && !first) {
    const words = full.split(" ");
    values["contact.first_name"] = words[0]!;
    if (words.length > 1 && !last) {
      values["contact.last_name"] = words.slice(1).join(" ");
    }
  } else if (!full && first) {
    values["contact.full_name"] = (first + " " + (last || "")).trim();
  }
  return values;
}

export type CaptureCustomFieldInfo = {
  slug: string;
  type?: string;
  options?: readonly string[] | null;
  archivedAt?: string | null;
};

function activeCustomField(
  slug: string,
  customFields: readonly CaptureCustomFieldInfo[],
): CaptureCustomFieldInfo | undefined {
  return customFields.find((field) => field.slug === slug && !field.archivedAt);
}

/** True when the mapping names a real CRM target of this workspace. */
export function captureTargetExists(
  target: string,
  customFields: readonly CaptureCustomFieldInfo[],
): boolean {
  if (!captureCrmFieldSchema.safeParse(target).success) return false;
  if (target.startsWith("contact.")) {
    return (CAPTURE_CONTACT_TARGETS as readonly string[]).includes(
      target.slice("contact.".length),
    );
  }
  return Boolean(
    activeCustomField(target.slice("custom_fields.".length), customFields),
  );
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Whether one answer is a value the target can hold. */
export function captureTargetAccepts(
  target: string,
  value: string,
  customFields: readonly CaptureCustomFieldInfo[],
): boolean {
  if (!captureTargetExists(target, customFields)) return false;
  if (target === "contact.email") {
    return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }
  if (target === "contact.phone") {
    return (
      /^\+?[\d(). -]+$/.test(value) && value.replace(/\D/g, "").length >= 3
    );
  }
  if (target === "contact.date_of_birth") return isIsoDate(value);
  if (target.startsWith("contact.")) {
    return value.length <= (target === "contact.time_zone" ? 64 : 120);
  }
  const field = activeCustomField(
    target.slice("custom_fields.".length),
    customFields,
  )!;
  switch (field.type) {
    case "number":
      return Number.isFinite(Number(value));
    case "date":
      return isIsoDate(value);
    case "select":
      return Boolean(field.options?.includes(value));
    default:
      return value.length <= 1000;
  }
}

/** The submitter's own answers, keyed by CRM target, checked against the CRM. */
export function captureMappedValues(
  document: CaptureDocument,
  answers: Readonly<Record<string, unknown>>,
  customFields: readonly CaptureCustomFieldInfo[],
): Record<string, string> {
  return captureMergeValues(
    answers,
    document.fields.map((field) => ({
      id: field.id,
      crm: field.crmField,
      hidden: field.hidden,
    })),
    (target, value) => captureTargetAccepts(target, value, customFields),
  );
}

/** Which answer types suit a target. Used by the editor to warn on a bad pair. */
export function captureFieldFitsTarget(
  fieldType: SiteField["type"],
  target: string,
  customFields: readonly CaptureCustomFieldInfo[],
): boolean {
  switch (target) {
    case "contact.email":
      return fieldType === "email" || fieldType === "text";
    case "contact.phone":
      return fieldType === "phone" || fieldType === "text";
    case "contact.date_of_birth":
      return fieldType === "date";
    case "contact.first_name":
    case "contact.last_name":
    case "contact.full_name":
      return fieldType === "text" || fieldType === "select";
    case "contact.company":
    case "contact.job_title":
    case "contact.time_zone":
      return (
        fieldType === "text" ||
        fieldType === "textarea" ||
        fieldType === "select"
      );
  }
  const type = target.startsWith("custom_fields.")
    ? activeCustomField(target.slice("custom_fields.".length), customFields)
        ?.type
    : undefined;
  if (fieldType === "checkbox") return false;
  switch (type) {
    case "number":
      return fieldType === "number" || fieldType === "text";
    case "date":
      return fieldType === "date" || fieldType === "text";
    case "select":
      return fieldType === "select" || fieldType === "text";
    default:
      return true;
  }
}

/**
 * The submit message with tokens resolved from the workspace values and the
 * submitter's own validated answers. Plain text.
 */
export function captureResolvedSubmitMessage(
  document: CaptureDocument,
  customValues: Readonly<Record<string, string>>,
  mapped: Readonly<Record<string, string>>,
): string {
  return resolveCaptureText(
    captureSubmitMessage(document),
    customValues,
    mapped,
  );
}

/** Every owner-written text of a capture document that may hold tokens. */
export function mapCaptureTexts<T extends CaptureDocument>(
  document: T,
  map: (text: string) => string,
): T {
  return {
    ...document,
    fields: document.fields.map((field) => ({
      ...field,
      label: map(field.label),
      ...(field.helpText !== undefined ? { helpText: map(field.helpText) } : {}),
    })),
    slides: document.slides.map((slide) => ({
      ...slide,
      title: map(slide.title),
      submitMessage: map(slide.submitMessage),
      ...(slide.description !== undefined
        ? { description: map(slide.description) }
        : {}),
    })),
    ...(document.kind === "quizzes"
      ? {
          tiers: document.tiers.map((tier) => ({
            ...tier,
            message: map(tier.message),
          })),
        }
      : {}),
  };
}

/** Publish-time step: resolves workspace custom values, keeps contact tokens. */
export function injectCaptureDocumentCustomValues<T extends CaptureDocument>(
  document: T,
  customValues: Readonly<Record<string, string>>,
): T {
  return mapCaptureTexts(document, (text) =>
    injectCaptureCustomValues(text, customValues),
  );
}

/** True when any owner text holds a `custom_values` token. */
export function captureUsesCustomValues(document: CaptureDocument): boolean {
  let found = false;
  mapCaptureTexts(document, (text) => {
    if (
      !found &&
      parseMergeTokens(text).some((token) => token.namespace === "custom_values")
    ) {
      found = true;
    }
    return text;
  });
  return found;
}
