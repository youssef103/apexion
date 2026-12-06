import assert from "node:assert/strict";
import test from "node:test";
import { siteDocumentSchema, siteKindSchema } from "@systemcraft/shared";
import { defaultDocument } from "./defaults.ts";

test("every default document satisfies the strict schema", () => {
  for (const kind of siteKindSchema.options) {
    const parsed = siteDocumentSchema.safeParse(defaultDocument(kind));
    assert.equal(parsed.success, true, `${kind} default parses`);
  }
});

test("capture defaults start with one slide so publishing never says no slides", () => {
  for (const kind of ["forms", "surveys", "quizzes"] as const) {
    const document = defaultDocument(kind);
    assert.ok("slides" in document);
    assert.equal(document.slides.length, 1, `${kind} has a starter slide`);
    assert.equal(document.slides[0]!.submitMessage, "Thanks for your response.");
  }
});

test("webinar defaults still seed the name option", () => {
  const document = defaultDocument("webinars", { name: "  Launch  " });
  assert.equal(document.kind === "webinars" && document.name, "Launch");
});
