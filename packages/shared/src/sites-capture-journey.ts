import type {
  QuizTier,
  SiteDocument,
  SiteField,
  SiteSlide,
} from "./schemas/sites.ts";
import { validateSiteAnswers } from "./schemas/sites.ts";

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
