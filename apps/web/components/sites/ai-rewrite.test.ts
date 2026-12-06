import assert from "node:assert/strict";
import test from "node:test";
import {
  INSTRUCTION_USER_MAX,
  applyRewrite,
  buildRewriteInstruction,
  rewriteDisplayText,
  rewriteLocaleFor,
  rewritePatch,
  rewriteRequestFor,
} from "./ai/rewrite-logic";

const block = (
  type: string,
  content: string,
  settings: Record<string, string> = {},
) =>
  ({ id: "b", type, content, settings }) as Parameters<
    typeof rewriteRequestFor
  >[0];

test("only copy blocks can be rewritten, and empty, locked or huge ones say why", () => {
  assert.deepEqual(rewriteRequestFor(block("image", "alt")), {
    ok: false,
    reason: "unsupported",
  });
  assert.deepEqual(rewriteRequestFor(block("text", "  ")), {
    ok: false,
    reason: "empty",
  });
  assert.deepEqual(rewriteRequestFor(block("text", "hi", { locked: "1" })), {
    ok: false,
    reason: "locked",
  });
  assert.deepEqual(rewriteRequestFor(block("text", "x".repeat(5001))), {
    ok: false,
    reason: "tooLong",
  });
  assert.deepEqual(rewriteRequestFor(block("heading", "Big news")), {
    ok: true,
    request: { blockType: "heading", text: "Big news" },
  });
});

test("a button with a link but no label cannot be rewritten; the stored content is sent whole otherwise", () => {
  assert.deepEqual(rewriteRequestFor(block("button", "https://a.example ")), {
    ok: false,
    reason: "empty",
  });
  const request = rewriteRequestFor(
    block("button", "https://a.example Buy now"),
  );
  assert.ok(request.ok);
  assert.equal(request.request.text, "https://a.example Buy now");
});

test("the displayed text of a button is its label", () => {
  assert.equal(
    rewriteDisplayText("button", "https://a.example Buy now"),
    "Buy now",
  );
  assert.equal(rewriteDisplayText("text", "Hello"), "Hello");
});

test("a rewritten button keeps the owner's link, whatever the model returned", () => {
  const original = "https://a.example/pay Buy now";
  assert.equal(
    applyRewrite({ type: "button", content: original }, "Get started today"),
    "https://a.example/pay Get started today",
  );
  assert.equal(
    applyRewrite(
      { type: "button", content: original },
      "https://evil.example Get started",
    ),
    "https://a.example/pay Get started",
  );
  assert.equal(
    applyRewrite({ type: "button", content: "Buy now" }, "Get\nstarted"),
    "Get started",
  );
  assert.equal(
    applyRewrite({ type: "button", content: original }, "   "),
    null,
  );
});

test("headings stay on one line", () => {
  assert.equal(
    applyRewrite({ type: "heading", content: "Old" }, "  New\nheadline "),
    "New headline",
  );
});

test("a FAQ answer is normalized to the blank-line item format", () => {
  const answer = "Q one?\nA one.\n\n\nQ two?\n\nA two.";
  // The second blank line group starts a new item, so "A two." becomes a question.
  assert.equal(
    applyRewrite({ type: "faq", content: "x" }, answer),
    "Q one?\nA one.\n\nQ two?\n\nA two.",
  );
  assert.equal(applyRewrite({ type: "faq", content: "x" }, "  \n  "), null);
});

test("testimonial and text rewrites replace only the content", () => {
  assert.equal(
    applyRewrite({ type: "testimonial", content: "old" }, " Great service! "),
    "Great service!",
  );
  assert.equal(
    applyRewrite({ type: "text", content: "old" }, "para one\n\npara two"),
    "para one\n\npara two",
  );
  assert.equal(applyRewrite({ type: "image", content: "old" }, "x"), null);
});

test("the accepted rewrite is one content patch, or nothing when it changes nothing", () => {
  assert.deepEqual(rewritePatch({ type: "text", content: "old" }, "new"), {
    content: "new",
  });
  assert.equal(rewritePatch({ type: "text", content: "same" }, " same "), null);
  assert.equal(rewritePatch({ type: "heading", content: "x" }, ""), null);
});

test("the instruction always fits 300 characters and keeps the language", () => {
  assert.equal(buildRewriteInstruction("  "), "Keep the original language.");
  assert.equal(
    buildRewriteInstruction("Shorter"),
    "Shorter. Keep the original language.",
  );
  assert.equal(
    buildRewriteInstruction("Shorter!"),
    "Shorter! Keep the original language.",
  );
  const long = buildRewriteInstruction("w".repeat(1000));
  assert.ok(long.length <= 300);
  assert.ok(long.endsWith("Keep the original language."));
  assert.ok(INSTRUCTION_USER_MAX > 200);
});

test("Arabic text is sent with the ar locale, other text with en", () => {
  assert.equal(rewriteLocaleFor("مرحبا بكم في متجرنا"), "ar");
  assert.equal(rewriteLocaleFor("Welcome to our shop"), "en");
  assert.equal(rewriteLocaleFor("123 456"), "en");
});
