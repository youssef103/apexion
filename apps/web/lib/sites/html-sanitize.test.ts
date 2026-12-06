import assert from "node:assert/strict";
import test from "node:test";
import {
  safeHref,
  safeImageSrc,
  sanitizedHtmlToText,
  sanitizeHtml,
} from "./html-sanitize.ts";

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "target", "rel", "title", "dir"],
  img: ["src", "alt", "width", "height", "title", "dir"],
  code: ["class", "dir"],
  pre: ["class", "dir"],
  ol: ["start", "dir"],
};

/** Every tag in the output must be allowlisted, with allowlisted attributes. */
function assertCanonical(output: string) {
  for (const match of output.matchAll(
    /<(\/?)([a-zA-Z][^\s>/]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g,
  )) {
    const name = match[2]!;
    assert.match(
      name,
      /^(p|br|h2|h3|h4|ul|ol|li|strong|b|em|i|u|s|del|sup|sub|blockquote|a|hr|img|code|pre|figure|figcaption|span|div)$/,
      `tag <${name}> in ${output}`,
    );
    for (const attr of match[3]!.matchAll(/\s([a-z-]+)="/g)) {
      assert.ok(
        (ALLOWED_ATTRS[name] ?? ["dir"]).includes(attr[1]!),
        `attribute ${attr[1]} on <${name}> in ${output}`,
      );
    }
  }
  // Every `<` that is not a tag start is escaped.
  assert.doesNotMatch(output.replace(/<\/?[a-z][^>]*>/g, ""), /</);
}

test("editor output passes through unchanged", () => {
  const html =
    "<h2>Title</h2><p>Hello <strong>bold</strong>, <em>italic</em> &amp; <u>under</u> <s>strike</s><br></p>" +
    "<blockquote><p>Quote</p></blockquote><hr><ul><li><p>One</p></li><li>Two</li></ul>" +
    '<ol start="3"><li>Three</li></ol><pre><code class="language-ts">a &lt; b</code></pre>' +
    '<p><a href="https://example.com/a?x=1&amp;y=2" rel="noopener noreferrer">link</a> ' +
    '<a href="/docs#intro" rel="noopener noreferrer">rel</a> <a href="mailto:a@b.co" rel="noopener noreferrer">m</a> ' +
    '<a href="tel:+123" rel="noopener noreferrer">t</a> <a href="#top" rel="noopener noreferrer">h</a></p>' +
    '<figure><img src="/media/a.png" alt="A &quot;pic&quot;" width="640" height="480"><figcaption>cap</figcaption></figure>';
  assert.equal(sanitizeHtml(html), html);
});

test("links always get a forced rel and only keep a safe target", () => {
  assert.equal(
    sanitizeHtml(
      '<a href="https://a.co" target="_top" rel="opener" class="x" onclick="1">l</a>',
    ),
    '<a href="https://a.co" rel="noopener noreferrer">l</a>',
  );
  assert.equal(
    sanitizeHtml('<a target="_blank" href="http://a.co">l</a>'),
    '<a href="http://a.co" target="_blank" rel="noopener noreferrer">l</a>',
  );
});

test("dangerous URLs are removed from links and images", () => {
  const hostile = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "jav&#x61;script:alert(1)",
    "jav&#97script:alert(1)",
    "&#106;avascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    " \u0000javascript:alert(1)",
    "javascript&colon;alert(1)",
    "javascript&#58;alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "file:///etc/passwd",
    "//evil.example/x",
    "\\\\evil.example/x",
    "/\\evil.example/x",
    "blob:https://a.co/1",
  ];
  for (const url of hostile) {
    assert.equal(safeHref(url), null, `href ${JSON.stringify(url)}`);
    const out = sanitizeHtml(`<a href="${url}">x</a><img src="${url}">`);
    assert.doesNotMatch(out, /href=|src=|javascript|data:|script/i, out);
    assertCanonical(out);
  }
  // Unquoted and single-quoted forms.
  assert.doesNotMatch(
    sanitizeHtml("<a href=javascript:alert(1)>x</a>"),
    /href/,
  );
  assert.doesNotMatch(
    sanitizeHtml("<a href='javascript:alert(1)'>x</a>"),
    /href/,
  );
  assert.equal(safeImageSrc("data:image/png;base64,AA"), null);
  assert.equal(safeImageSrc("http://a.co/x.png"), null);
  assert.equal(safeImageSrc("https://a.co/x.png"), "https://a.co/x.png");
  assert.equal(safeImageSrc("/uploads/x.png"), "/uploads/x.png");
  assert.equal(safeHref("page/2?x=1:2"), "page/2?x=1:2");
  assert.equal(safeHref("?q=a:b"), "?q=a:b");
});

test("scripts, embeds, forms and document-level tags never survive", () => {
  const vectors = [
    "<script>alert(1)</script>",
    "<SCRIPT SRC=//evil/x.js></SCRIPT>",
    "<script>alert(1)",
    "<scr<script>ipt>alert(1)</scr</script>ipt>",
    '<iframe src="https://evil"></iframe>',
    "<iframe srcdoc='<script>alert(1)</script>'>",
    '<object data="x"><param name=a></object>',
    '<embed src="x">',
    '<form action="https://evil"><input name=a><button formaction=//e>go</button></form>',
    '<meta http-equiv="refresh" content="0;url=//evil">',
    '<base href="//evil/">',
    '<link rel="stylesheet" href="//evil/x.css">',
    "<style>body{display:none}</style>",
    "<svg onload=alert(1)><script>alert(1)</script></svg>",
    '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
    "<math><mtext><script>alert(1)</script></mtext></math>",
    "<template><script>alert(1)</script></template>",
    '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
    "<textarea></textarea><img src=x onerror=alert(1)>",
    "<title><img src=x onerror=alert(1)></title>",
    "<xmp><img src=x onerror=alert(1)></xmp>",
    "<plaintext><img src=x onerror=alert(1)>",
    "<!--<script>alert(1)</script>-->",
    "<!--><script>alert(1)</script>",
    "<!--[if IE]><script>alert(1)</script><![endif]-->",
    "<![CDATA[<script>alert(1)</script>]]>",
    "<?xml ?><script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "<img/src=x/onerror=alert(1)>",
    '<img src="/a.png" onerror=alert(1) onload="x">',
    '<img src="/a.png"onerror=alert(1)>',
    "<p onclick=alert(1) onmouseover='alert(2)' ONFOCUS=\"x\">t</p>",
    '<div style="background:url(javascript:alert(1))" class="x" id="y">t</div>',
    "<a href=# onmouseover=alert(1)>x</a>",
    "<b <script>alert(1)</script>>x</b>",
    '<a href="x" "onclick=alert(1)>x</a>',
    "<p>a</p></div></main><script>alert(1)</script>",
    "<<script>alert(1)//<</script>",
    "<script\n>alert(1)</script\n>",
    "<script\u0000>alert(1)</script>",
    "<sc\u0000ript>alert(1)</script>",
    "<details open ontoggle=alert(1)>x</details>",
    "<marquee onstart=alert(1)>x</marquee>",
    "<video><source onerror=alert(1)></video>",
    "<button formaction=javascript:alert(1)>x</button>",
    "<input autofocus onfocus=alert(1)>",
  ];
  for (const vector of vectors) {
    const out = sanitizeHtml(vector);
    assertCanonical(out);
    assert.doesNotMatch(
      out,
      /<\/?(script|iframe|object|embed|form|meta|base|link|style|svg|math|template|input|button|details|video|source|marquee)/i,
      `${vector} -> ${out}`,
    );
    assert.doesNotMatch(out, /\bon[a-z]+\s*=/i, `${vector} -> ${out}`);
    assert.doesNotMatch(out, /javascript:/i, `${vector} -> ${out}`);
  }
});

test("malformed markup is balanced and cannot escape its container", () => {
  assert.equal(sanitizeHtml("<p>a<b>b"), "<p>a<b>b</b></p>");
  assert.equal(sanitizeHtml("</p></div>x"), "x");
  assert.equal(
    sanitizeHtml("<a href='/x'>a<em>b</a>c"),
    '<a href="/x" rel="noopener noreferrer">a<em>b</em></a>c',
  );
  assert.equal(sanitizeHtml("a <b"), "a ");
  assert.equal(sanitizeHtml('<a href="https://x.co'), "");
  assert.equal(
    sanitizeHtml("1 < 2 > 0 & 3 <3 <"),
    "1 &lt; 2 &gt; 0 &amp; 3 &lt;3 &lt;",
  );
  assert.equal(sanitizeHtml("x\u0000y"), "xy");
  const deep = "<div>".repeat(5000) + "x";
  const out = sanitizeHtml(deep);
  assert.ok(out.startsWith("<div>") && out.includes("x"));
  assert.equal(
    (out.match(/<div>/g) ?? []).length,
    (out.match(/<\/div>/g) ?? []).length,
  );
  assert.ok(out.length < 1000, "nesting is capped");
});

test("entities are preserved in text and cannot form markup", () => {
  assert.equal(
    sanitizeHtml("&lt;script&gt;alert(1)&lt;/script&gt;"),
    "&lt;script&gt;alert(1)&lt;/script&gt;",
  );
  assert.equal(
    sanitizeHtml("AT&T &copy; &#169; &#xA9; &bogus"),
    "AT&amp;T &copy; &#169; &#xA9; &amp;bogus",
  );
  assert.equal(
    sanitizeHtml('<img src="/a.png" alt="&lt;b&gt;&quot;x">'),
    '<img src="/a.png" alt="&lt;b&gt;&quot;x">',
  );
});

test("headings are normalised into the h2-h4 range and unknown tags keep their text", () => {
  assert.equal(
    sanitizeHtml("<h1>A</h1><h5>B</h5><h6>C</h6>"),
    "<h2>A</h2><h4>B</h4><h4>C</h4>",
  );
  assert.equal(
    sanitizeHtml(
      "<center><font color=red>hi</font></center><table><tr><td>cell</td></tr></table>",
    ),
    "hicell",
  );
  assert.equal(
    sanitizeHtml('<img src="/a.png" width="10px" height="0">'),
    '<img src="/a.png" alt="">',
  );
});

test("sanitizedHtmlToText yields a capped plain-text excerpt", () => {
  assert.equal(
    sanitizedHtmlToText("<h2>Hi</h2><p>A &amp; <b>B</b></p><p>C</p>"),
    "Hi A & B C",
  );
  const long = sanitizedHtmlToText(`<p>${"word ".repeat(100)}</p>`, 50);
  assert.ok(long.length <= 50 && long.endsWith("…"));
});
