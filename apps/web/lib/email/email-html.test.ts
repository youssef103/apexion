import assert from "node:assert/strict";
import test from "node:test";
import {
  emailHtmlToText,
  isEmailHtmlEmpty,
  sanitizeEmailHtml,
} from "./email-html.ts";

const ALLOWED = /^(p|br|strong|em|u|ul|ol|li|a|h1|h2|h3|blockquote|hr)$/;

/** Every tag left is on the email allow-list and only links carry attributes. */
function assertEmailSafe(output: string) {
  for (const match of output.matchAll(/<(\/?)([a-zA-Z][^\s>/]*)([^>]*)>/g)) {
    const name = match[2]!;
    assert.match(name, ALLOWED, `tag <${name}> in ${output}`);
    if (name !== "a") assert.equal(match[3], "", `attributes in ${output}`);
  }
  assert.doesNotMatch(output, /javascript:|data:|on\w+=|style=|<script|<iframe/i);
}

test("editor output passes through", () => {
  const html =
    "<p>Hi <strong>Dana</strong>, <em>welcome</em> and <u>thanks</u></p><ul><li><p>One</p></li></ul><ol><li><p>Two</p></li></ol>";
  assert.equal(sanitizeEmailHtml(html), html);
});

test("scripts, handlers, frames, forms and styles are removed", () => {
  const out = sanitizeEmailHtml(
    '<p onclick="steal()">Hi</p><script>alert(1)</script><iframe src="https://evil.test"></iframe><form action="https://evil.test"><input name="x"><button>Pay</button></form><p style="position:fixed">Over</p><img src="x" onerror="alert(1)"><style>p{display:none}</style>',
  );
  assertEmailSafe(out);
  assert.match(out, /<p>Hi<\/p>/);
  assert.doesNotMatch(out, /alert|steal|evil|position|display/);
  assert.match(out, /<p>Over<\/p>/);
});

test("images are dropped, including data: sources", () => {
  const out = sanitizeEmailHtml(
    '<p>a<img src="data:image/png;base64,AAAA">b<img src="https://cdn.test/x.png" alt="x"></p>',
  );
  assertEmailSafe(out);
  assert.equal(out, "<p>ab</p>");
});

test("only http, https and mailto links survive, and they open safely", () => {
  assert.equal(
    sanitizeEmailHtml('<p><a href="https://acme.test/a?b=1&c=2">Site</a></p>'),
    '<p><a href="https://acme.test/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">Site</a></p>',
  );
  assert.match(
    sanitizeEmailHtml('<a href="mailto:a@b.test">mail</a>'),
    /href="mailto:a@b\.test"/,
  );
  for (const href of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "&#106;avascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "tel:+15550100",
    "/relative/path",
    "#anchor",
    "//evil.test",
  ]) {
    const out = sanitizeEmailHtml(`<p><a href="${href}">click</a></p>`);
    assertEmailSafe(out);
    assert.equal(out, "<p>click</p>", href);
  }
});

test("classes, ids, target and rel on input are not kept", () => {
  const out = sanitizeEmailHtml(
    '<p class="x" id="y" dir="rtl" title="t">Hi <a href="https://a.test" target="_self" rel="opener" class="btn">go</a></p>',
  );
  assertEmailSafe(out);
  assert.equal(
    out,
    '<p>Hi <a href="https://a.test" target="_blank" rel="noopener noreferrer">go</a></p>',
  );
});

test("other tags keep their text; b, i and h4 are renamed", () => {
  assert.equal(
    sanitizeEmailHtml("<div><span>Hi</span> <b>there</b> <i>you</i></div><h4>T</h4><h1>H</h1>"),
    "Hi <strong>there</strong> <em>you</em><p>T</p><h2>H</h2>",
  );
  assertEmailSafe(sanitizeEmailHtml("<table><tr><td>cell</td></tr></table><code>x</code>"));
});

test("unbalanced and hostile markup is rebuilt balanced", () => {
  const out = sanitizeEmailHtml('<p><strong>open <a href="https://a.test">x</p><<script>>alert(1)');
  assertEmailSafe(out);
  assert.equal((out.match(/<strong>/g) ?? []).length, (out.match(/<\/strong>/g) ?? []).length);
  assert.equal((out.match(/<a /g) ?? []).length, (out.match(/<\/a>/g) ?? []).length);
});

test("the text alternative reads like the email", () => {
  const text = emailHtmlToText(
    sanitizeEmailHtml(
      '<p>Hi <strong>Dana</strong>,</p><p>See <a href="https://acme.test/x">our page</a> or <a href="https://acme.test">https://acme.test</a>.</p><ul><li><p>One</p></li><li><p>Two</p></li></ul><ol><li><p>First</p></li><li><p>Second</p></li></ol><p>a &amp; b &lt;c&gt;</p>',
    ),
  );
  assert.equal(
    text,
    "Hi Dana,\n\nSee our page (https://acme.test/x) or https://acme.test.\n\n- One\n- Two\n\n1. First\n2. Second\n\na & b <c>",
  );
});

test("html that holds nothing is empty", () => {
  assert.equal(isEmailHtmlEmpty(sanitizeEmailHtml("<p></p><p><br></p>")), true);
  assert.equal(isEmailHtmlEmpty(sanitizeEmailHtml('<p><img src="https://a.test/x.png"></p>')), true);
  assert.equal(isEmailHtmlEmpty(sanitizeEmailHtml("<p>Hi</p>")), false);
});
