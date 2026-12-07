import assert from "node:assert/strict";
import test from "node:test";
import { buildEmailPreviewDocument } from "./email-preview-document.ts";
import {
  sanitizeEmailPreviewHtml,
  sanitizeInlineStyle,
} from "./email-preview-sanitize.ts";

test("keeps the table layout and inline styles an email is made of", () => {
  const html =
    '<table role="presentation" width="100%" cellpadding="0" style="width:100%;margin:0 0 16px;"><tr><td class="sc-col" valign="top" style="padding:0 8px;"><p dir="auto" style="color:#374151;">Hi</p></td></tr></table>';
  const out = sanitizeEmailPreviewHtml(html);
  assert.match(
    out,
    /<table role="presentation" style="width:100%;margin:0 0 16px" width="100%" cellpadding="0">/,
  );
  assert.match(out, /<td valign="top" class="sc-col" style="padding:0 8px">/);
  assert.match(out, /<p dir="auto" style="color:#374151">Hi<\/p>/);
});

test("removes scripts, handlers, frames, forms and foreign content", () => {
  const out = sanitizeEmailPreviewHtml(
    [
      "<script>alert(1)</script>",
      '<p onclick="x()" onmouseover=x()>a</p>',
      '<iframe src="https://evil.test"></iframe>',
      '<form action="https://evil.test"><input name=x><button>go</button></form>',
      '<svg onload="x()"><script>1</script></svg>',
      '<object data="x"></object>',
      '<meta http-equiv="refresh" content="0;url=https://evil.test">',
      '<base href="https://evil.test/">',
      '<link rel="stylesheet" href="https://evil.test/x.css">',
    ].join(""),
  );
  assert.equal(out, "<p>a</p>");
});

test("only http, https, mailto and tel links survive, always in a new tab", () => {
  const out = sanitizeEmailPreviewHtml(
    '<a href="javascript:alert(1)">a</a><a href="&#106;avascript:alert(1)">b</a><a href=" data:text/html,x">c</a><a href="https://ok.test/p?q=1" target="_self" onclick="x()">d</a>',
  );
  assert.ok(!/javascript|data:|onclick|_self/i.test(out));
  assert.match(
    out,
    /<a href="https:\/\/ok.test\/p\?q=1" target="_blank" rel="noopener noreferrer">d<\/a>/,
  );
  assert.equal((out.match(/rel="noopener noreferrer"/g) ?? []).length, 4);
});

test("images need https or a root path", () => {
  const out = sanitizeEmailPreviewHtml(
    '<img src="javascript:x"><img src="data:image/svg+xml,<svg>"><img src="http://a.test/x.png"><img src="https://a.test/x.png" alt="Logo" onerror="x()" width="120">',
  );
  assert.equal(out, '<img src="https://a.test/x.png" alt="Logo" width="120">');
});

test("styles cannot load resources or leave their place", () => {
  assert.equal(
    sanitizeInlineStyle(
      "color:#111; background:url(https://evil.test/p.gif); position:fixed; top:0; width:expression(alert(1)); background-image:u&#114;l(x); padding:4px",
    ),
    "color:#111;padding:4px",
  );
  assert.equal(sanitizeInlineStyle("color:red\\;x:y;@import 'x'"), "");
  const out = sanitizeEmailPreviewHtml(
    '<p style="color:red;background:url(//x.test/a)">x</p>',
  );
  assert.equal(out, '<p style="color:red">x</p>');
});

test("keeps a plain style block, drops one that can fetch or cover", () => {
  const safe =
    "<style>@media only screen and (max-width:480px){.sc-col{display:block!important}}</style><p>a</p>";
  assert.equal(sanitizeEmailPreviewHtml(safe), safe);
  for (const css of [
    "@import url(https://evil.test/x.css);",
    "p{background:url(https://evil.test/x)}",
    "div{position:fixed;inset:0}",
    "p{color:red} /* c */",
  ]) {
    assert.equal(
      sanitizeEmailPreviewHtml(`<style>${css}</style><p>a</p>`),
      "<p>a</p>",
    );
  }
});

test("output is balanced and escapes stray markup", () => {
  assert.equal(
    sanitizeEmailPreviewHtml("<div><p>a < b & c</div>"),
    "<div><p>a &lt; b &amp; c</p></div>",
  );
  assert.equal(
    sanitizeEmailPreviewHtml('<p title="&quot;><script>x</script>">t</p>'),
    '<p title="&quot;&gt;&lt;script&gt;x&lt;/script&gt;">t</p>',
  );
});

test("the preview page is sanitized, scriptless and labelled", () => {
  const page = buildEmailPreviewDocument({
    html: "<p>Hi</p><script>alert(1)</script><img src=x onerror=alert(1)>",
    title: "T <b>",
    banner: { label: "Preview", note: "Sample <i>data</i>" },
  });
  assert.match(page, /http-equiv="Content-Security-Policy"/);
  assert.match(page, /default-src &#39;none&#39;/);
  assert.ok(!/script-src/.test(page));
  assert.ok(!/<script|onerror/i.test(page));
  assert.match(page, /<title>T &lt;b&gt;<\/title>/);
  assert.match(page, /Sample &lt;i&gt;data&lt;\/i&gt;/);
  assert.ok(page.indexOf("sc-pv-bar") < page.indexOf("<p>Hi</p>"));
});
