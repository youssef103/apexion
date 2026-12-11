import assert from "node:assert/strict";
import test from "node:test";
import {
  isRichTextEmpty,
  looksLikeHtml,
  plainTextToHtml,
  richTextLength,
  richTextPreview,
  richTextToPlain,
  richValueToHtml,
  sanitizeRichHtml,
} from "./rich-text.ts";

test("plainTextToHtml escapes markup and keeps line structure", () => {
  assert.equal(plainTextToHtml("a < b & c"), "<p>a &lt; b &amp; c</p>");
  assert.equal(plainTextToHtml("one\ntwo"), "<p>one<br>two</p>");
  assert.equal(plainTextToHtml("one\r\n\r\ntwo"), "<p>one</p><p>two</p>");
  assert.equal(plainTextToHtml("  \n "), "");
  assert.equal(
    plainTextToHtml('<script>alert(1)</script>'),
    "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
  );
});

test("looksLikeHtml tells editor output from plain text", () => {
  assert.equal(looksLikeHtml("<p>Hi</p>"), true);
  assert.equal(looksLikeHtml("Hi there\nsecond line"), false);
  assert.equal(looksLikeHtml("3 < 5 and 7 > 2"), false);
});

test("richValueToHtml wraps legacy plain text and sanitizes stored HTML", () => {
  assert.equal(richValueToHtml(null), "");
  assert.equal(richValueToHtml("Hello\n\nWorld"), "<p>Hello</p><p>World</p>");
  assert.equal(
    richValueToHtml('<p onclick="x()">Hi</p><script>alert(1)</script>'),
    "<p>Hi</p>",
  );
});

test("sanitizeRichHtml strips scripts, handlers and unsafe URLs", () => {
  const out = sanitizeRichHtml(
    '<p>Hi<img src=x onerror="alert(1)"></p>' +
      '<a href="javascript:alert(1)">bad</a>' +
      '<a href="  JaVa\nScript:alert(1)">bad2</a>' +
      '<a href="https://ok.example/a" onclick="x()">ok</a>' +
      "<iframe src=//evil></iframe><style>p{}</style>",
  );
  assert.doesNotMatch(out, /script|onerror|onclick|iframe|<style/i);
  assert.doesNotMatch(out, /javascript:/i);
  assert.match(out, /<a href="https:\/\/ok\.example\/a" rel="noopener noreferrer">ok<\/a>/);
});

test("sanitizeRichHtml maps empty editor output to an empty string", () => {
  assert.equal(sanitizeRichHtml("<p></p>"), "");
  assert.equal(sanitizeRichHtml("<p><br></p>"), "");
  assert.equal(sanitizeRichHtml("<p>x</p>"), "<p>x</p>");
});

test("isRichTextEmpty", () => {
  assert.equal(isRichTextEmpty(""), true);
  assert.equal(isRichTextEmpty("<p> </p>"), true);
  assert.equal(isRichTextEmpty("<p>a</p>"), false);
  assert.equal(isRichTextEmpty("<hr>"), false);
});

test("richTextToPlain keeps lines and list items and decodes entities", () => {
  assert.equal(
    richTextToPlain("<p>Hello &amp; welcome</p><p>Second<br>line</p><ul><li>One</li><li>Two</li></ul>"),
    "Hello & welcome\nSecond\nline\n- One\n- Two",
  );
  assert.equal(richTextToPlain("plain\r\ntext"), "plain\ntext");
  assert.equal(richTextToPlain(null), "");
});

test("richTextToPlain never returns script content or tags", () => {
  const out = richTextToPlain('<p>a</p><script>alert(1)</script><p onmouseover="x">b</p>');
  assert.equal(out, "a\nb");
});

test("richTextPreview collapses whitespace and truncates", () => {
  assert.equal(richTextPreview("<p>One</p><p>Two</p>"), "One Two");
  assert.equal(richTextPreview("a < b"), "a < b");
  assert.ok(richTextPreview("<p>" + "word ".repeat(100) + "</p>", 40).length <= 40);
});

test("richTextLength counts visible text only", () => {
  assert.equal(richTextLength("<p><strong>abc</strong></p>"), 3);
  assert.equal(richTextLength(""), 0);
});
