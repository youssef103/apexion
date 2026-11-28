import assert from "node:assert/strict";
import test from "node:test";
import { decodeHtml, extractPageText, EmptyPageError } from "./html-text.ts";

test("extracts text with line breaks between block elements", () => {
  const page = `<html><head><title>Handbook</title></head>
    <body>
      <h1>Handbook</h1>
      <p>First paragraph</p>
      <p>Second one</p>
    </body></html>`;
  assert.equal(
    extractPageText(page),
    "Handbook\n\nFirst paragraph\n\nSecond one",
  );
});

test("keeps inline elements flowing and splits br and list items", () => {
  assert.equal(
    extractPageText("<p>Call <b>now</b> for help</p>"),
    "Call now for help",
  );
  assert.equal(
    extractPageText(
      "<p>Line one<br>Line two</p><ul><li>Item a</li><li>Item b</li></ul>",
    ),
    "Line one\nLine two\nItem a\nItem b",
  );
});

test("ignores scripts, styles, noscript, templates, comments and the head", () => {
  const page = `<html><head><title>Ignored title</title><style>.x { color: red; }</style></head>
    <body>
      <script>var secret = 1;</script>
      <noscript>Enable JavaScript</noscript>
      <p>Visible text</p>
      <template><p>Invisible template</p></template>
      <!-- hidden comment -->
    </body></html>`;
  assert.equal(extractPageText(page), "Visible text");
});

test("throws on pages with no readable text", () => {
  for (const page of [
    "<html><body></body></html>",
    "<html><body><script>var x = 1;</script></body></html>",
    "<html><body>   </body></html>",
    "",
  ]) {
    assert.throws(() => extractPageText(page), EmptyPageError);
  }
});

test("tolerates malformed markup", () => {
  const text = extractPageText("<p><div><b>Unclosed tags <p>more text</body>");
  assert.ok(text.includes("more text"));
});

test("decodes pages with the response's charset", () => {
  const bytes = Buffer.from("caf\xe9", "latin1");
  assert.equal(decodeHtml(bytes, "text/html; charset=iso-8859-1"), "café");
  // An unknown label falls back to utf-8, which replaces the invalid byte.
  assert.equal(
    decodeHtml(bytes, "text/html; charset=no-such-charset"),
    "caf\uFFFD",
  );
  assert.equal(decodeHtml(Buffer.from("café", "utf8"), "text/html"), "café");
});
