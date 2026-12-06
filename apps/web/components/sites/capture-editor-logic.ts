import type { QuizTier, SiteField, SiteSlide } from "@systemcraft/shared";
import {
  parseMergeTokens,
  validateMergeTokens,
  type ContactMergeKey,
  type MergeCatalogGroup,
  type MergeCustomField,
  type MergeNamespace,
} from "@systemcraft/shared";
import { CAPTURE_CONTACT_TARGETS } from "@systemcraft/shared";
import {
  captureFieldFitsTarget,
  captureJumpIssue,
  captureSlidePath,
  captureTargetExists,
  updateCaptureJump,
  type CaptureDocument,
} from "@systemcraft/shared";

export type { CaptureDocument };

export const CAPTURE_FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "textarea",
  "select",
  "checkbox",
  "number",
  "date",
] as const satisfies readonly SiteField["type"][];

export const CAPTURE_WIDTH_PRESETS = [25, 33, 50, 67, 75, 100] as const;

const QUERY_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/;

type IdFactory = () => string;

export function createCaptureField(
  id: string,
  type: SiteField["type"],
  label: string,
): SiteField {
  return {
    id,
    type,
    label,
    placeholder: "",
    shortLabel: "",
    queryKey: "",
    width: 100,
    required: false,
    hidden: false,
    options: [],
    alignment: "left",
    validation:
      type === "email" ? "email" : type === "phone" ? "phone" : "none",
  };
}

export function resolveCaptureFieldPreview(
  field: SiteField,
  resolve: (value: string) => string,
): SiteField {
  return {
    ...field,
    label: resolve(field.label),
    placeholder: resolve(field.placeholder ?? ""),
    shortLabel: resolve(field.shortLabel ?? ""),
    helpText: resolve(field.helpText ?? ""),
    options: field.options.map(resolve),
  };
}

/** Only free-text controls take an extra email/phone rule. */
export function supportsValidationRule(type: SiteField["type"]): boolean {
  return type === "text" || type === "textarea";
}

/** Applies a type change and keeps the dependent settings coherent. */
export function changeCaptureFieldType(
  field: SiteField,
  type: SiteField["type"],
): SiteField {
  let validation = field.validation;
  if (type === "email") validation = "email";
  else if (type === "phone") validation = "phone";
  else if (!supportsValidationRule(type)) validation = "none";
  else if (field.type === "email" || field.type === "phone")
    validation = "none";
  return {
    ...field,
    type,
    validation,
    options: type === "select" ? field.options : [],
    placeholder:
      type === "checkbox" || type === "date" || type === "select"
        ? ""
        : field.placeholder,
  };
}

/** Textarea text to stored options: trimmed, no blanks, no duplicates. */
export function parseOptionLines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const option = line.trim().slice(0, 120);
    if (!option || seen.has(option)) continue;
    seen.add(option);
    out.push(option);
    if (out.length >= 100) break;
  }
  return out;
}

export function sanitizeQueryKey(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80);
}

export function isValidQueryKey(value: string): boolean {
  return value === "" || QUERY_KEY_PATTERN.test(value);
}

export function clampWidth(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(10, Math.min(100, Math.round(value)));
}

// ---------------------------------------------------------------------------
// Slide and field assignment

export function hasSlideAssignments(document: CaptureDocument): boolean {
  return document.slides.some((slide) => slide.fieldIds.length > 0);
}

/**
 * Documents saved before slides had field assignments show every field on the
 * first slide. The first edit that touches assignments writes them out so the
 * published page and the editor keep agreeing.
 */
export function materializeAssignments(
  document: CaptureDocument,
): CaptureDocument {
  if (hasSlideAssignments(document) || document.slides.length === 0) {
    return document;
  }
  const [first, ...rest] = document.slides;
  return {
    ...document,
    slides: [
      { ...first!, fieldIds: document.fields.map((field) => field.id) },
      ...rest,
    ],
  };
}

/** Ordered fields a slide shows, exactly as the published page builds it. */
export function captureSlideFields(
  document: CaptureDocument,
  slideId: string | null,
): SiteField[] {
  const index = document.slides.findIndex((slide) => slide.id === slideId);
  if (index < 0) return [];
  const byId = new Map(document.fields.map((field) => [field.id, field]));
  const assigned = hasSlideAssignments(document);
  const ids: string[] = assigned
    ? document.slides[index]!.fieldIds.filter((id) => byId.has(id))
    : index === 0
      ? document.fields.map((field) => field.id)
      : [];
  if (index === 0) {
    for (const field of document.fields) {
      if (field.hidden) ids.push(field.id);
    }
  }
  return [...new Set(ids)].map((id) => byId.get(id)!);
}

export function slideIdOfField(
  document: CaptureDocument,
  fieldId: string,
): string | null {
  for (const slide of document.slides) {
    if (captureSlideFields(document, slide.id).some((f) => f.id === fieldId)) {
      return slide.id;
    }
  }
  return null;
}

export function updateCaptureField(
  document: CaptureDocument,
  field: SiteField,
): CaptureDocument {
  return {
    ...document,
    fields: document.fields.map((item) =>
      item.id === field.id ? field : item,
    ),
  };
}

export function addCaptureField(
  document: CaptureDocument,
  field: SiteField,
  slideId: string | null,
  makeSlide: () => SiteSlide,
): CaptureDocument {
  let next = document;
  if (next.slides.length === 0) {
    next = { ...next, slides: [makeSlide()] };
  }
  next = materializeAssignments(next);
  const target =
    next.slides.find((slide) => slide.id === slideId)?.id ?? next.slides[0]!.id;
  return {
    ...next,
    fields: [...next.fields, field],
    slides: next.slides.map((slide) =>
      slide.id === target
        ? { ...slide, fieldIds: [...slide.fieldIds, field.id] }
        : slide,
    ),
  } as CaptureDocument;
}

export function removeCaptureField(
  document: CaptureDocument,
  fieldId: string,
): CaptureDocument {
  return {
    ...document,
    fields: document.fields.filter((field) => field.id !== fieldId),
    slides: document.slides.map((slide) => ({
      ...slide,
      fieldIds: slide.fieldIds.filter((id) => id !== fieldId),
    })),
  } as CaptureDocument;
}

export function duplicateCaptureField(
  document: CaptureDocument,
  fieldId: string,
  newId: string,
  copyLabel: (label: string) => string,
): CaptureDocument {
  const source = document.fields.find((field) => field.id === fieldId);
  if (!source) return document;
  const base = materializeAssignments(document);
  const copy: SiteField = {
    ...source,
    id: newId,
    label: copyLabel(source.label).slice(0, 120),
    queryKey: "",
    options: [...source.options],
  };
  // A second field must not claim the same CRM target.
  delete copy.crmField;
  const at = base.fields.findIndex((field) => field.id === fieldId);
  const fields = [...base.fields];
  fields.splice(at + 1, 0, copy);
  return {
    ...base,
    fields,
    slides: base.slides.map((slide) => {
      const position = slide.fieldIds.indexOf(fieldId);
      if (position < 0) return slide;
      const ids = [...slide.fieldIds];
      ids.splice(position + 1, 0, newId);
      return { ...slide, fieldIds: ids };
    }),
  } as CaptureDocument;
}

/** Moves a field one place up or down inside the slide that shows it. */
export function moveCaptureField(
  document: CaptureDocument,
  fieldId: string,
  direction: -1 | 1,
): CaptureDocument {
  const base = materializeAssignments(document);
  const slide = base.slides.find((item) => item.fieldIds.includes(fieldId));
  if (!slide) return document;
  const from = slide.fieldIds.indexOf(fieldId);
  const to = from + direction;
  if (to < 0 || to >= slide.fieldIds.length) return document;
  const ids = [...slide.fieldIds];
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  const neighbor = slide.fieldIds[to]!;
  const fields = [...base.fields];
  const a = fields.findIndex((field) => field.id === fieldId);
  const b = fields.findIndex((field) => field.id === neighbor);
  if (a >= 0 && b >= 0) [fields[a], fields[b]] = [fields[b]!, fields[a]!];
  return {
    ...base,
    fields,
    slides: base.slides.map((item) =>
      item.id === slide.id ? { ...item, fieldIds: ids } : item,
    ),
  } as CaptureDocument;
}

export function moveCaptureFieldToSlide(
  document: CaptureDocument,
  fieldId: string,
  slideId: string,
): CaptureDocument {
  const base = materializeAssignments(document);
  if (!base.slides.some((slide) => slide.id === slideId)) return document;
  if (!base.fields.some((field) => field.id === fieldId)) return document;
  return {
    ...base,
    slides: base.slides.map((slide) => {
      const without = slide.fieldIds.filter((id) => id !== fieldId);
      return slide.id === slideId
        ? { ...slide, fieldIds: [...without, fieldId] }
        : { ...slide, fieldIds: without };
    }),
  } as CaptureDocument;
}

/** A jump that no longer points forward is stored as cleared. */
export function normalizeCaptureJumps(slides: SiteSlide[]): SiteSlide[] {
  let next = slides;
  for (const slide of slides) {
    if (slide.jumpTo) next = updateCaptureJump(next, slide.id, slide.jumpTo);
  }
  return next;
}

export function addCaptureSlide(
  document: CaptureDocument,
  slide: SiteSlide,
): CaptureDocument {
  return {
    ...document,
    slides: [...document.slides, slide],
  } as CaptureDocument;
}

export function updateCaptureSlide(
  document: CaptureDocument,
  slideId: string,
  patch: Partial<Pick<SiteSlide, "title" | "submitMessage" | "description">>,
): CaptureDocument {
  return {
    ...document,
    slides: document.slides.map((slide) =>
      slide.id === slideId ? { ...slide, ...patch } : slide,
    ),
  } as CaptureDocument;
}

export function setCaptureSlideJump(
  document: CaptureDocument,
  slideId: string,
  targetId: string | null,
): CaptureDocument {
  return {
    ...document,
    slides: updateCaptureJump(document.slides, slideId, targetId),
  } as CaptureDocument;
}

/**
 * Deleting a slide never orphans fields: they move to the previous slide (or
 * the next one when the first slide goes) and jumps into it are cleared.
 */
export function deleteCaptureSlide(
  document: CaptureDocument,
  slideId: string,
): CaptureDocument {
  if (document.slides.length <= 1) return document;
  const base = materializeAssignments(document);
  const index = base.slides.findIndex((slide) => slide.id === slideId);
  if (index < 0) return document;
  const doomed = base.slides[index]!;
  const heirId = (base.slides[index - 1] ?? base.slides[index + 1])!.id;
  const slides = base.slides
    .filter((slide) => slide.id !== slideId)
    .map((slide) => {
      const jumpTo = slide.jumpTo === slideId ? null : slide.jumpTo;
      return slide.id === heirId
        ? {
            ...slide,
            jumpTo,
            fieldIds: [
              ...slide.fieldIds,
              ...doomed.fieldIds.filter((id) => !slide.fieldIds.includes(id)),
            ],
          }
        : { ...slide, jumpTo };
    });
  return { ...base, slides: normalizeCaptureJumps(slides) } as CaptureDocument;
}

/** Duplicates a slide together with fresh copies of its visible fields. */
export function duplicateCaptureSlide(
  document: CaptureDocument,
  slideId: string,
  makeId: IdFactory,
  copyTitle: (title: string) => string,
): CaptureDocument {
  const base = materializeAssignments(document);
  const index = base.slides.findIndex((slide) => slide.id === slideId);
  if (index < 0) return document;
  const source = base.slides[index]!;
  const originals = captureSlideFields(base, slideId).filter(
    (field) => !field.hidden,
  );
  const copies = originals.map((field) => {
    const copy: SiteField = {
      ...field,
      id: makeId(),
      queryKey: "",
      options: [...field.options],
    };
    delete copy.crmField;
    return copy;
  });
  const copy: SiteSlide = {
    ...source,
    id: makeId(),
    title: copyTitle(source.title).slice(0, 120),
    fieldIds: copies.map((field) => field.id),
    jumpTo: null,
  };
  const slides = [...base.slides];
  slides.splice(index + 1, 0, copy);
  return {
    ...base,
    fields: [...base.fields, ...copies],
    slides: normalizeCaptureJumps(slides),
  } as CaptureDocument;
}

export function moveCaptureSlide(
  document: CaptureDocument,
  slideId: string,
  direction: -1 | 1,
): CaptureDocument {
  const from = document.slides.findIndex((slide) => slide.id === slideId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= document.slides.length) return document;
  const slides = [...document.slides];
  [slides[from], slides[to]] = [slides[to]!, slides[from]!];
  return {
    ...document,
    slides: normalizeCaptureJumps(slides),
  } as CaptureDocument;
}

// ---------------------------------------------------------------------------
// CRM field mapping and merge tokens

export type CaptureTargetOption = {
  /** `contact.email` or `custom_fields.<slug>`. */
  id: string;
  /** The standard contact key (labelled through i18n), else undefined. */
  labelKey?: ContactMergeKey;
  /** Readable label for custom fields (the field's own name). */
  label: string;
};

/** The CRM fields an answer can fill: contact fields and active custom fields. */
export function captureTargetOptions(
  groups: readonly MergeCatalogGroup[],
): CaptureTargetOption[] {
  const standard = CAPTURE_CONTACT_TARGETS.map(
    (key): CaptureTargetOption => ({
      id: `contact.${key}`,
      labelKey: key,
      label: key,
    }),
  );
  const custom = (groups.find((group) => group.id === "custom_fields")?.items ?? [])
    .map((item): CaptureTargetOption => ({
      id: `custom_fields.${item.key}`,
      label: item.label,
    }));
  return [...standard, ...custom];
}

/** Sets or clears the CRM field of an answer. */
export function setCaptureFieldTarget(
  field: SiteField,
  target: string | null,
): SiteField {
  const next: SiteField = { ...field };
  delete next.crmField;
  if (target) next.crmField = target;
  return next;
}

/** Every owner text that may hold merge tokens, with where it lives. */
export function captureTokenTexts(
  document: CaptureDocument,
): { text: string; fieldId?: string; slideId?: string }[] {
  const out: { text: string; fieldId?: string; slideId?: string }[] = [];
  for (const field of document.fields) {
    out.push({ text: field.label, fieldId: field.id });
    if (field.helpText) out.push({ text: field.helpText, fieldId: field.id });
  }
  for (const slide of document.slides) {
    out.push({ text: slide.title, slideId: slide.id });
    if (slide.description) out.push({ text: slide.description, slideId: slide.id });
    out.push({ text: slide.submitMessage, slideId: slide.id });
  }
  if (document.kind === "quizzes") {
    for (const tier of document.tiers) out.push({ text: tier.message });
  }
  return out;
}

export type CaptureMergeCatalog = {
  groups: readonly MergeCatalogGroup[];
  customFields: readonly MergeCustomField[];
  /** Namespaces whose data could not load: their keys are not judged. */
  skipNamespaces: readonly MergeNamespace[];
};

// ---------------------------------------------------------------------------
// Quiz tiers

export function addQuizTier(tiers: readonly QuizTier[]): QuizTier[] {
  if (tiers.length >= 20) return [...tiers];
  const top = tiers.reduce((max, tier) => Math.max(max, tier.max), -1);
  const min = Math.min(100, top + 1);
  return [...tiers, { label: "", min, max: 100, message: "" }];
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function toRanges(flags: boolean[]): [number, number][] {
  const ranges: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= flags.length; i += 1) {
    if (flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      ranges.push([start, i - 1]);
      start = -1;
    }
  }
  return ranges;
}

/** Which scores 0-100 land in no tier, and which land in more than one. */
export function quizTierCoverage(tiers: readonly QuizTier[]): {
  gaps: [number, number][];
  overlaps: [number, number][];
  invalid: number[];
} {
  const counts = new Array<number>(101).fill(0);
  const invalid: number[] = [];
  tiers.forEach((tier, index) => {
    if (tier.min > tier.max) {
      invalid.push(index);
      return;
    }
    for (let score = tier.min; score <= tier.max; score += 1) {
      if (score >= 0 && score <= 100) counts[score]! += 1;
    }
  });
  return {
    gaps: toRanges(counts.map((count) => count === 0)),
    overlaps: toRanges(counts.map((count) => count > 1)),
    invalid,
  };
}

/** Points a dropdown can contribute: only whole-number option text scores. */
export function optionPoints(option: string): number | null {
  return /^\d+$/.test(option.trim()) ? Number(option.trim()) : null;
}

export function quizScoringSummary(document: CaptureDocument): {
  selectFields: number;
  numberFields: number;
  scoredOptions: number;
  unscoredOptions: number;
  selectMax: number;
} {
  let selectFields = 0;
  let numberFields = 0;
  let scoredOptions = 0;
  let unscoredOptions = 0;
  let selectMax = 0;
  for (const field of document.fields) {
    if (field.hidden) continue;
    if (field.type === "number") numberFields += 1;
    if (field.type !== "select") continue;
    selectFields += 1;
    let best = 0;
    for (const option of field.options) {
      const points = optionPoints(option);
      if (points === null) unscoredOptions += 1;
      else {
        scoredOptions += 1;
        best = Math.max(best, points);
      }
    }
    selectMax += best;
  }
  return {
    selectFields,
    numberFields,
    scoredOptions,
    unscoredOptions,
    selectMax,
  };
}

// ---------------------------------------------------------------------------
// Publish checks

export type CaptureIssueCode =
  | "noSlides"
  | "noFields"
  | "emptyLabel"
  | "selectNoOptions"
  | "hiddenNoKey"
  | "invalidKey"
  | "duplicateKey"
  | "orphanField"
  | "emptySlide"
  | "jumpMissing"
  | "jumpNotForward"
  | "skippedRequired"
  | "quizNoScoring"
  | "quizUnscoredOptions"
  | "quizNoTiers"
  | "quizTierInvalid"
  | "quizTierGap"
  | "quizTierOverlap"
  | "quizTierLabel"
  | "unknownToken"
  | "malformedToken"
  | "unmappedToken"
  | "mappingUnknownTarget"
  | "mappingDuplicate"
  | "mappingTypeMismatch";

export type CaptureIssue = {
  code: CaptureIssueCode;
  severity: "error" | "warning";
  fieldId?: string;
  slideId?: string;
  /** Plain values for the message template. */
  params?: Record<string, string | number>;
};

function rangeText(ranges: [number, number][]): string {
  return ranges
    .slice(0, 3)
    .map(([a, b]) => (a === b ? String(a) : `${a}-${b}`))
    .join(", ");
}

/**
 * Checks before publishing. `catalog` (the merge fields the workspace offers)
 * is optional: without it the checks that need workspace data are skipped.
 */
export function captureIssues(
  document: CaptureDocument,
  catalog?: CaptureMergeCatalog,
): CaptureIssue[] {
  const issues: CaptureIssue[] = [];
  if (document.slides.length === 0) {
    issues.push({ code: "noSlides", severity: "error" });
  }
  if (document.fields.length === 0) {
    issues.push({ code: "noFields", severity: "error" });
  }

  const keyOwners = new Map<string, number>();
  for (const field of document.fields) {
    if (field.queryKey) {
      keyOwners.set(field.queryKey, (keyOwners.get(field.queryKey) ?? 0) + 1);
    }
  }
  const assigned = hasSlideAssignments(document);
  const placed = new Set<string>();
  for (const slide of document.slides) {
    for (const field of captureSlideFields(document, slide.id)) {
      placed.add(field.id);
    }
  }

  for (const field of document.fields) {
    const params = { label: field.label || "?" };
    if (!field.label.trim()) {
      issues.push({ code: "emptyLabel", severity: "error", fieldId: field.id });
    }
    if (field.type === "select" && field.options.length === 0) {
      issues.push({
        code: "selectNoOptions",
        severity: "error",
        fieldId: field.id,
        params,
      });
    }
    if (field.hidden && !field.queryKey) {
      issues.push({
        code: "hiddenNoKey",
        severity: "warning",
        fieldId: field.id,
        params,
      });
    }
    if (field.queryKey && !isValidQueryKey(field.queryKey)) {
      issues.push({
        code: "invalidKey",
        severity: "warning",
        fieldId: field.id,
        params,
      });
    }
    if (field.queryKey && (keyOwners.get(field.queryKey) ?? 0) > 1) {
      issues.push({
        code: "duplicateKey",
        severity: "warning",
        fieldId: field.id,
        params: { ...params, key: field.queryKey },
      });
    }
    if (
      document.slides.length > 0 &&
      assigned &&
      !field.hidden &&
      !placed.has(field.id)
    ) {
      issues.push({
        code: "orphanField",
        severity: "error",
        fieldId: field.id,
        params,
      });
    }
  }

  const path = new Set(captureSlidePath(document.slides));
  document.slides.forEach((slide, index) => {
    const params = { title: slide.title };
    const visible = captureSlideFields(document, slide.id).filter(
      (field) => !field.hidden,
    );
    if (visible.length === 0) {
      issues.push({
        code: "emptySlide",
        severity: "warning",
        slideId: slide.id,
        params,
      });
    }
    const jump = captureJumpIssue(document.slides, index);
    if (jump === "missing") {
      issues.push({
        code: "jumpMissing",
        severity: "error",
        slideId: slide.id,
        params,
      });
    } else if (jump === "notForward") {
      issues.push({
        code: "jumpNotForward",
        severity: "warning",
        slideId: slide.id,
        params,
      });
    }
    if (!path.has(slide.id)) {
      const required = visible.filter((field) => field.required);
      if (required.length > 0) {
        issues.push({
          code: "skippedRequired",
          severity: "warning",
          slideId: slide.id,
          params: { title: slide.title, count: required.length },
        });
      }
    }
  });

  issues.push(...captureMergeIssues(document, catalog));

  if (document.kind === "quizzes") {
    const summary = quizScoringSummary(document);
    if (summary.selectFields + summary.numberFields === 0) {
      issues.push({ code: "quizNoScoring", severity: "warning" });
    } else if (
      summary.selectFields > 0 &&
      summary.scoredOptions === 0 &&
      summary.numberFields === 0
    ) {
      issues.push({ code: "quizUnscoredOptions", severity: "warning" });
    }
    if (document.tiers.length === 0) {
      issues.push({ code: "quizNoTiers", severity: "warning" });
    } else {
      const coverage = quizTierCoverage(document.tiers);
      for (const index of coverage.invalid) {
        issues.push({
          code: "quizTierInvalid",
          severity: "error",
          params: { index: index + 1 },
        });
      }
      if (coverage.gaps.length > 0) {
        issues.push({
          code: "quizTierGap",
          severity: "warning",
          params: { range: rangeText(coverage.gaps) },
        });
      }
      if (coverage.overlaps.length > 0) {
        issues.push({
          code: "quizTierOverlap",
          severity: "warning",
          params: { range: rangeText(coverage.overlaps) },
        });
      }
      document.tiers.forEach((tier, index) => {
        if (!tier.label.trim()) {
          issues.push({
            code: "quizTierLabel",
            severity: "error",
            params: { index: index + 1 },
          });
        }
      });
    }
  }
  return issues;
}

const MAPPABLE_TOKEN_IDS = new Set<string>(
  CAPTURE_CONTACT_TARGETS.map((key) => `contact.${key}`),
);

/** Merge token and CRM mapping checks. All warnings: the page still works. */
export function captureMergeIssues(
  document: CaptureDocument,
  catalog?: CaptureMergeCatalog,
): CaptureIssue[] {
  const issues: CaptureIssue[] = [];
  const customFields = catalog?.customFields ?? [];

  // Mapping: which answer fills which CRM field.
  const owners = new Map<string, number>();
  for (const field of document.fields) {
    if (field.crmField) {
      owners.set(field.crmField, (owners.get(field.crmField) ?? 0) + 1);
    }
  }
  const slugsLoaded = Boolean(
    catalog && !catalog.skipNamespaces.includes("custom_fields"),
  );
  for (const field of document.fields) {
    const target = field.crmField;
    if (!target) continue;
    const params = { label: field.label || "?", target };
    if (
      target.startsWith("custom_fields.") &&
      slugsLoaded &&
      !captureTargetExists(target, customFields)
    ) {
      issues.push({
        code: "mappingUnknownTarget",
        severity: "warning",
        fieldId: field.id,
        params,
      });
      continue;
    }
    if ((owners.get(target) ?? 0) > 1) {
      issues.push({
        code: "mappingDuplicate",
        severity: "warning",
        fieldId: field.id,
        params,
      });
    }
    if (
      (!target.startsWith("custom_fields.") || slugsLoaded) &&
      !captureFieldFitsTarget(field.type, target, customFields)
    ) {
      issues.push({
        code: "mappingTypeMismatch",
        severity: "warning",
        fieldId: field.id,
        params,
      });
    }
  }

  // Tokens: unknown names, and personal tokens nothing fills.
  const mapped = new Set(
    document.fields.flatMap((field) => (field.crmField ? [field.crmField] : [])),
  );
  const reportedUnmapped = new Set<string>();
  const reportedUnknown = new Set<string>();
  for (const { text, fieldId, slideId } of captureTokenTexts(document)) {
    if (!text.includes("{{")) continue;
    if (catalog) {
      const result = validateMergeTokens(text, [...catalog.groups], {
        skipNamespaces: [...catalog.skipNamespaces],
      });
      for (const raw of result.malformed) {
        issues.push({
          code: "malformedToken",
          severity: "warning",
          fieldId,
          slideId,
          params: { token: raw },
        });
      }
      for (const token of result.unknown) {
        if (reportedUnknown.has(token.id)) continue;
        reportedUnknown.add(token.id);
        issues.push({
          code: "unknownToken",
          severity: "warning",
          fieldId,
          slideId,
          params: { token: token.raw },
        });
      }
    }
    for (const token of parseMergeTokens(text)) {
      const personal =
        token.namespace === "custom_fields" ||
        (token.namespace === "contact" &&
          (MAPPABLE_TOKEN_IDS.has(`contact.${token.key.toLowerCase()}`) ||
            token.key.toLowerCase() === "source"));
      if (!personal) continue;
      const id =
        token.namespace === "contact"
          ? `contact.${token.key.toLowerCase()}`
          : token.id;
      if (mapped.has(id) || reportedUnmapped.has(id)) continue;
      // `contact.full_name` is also filled by a first/last name mapping.
      if (
        id === "contact.full_name" &&
        (mapped.has("contact.first_name") || mapped.has("contact.last_name"))
      ) {
        continue;
      }
      if (
        (id === "contact.first_name" || id === "contact.last_name") &&
        mapped.has("contact.full_name")
      ) {
        continue;
      }
      reportedUnmapped.add(id);
      issues.push({
        code: "unmappedToken",
        severity: "warning",
        fieldId,
        slideId,
        params: { token: `{{${id}}}` },
      });
    }
  }
  return issues;
}
