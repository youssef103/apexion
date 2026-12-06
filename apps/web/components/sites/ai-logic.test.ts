import assert from "node:assert/strict";
import test from "node:test";
import {
  REQUEST_ID_PATTERN,
  clampSeoSuggestion,
  createRequestId,
  describeAiError,
  isValidRequestId,
  promptState,
  usagePercent,
} from "./ai/ai-logic";
import { documentWithSection, supportsAiCreate } from "./ai/ai-create-logic";
import { pageVisibleText, seoLocale } from "./ai/page-text";
import { defaultDocument } from "./defaults";
import type { BuilderPage, BuilderSection } from "./page-builder-blocks";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("request ids match the backend format and are unique", () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const id = createRequestId();
    assert.match(id, REQUEST_ID_PATTERN);
    assert.ok(id.length >= 8 && id.length <= 80);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
  assert.equal(isValidRequestId("short"), false);
  assert.equal(isValidRequestId("has space in it"), false);
  assert.equal(isValidRequestId("abcdefgh-_AZ09"), true);
});

test("quota errors carry used, limit and reset and are not retryable", () => {
  const info = describeAiError({
    code: "SITE_AI_QUOTA_EXHAUSTED",
    data: { used: 200, limit: 200, resetsAt: "2026-07-01T00:00:00.000Z" },
  });
  assert.equal(info.kind, "quota");
  assert.equal(info.retryable, false);
  assert.equal(info.used, 200);
  assert.equal(info.limit, 200);
  assert.equal(info.resetsAt, "2026-07-01T00:00:00.000Z");
});

test("rate limits report whole seconds, at least one", () => {
  assert.equal(
    describeAiError({
      code: "SITE_AI_RATE_LIMITED",
      data: { retryAfterSeconds: 12.2 },
    }).retryAfterSeconds,
    13,
  );
  assert.equal(
    describeAiError({
      code: "SITE_AI_RATE_LIMITED",
      data: { retryAfterSeconds: 0 },
    }).retryAfterSeconds,
    1,
  );
  assert.equal(
    describeAiError({ code: "SITE_AI_RATE_LIMITED" }).retryable,
    true,
  );
});

test("each failure reason maps to its own kind", () => {
  const reason = (value: string) =>
    describeAiError({ code: "SITE_AI_FAILED", data: { reason: value } });
  assert.equal(reason("unavailable").kind, "unavailable");
  assert.equal(reason("unavailable").retryable, false);
  assert.equal(reason("invalid_output").kind, "invalidOutput");
  assert.equal(reason("timeout").kind, "timeout");
  assert.equal(reason("provider_error").kind, "providerError");
  assert.equal(reason("anything else").kind, "providerError");
});

test("duplicate_request needs a fresh id while other failures keep theirs", () => {
  const duplicate = describeAiError({
    code: "SITE_AI_FAILED",
    data: { reason: "duplicate_request" },
  });
  assert.equal(duplicate.kind, "duplicate");
  assert.equal(duplicate.freshId, true);
  assert.equal(duplicate.retryable, true);
  assert.equal(
    describeAiError({ code: "SITE_AI_FAILED", data: { reason: "timeout" } })
      .freshId,
    false,
  );
});

test("a disabled feature, unknown errors and non-objects are mapped safely", () => {
  assert.equal(
    describeAiError({ code: "FEATURE_DISABLED", data: { flag: "siteAi" } })
      .kind,
    "disabled",
  );
  assert.equal(describeAiError(new Error("network")).kind, "generic");
  assert.equal(describeAiError(null).kind, "generic");
  assert.equal(describeAiError("boom").retryable, true);
});

test("prompt rules mirror the backend", () => {
  assert.equal(promptState(""), "empty");
  assert.equal(promptState("  a "), "short");
  assert.equal(promptState("abc"), "ok");
  assert.equal(promptState("x".repeat(1000)), "ok");
  assert.equal(promptState("x".repeat(1001)), "long");
});

test("usage percent is clamped and a zero limit reads as full", () => {
  assert.equal(usagePercent(50, 200), 25);
  assert.equal(usagePercent(500, 200), 100);
  assert.equal(usagePercent(0, 0), 100);
});

test("SEO suggestions are cut to 60 and 160 characters on one line", () => {
  const clamped = clampSeoSuggestion({
    title: `${"T".repeat(80)}`,
    description: `line one\n\nline   two ${"d".repeat(200)}`,
  });
  assert.equal(clamped.title.length, 60);
  assert.equal(clamped.description.length, 160);
  assert.ok(!clamped.description.includes("\n"));
  assert.ok(clamped.description.startsWith("line one line two"));
});

const section = (id: number): BuilderSection => ({
  id: uuid(id),
  name: "Generated",
  columns: [
    {
      id: uuid(id + 1),
      blocks: [
        { id: uuid(id + 2), type: "heading", content: "Hello", settings: {} },
      ],
    },
  ],
  settings: {},
});

test("a generated section replaces the placeholder blocks of the first funnel step", () => {
  const base = defaultDocument("funnels", { name: "Launch" });
  const next = documentWithSection(base, section(10));
  assert.ok(next && next.kind === "funnels");
  assert.equal(next.steps[0]!.blocks.length, 0);
  assert.equal(next.steps[0]!.sections?.length, 1);
  assert.equal(next.steps[0]!.sections?.[0]?.id, uuid(10));
  assert.equal(
    next.steps.length,
    base.kind === "funnels" ? base.steps.length : -1,
  );
});

test("a generated section lands on the first website page only", () => {
  const base = defaultDocument("websites", { name: "Site" });
  const next = documentWithSection(base, section(20));
  assert.ok(next && next.kind === "websites");
  assert.equal(next.pages[0]!.sections?.length, 1);
  assert.equal(
    documentWithSection(defaultDocument("forms"), section(30)),
    null,
  );
  assert.equal(supportsAiCreate("funnels"), true);
  assert.equal(supportsAiCreate("websites"), true);
  assert.equal(supportsAiCreate("forms"), false);
});

const page = (blocks: BuilderPage["blocks"]): BuilderPage => ({
  id: uuid(1),
  name: "Home",
  slug: "home",
  blocks,
  seo: { title: "", description: "" },
});

test("page text for SEO lists visible copy only and respects the limit", () => {
  const text = pageVisibleText(
    page([
      {
        id: uuid(2),
        type: "heading",
        content: "Fresh bread daily",
        settings: {},
      },
      {
        id: uuid(3),
        type: "button",
        content: "https://shop.example/order Order now",
        settings: {},
      },
      {
        id: uuid(4),
        type: "image",
        content: "A loaf",
        settings: { url: "https://cdn.example/x.png" },
      },
      {
        id: uuid(5),
        type: "text",
        content: "Baked every morning in town. ".repeat(10),
        settings: { locked: "1" },
      },
    ]),
    120,
  );
  assert.ok(text.startsWith("Fresh bread daily\nOrder now\nA loaf"));
  assert.ok(!text.includes("https://"));
  assert.ok(text.length <= 120);
  assert.equal(pageVisibleText(null, 100), "");
});

test("the SEO language is the stored page language, else guessed from the text", () => {
  assert.equal(seoLocale("hello", "fr"), "fr");
  assert.equal(seoLocale("hello", "not a tag!"), "en");
  assert.equal(seoLocale("مرحبا بكم في موقعنا", undefined), "ar");
  assert.equal(seoLocale("", undefined), "en");
});
