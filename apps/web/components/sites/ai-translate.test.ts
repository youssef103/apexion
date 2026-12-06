import assert from "node:assert/strict";
import test from "node:test";
import { SITE_AI_LIMITS } from "@systemcraft/shared";
import { isValidRequestId } from "./ai/ai-logic";
import {
  applyTranslations,
  applyTranslationsToDocument,
  assembleTranslations,
  collectTranslatable,
  createTranslatePlan,
  planBatches,
  runTranslatePlan,
} from "./ai/translate-logic";
import type { BuilderBlock, BuilderPage } from "./page-builder-blocks";

let counter = 0;
const uuid = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const block = (
  type: BuilderBlock["type"],
  content: string,
  settings: Record<string, string> = {},
): BuilderBlock => ({
  id: uuid(),
  type,
  content,
  settings,
});
const flatPage = (blocks: BuilderBlock[]): BuilderPage => ({
  id: uuid(),
  name: "Home",
  slug: "home",
  blocks,
  seo: { title: "", description: "" },
});
const sectionPage = (blocks: BuilderBlock[]): BuilderPage => ({
  ...flatPage([]),
  sections: [
    {
      id: uuid(),
      name: "Hero",
      columns: [{ id: uuid(), blocks }],
      settings: {},
    },
  ],
});

/** A fake translator: wraps every text so the answer is visibly different. */
const fake = (texts: readonly string[]) => texts.map((text) => `«${text}»`);

const sample = () =>
  [
    block("heading", "Welcome"),
    block("text", "First line\nSecond line"),
    block("button", "https://shop.example/buy?x=1 Buy now", {
      stepId: "step-2",
    }),
    block("faq", "Q1?\nA1 line one\nA1 line two\n\nQ2?\nA2"),
    block("testimonial", "Great!", {
      author: "Sam Lee",
      role: "CEO",
      avatar: "https://cdn.example/a.png",
    }),
    block("popup", "Open", {
      title: "Hi",
      message: "Thanks for visiting",
      color: "#ff0000",
    }),
    block("form", "Contact us", { formId: "form-1" }),
    block("countdown", "Hurry", { timerId: "timer-1" }),
    block("image", "A loaf", { url: "https://cdn.example/x.png" }),
    block("spacer", "", { height: "40" }),
    block("divider", ""),
    block("video", "", { url: "https://cdn.example/v.mp4" }),
    block("logos", "Trusted by", { urls: "https://cdn.example/l.png Acme" }),
  ] as BuilderBlock[];

test("the collector lists copy with a path each and never urls, ids or styles", () => {
  const { items, tooLong } = collectTranslatable(flatPage(sample()));
  assert.equal(tooLong, 0);
  const texts = items.map((item) => item.text);
  assert.deepEqual(texts, [
    "Welcome",
    "First line\nSecond line",
    "Buy now",
    "Q1?",
    "A1 line one",
    "A1 line two",
    "Q2?",
    "A2",
    "Great!",
    "CEO",
    "Open",
    "Hi",
    "Thanks for visiting",
    "Contact us",
    "Hurry",
    "A loaf",
    "Trusted by",
  ]);
  for (const text of texts) {
    assert.ok(!text.includes("http"), text);
    assert.ok(
      !["form-1", "timer-1", "step-2", "#ff0000", "Sam Lee"].includes(text),
    );
  }
});

test("SEO title and description are collected and applied without overwriting later edits", () => {
  const page = { ...flatPage([]), seo: { title: "A title", description: "A summary" } };
  const collected = collectTranslatable(page);
  assert.deepEqual(collected.items.map((item) => item.path), [
    { kind: "seo", key: "title" },
    { kind: "seo", key: "description" },
  ]);
  const updated = applyTranslations(page, collected.items, ["Un titre", "Résumé"]);
  assert.deepEqual(updated.page.seo, { title: "Un titre", description: "Résumé" });
});

test("applying a translation commits page copy, SEO and language as one document update", () => {
  const page = {
    ...flatPage([block("heading", "Welcome")]),
    seo: { title: "A title", description: "A summary" },
  };
  const collected = collectTranslatable(page);
  const document = {
    kind: "websites",
    version: 1,
    pages: [page],
    settings: { "global.font": "serif" },
  } as unknown as import("./page-builder/types").BuilderDocument;
  const updated = applyTranslationsToDocument(
    document,
    page.id,
    collected.items,
    fake(collected.items.map((item) => item.text)),
    "fr",
  );
  assert.equal(updated.settings["global.lang"], "fr");
  assert.equal(updated.settings["global.font"], "serif");
  assert.equal(updated.kind, "websites");
  if (updated.kind !== "websites") throw new Error("expected a website document");
  assert.deepEqual(updated.pages[0]?.seo, {
    title: "«A title»",
    description: "«A summary»",
  });
  assert.equal(updated.pages[0]?.blocks[0]?.content, "«Welcome»");
});

test("section pages are collected too, with optional section names, and locked blocks are skipped", () => {
  const locked = block("heading", "Do not touch", { locked: "1" });
  const page = sectionPage([block("heading", "Hi"), locked]);
  assert.deepEqual(
    collectTranslatable(page).items.map((item) => item.text),
    ["Hi"],
  );
  assert.deepEqual(
    collectTranslatable(page, { includeSectionNames: true }).items.map(
      (item) => item.text,
    ),
    ["Hero", "Hi"],
  );
  assert.equal(
    collectTranslatable(page, { includeLocked: true }).items.length,
    2,
  );
});

test("empty texts are skipped and over-long ones are counted, not sent", () => {
  const page = flatPage([
    block("heading", "   "),
    block("text", "x".repeat(SITE_AI_LIMITS.translateItemChars + 1)),
    block("text", "ok"),
  ]);
  const result = collectTranslatable(page);
  assert.equal(result.tooLong, 1);
  assert.deepEqual(
    result.items.map((item) => item.text),
    ["ok"],
  );
});

test("applying translations round-trips: copy changes, everything else is untouched", () => {
  const page = flatPage(sample());
  const { items } = collectTranslatable(page);
  const result = applyTranslations(
    page,
    items,
    fake(items.map((item) => item.text)),
  );
  assert.equal(result.applied, items.length);
  assert.equal(result.skipped, 0);
  const byType = (type: string) =>
    result.page.blocks.find((entry) => entry.type === type)!;
  assert.equal(byType("heading").content, "«Welcome»");
  // Multi-line text keeps its line break inside one answer.
  assert.equal(byType("text").content, "«First line\nSecond line»");
  // The button's link survives and only the label changes; its settings are untouched.
  assert.equal(
    byType("button").content,
    "https://shop.example/buy?x=1 «Buy now»",
  );
  assert.deepEqual(byType("button").settings, { stepId: "step-2" });
  // FAQ keeps its blank-line item format.
  assert.equal(
    byType("faq").content,
    "«Q1?»\n«A1 line one»\n«A1 line two»\n\n«Q2?»\n«A2»",
  );
  assert.deepEqual(byType("testimonial").settings, {
    author: "Sam Lee",
    role: "«CEO»",
    avatar: "https://cdn.example/a.png",
  });
  assert.deepEqual(byType("popup").settings, {
    title: "«Hi»",
    message: "«Thanks for visiting»",
    color: "#ff0000",
  });
  assert.equal(byType("popup").content, "«Open»");
  assert.deepEqual(byType("form").settings, { formId: "form-1" });
  assert.deepEqual(byType("countdown").settings, { timerId: "timer-1" });
  assert.equal(byType("image").content, "«A loaf»");
  assert.deepEqual(byType("image").settings, {
    url: "https://cdn.example/x.png",
  });
  assert.deepEqual(
    byType("spacer"),
    page.blocks.find((entry) => entry.type === "spacer"),
  );
  assert.deepEqual(
    byType("video"),
    page.blocks.find((entry) => entry.type === "video"),
  );
  // Ids and order never change.
  assert.deepEqual(
    result.page.blocks.map((entry) => entry.id),
    page.blocks.map((entry) => entry.id),
  );
  assert.equal(result.page.slug, page.slug);
});

test("a button without a link translates as a plain label", () => {
  const page = flatPage([block("button", "Buy now")]);
  const { items } = collectTranslatable(page);
  const result = applyTranslations(page, items, ["اشتر الآن"]);
  assert.equal(result.page.blocks[0]!.content, "اشتر الآن");
});

test("single-line fields collapse line breaks from the answer", () => {
  const page = flatPage([block("heading", "Welcome")]);
  const { items } = collectTranslatable(page);
  assert.equal(
    applyTranslations(page, items, ["Bienvenue\nà tous"]).page.blocks[0]!
      .content,
    "Bienvenue à tous",
  );
});

test("section pages are updated in place, including names", () => {
  const page = sectionPage([block("heading", "Hi")]);
  const { items } = collectTranslatable(page, { includeSectionNames: true });
  const result = applyTranslations(page, items, ["Héroe", "Hola"]);
  assert.equal(result.page.sections![0]!.name, "Héroe");
  assert.equal(
    result.page.sections![0]!.columns[0]!.blocks[0]!.content,
    "Hola",
  );
  assert.equal(result.applied, 2);
});

test("text edited after the preview is skipped, and empty answers never wipe copy", () => {
  const page = flatPage([block("heading", "Welcome"), block("text", "Body")]);
  const { items } = collectTranslatable(page);
  const edited: BuilderPage = {
    ...page,
    blocks: [{ ...page.blocks[0]!, content: "Welcome back" }, page.blocks[1]!],
  };
  const result = applyTranslations(edited, items, ["Bienvenue", "  "]);
  assert.equal(result.page.blocks[0]!.content, "Welcome back");
  assert.equal(result.page.blocks[1]!.content, "Body");
  assert.equal(result.applied, 0);
  assert.equal(result.skipped, 2);
});

test("batches respect the item and character limits of one request, in order, without losing any text", () => {
  const many = Array.from({ length: 130 }, (_, index) => `text ${index}`);
  const byCount = planBatches(many);
  assert.deepEqual(
    byCount.map((batch) => batch.length),
    [60, 60, 10],
  );
  assert.deepEqual(
    byCount.flat(),
    many.map((_, index) => index),
  );

  const big = Array.from({ length: 10 }, () => "x".repeat(4000));
  const byChars = planBatches(big);
  for (const batch of byChars) {
    assert.ok(batch.length <= 60);
    assert.ok(
      batch.reduce((sum, index) => sum + big[index]!.length, 0) <=
        SITE_AI_LIMITS.translateTotalChars,
    );
  }
  assert.deepEqual(
    byChars.flat(),
    big.map((_, index) => index),
  );
  assert.deepEqual(planBatches([]), []);
});

test("every batch gets its own valid request id", () => {
  const plan = createTranslatePlan(
    Array.from({ length: 125 }, (_, index) => `t${index}`),
  );
  assert.equal(plan.length, 3);
  assert.equal(new Set(plan.map((batch) => batch.requestId)).size, 3);
  for (const batch of plan) assert.ok(isValidRequestId(batch.requestId));
});

test("a plan runs to completion and assembles answers in the original order", async () => {
  const texts = Array.from({ length: 70 }, (_, index) => `t${index}`);
  const plan = createTranslatePlan(texts);
  const seen: string[] = [];
  const outcome = await runTranslatePlan(
    plan,
    async ({ requestId, texts: batch }) => {
      seen.push(requestId);
      return fake(batch);
    },
  );
  assert.ok(outcome.ok);
  assert.deepEqual(
    assembleTranslations(outcome.batches, texts.length),
    fake(texts),
  );
  assert.equal(seen.length, 2);
});

test("a failed batch stops the run, keeps finished batches, and a retry reuses the id", async () => {
  const texts = Array.from({ length: 130 }, (_, index) => `t${index}`);
  const plan = createTranslatePlan(texts);
  const calls: string[] = [];
  let failNext = true;
  const call = async ({
    requestId,
    texts: batch,
  }: {
    requestId: string;
    texts: string[];
  }) => {
    calls.push(requestId);
    if (calls.length === 2 && failNext)
      throw { code: "SITE_AI_FAILED", data: { reason: "timeout" } };
    return fake(batch);
  };
  const first = await runTranslatePlan(plan, call);
  assert.equal(first.ok, false);
  assert.equal(
    assembleTranslations(first.batches, texts.length),
    null,
    "nothing can be applied yet",
  );
  assert.ok(first.batches[0]!.result);
  assert.equal(first.batches[1]!.result, null);
  assert.equal(
    first.batches[1]!.requestId,
    plan[1]!.requestId,
    "a timeout retry keeps the id",
  );

  failNext = false;
  const second = await runTranslatePlan(first.batches, call);
  assert.ok(second.ok);
  assert.deepEqual(calls, [
    plan[0]!.requestId,
    plan[1]!.requestId,
    plan[1]!.requestId,
    plan[2]!.requestId,
  ]);
  assert.deepEqual(
    assembleTranslations(second.batches, texts.length),
    fake(texts),
  );
});

test("after duplicate_request the failed batch gets a new id", async () => {
  const plan = createTranslatePlan(["a", "b"]);
  let n = 0;
  const outcome = await runTranslatePlan(
    plan,
    async () => {
      throw { code: "SITE_AI_FAILED", data: { reason: "duplicate_request" } };
    },
    { makeId: () => `fresh-id-${++n}` },
  );
  assert.equal(outcome.ok, false);
  assert.equal(outcome.batches[0]!.requestId, "fresh-id-1");
});

test("an answer with the wrong length is a failure, not a silent partial result", async () => {
  const plan = createTranslatePlan(["a", "b", "c"]);
  const outcome = await runTranslatePlan(plan, async () => ["only one"]);
  assert.equal(outcome.ok, false);
  assert.equal(assembleTranslations(outcome.batches, 3), null);
});

test("a cancelled run stops before the next batch", async () => {
  const plan = createTranslatePlan(
    Array.from({ length: 70 }, (_, index) => `t${index}`),
  );
  let cancelled = false;
  let calls = 0;
  const outcome = await runTranslatePlan(
    plan,
    async ({ texts }) => {
      calls += 1;
      cancelled = true;
      return fake(texts);
    },
    { isCancelled: () => cancelled },
  );
  assert.equal(outcome.ok, false);
  assert.equal(calls, 1);
});
