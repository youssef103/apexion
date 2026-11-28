import assert from "node:assert/strict";
import test from "node:test";
import {
  HTML_TEXT_MAX_CHARS,
  SITEMAP_URL_LIMIT,
  csvToChunks,
  discoveredUrlsFromSitemap,
  encodeFaqText,
  htmlToPlainText,
} from "./knowledge-extra.ts";

test("encodeFaqText labels the question and answer as chunk content", () => {
  assert.equal(
    encodeFaqText("How do I reset it?", "Use the reset link."),
    "Q: How do I reset it?\n\nA: Use the reset link.",
  );
});

test("htmlToPlainText keeps readable text and drops head, script, style and noscript", () => {
  const page = `<html><head><title>Hidden</title><style>.x{color:red}</style></head>
    <body><script>const secret = 1;</script><noscript>Enable JS</noscript>
    <h1>Handbook</h1><p>Visible text</p><template>Invisible</template></body></html>`;
  const text = htmlToPlainText(page);
  assert.match(text, /Handbook/);
  assert.match(text, /Visible text/);
  for (const hidden of [
    "Hidden",
    "secret",
    "Enable JS",
    "Invisible",
    "color:red",
  ]) {
    assert.ok(!text.includes(hidden), `${hidden} must not survive`);
  }
});

test("htmlToPlainText neutralizes DTD and ENTITY declarations before parsing", () => {
  const page = `<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
    <html><body><p>Hello &xxe;</p></body></html>`;
  const text = htmlToPlainText(page);
  assert.match(text, /Hello/);
  assert.ok(!text.includes("file:///etc/passwd"));
  assert.ok(!text.includes("<!ENTITY"));
});

test("htmlToPlainText caps output length and tolerates empty input", () => {
  assert.equal(htmlToPlainText("<p></p>"), "");
  assert.equal(htmlToPlainText("").length, 0);
  const text = htmlToPlainText(
    `<p>${"a".repeat(HTML_TEXT_MAX_CHARS + 500)}</p>`,
  );
  assert.equal(text.length, HTML_TEXT_MAX_CHARS);
});

test("csvToChunks handles a BOM, commas, escaped quotes and embedded newlines", () => {
  const csv = `\uFEFFname,notes\r\n"Doe, Jane","Said ""hello"" and left\nnext line"\r\n`;
  const chunks = csvToChunks(csv);
  assert.equal(chunks.length, 1);
  const chunk = chunks[0];
  assert.ok(chunk);
  assert.match(chunk.content, /^name,notes\n/);
  assert.match(chunk.content, /"Doe, Jane"/);
  assert.match(chunk.content, /"Said ""hello"" and left\nnext line"/);
  assert.ok(chunk.tokenCount > 0);
});

test("csvToChunks repeats the header and respects rowsPerChunk", () => {
  const rows = Array.from({ length: 7 }, (_, i) => `${i},value ${i}`).join(
    "\n",
  );
  const chunks = csvToChunks(`id,name\n${rows}`);
  assert.equal(chunks.length, 2);
  assert.deepEqual(
    chunks.map((chunk) => chunk.content.split("\n").length - 1),
    [5, 2],
  );
  for (const chunk of chunks) assert.match(chunk.content, /^id,name\n/);
});

test("csvToChunks never exceeds maxChars", () => {
  const csv = `id,name,description\n${Array.from(
    { length: 20 },
    (_, i) => `${i},item ${i},a longer description for item ${i}`,
  ).join("\n")}`;
  for (const chunk of csvToChunks(csv, 40, 5)) {
    assert.ok(chunk.content.length <= 40, chunk.content);
  }
});

test("csvToChunks splits a single oversized row safely", () => {
  const body = "x".repeat(120);
  const chunks = csvToChunks(`id,body\n1,${body}`, 40, 5);
  assert.ok(chunks.length >= 3);
  const pieces = chunks.map((chunk) => {
    assert.ok(chunk.content.length <= 40);
    assert.match(chunk.content, /^id,body\n/);
    return chunk.content.slice("id,body\n".length);
  });
  assert.equal(pieces.join(""), `1,${body}`);
});

test("csvToChunks rejects empty input without a header row", () => {
  for (const csv of ["", "\uFEFF", "\n\n", " \r\n"]) {
    assert.throws(() => csvToChunks(csv), /header row/);
  }
});

test("discoveredUrlsFromSitemap reads urlset locs and skips other namespaces", () => {
  const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://example.com/a</loc></url>
    <url><loc>https://example.com/b?x=1&amp;y=2</loc></url>
    <url><image:loc>https://cdn.example.com/image.png</image:loc></url>
  </urlset>`;
  assert.deepEqual(discoveredUrlsFromSitemap(xml), [
    "https://example.com/a",
    "https://example.com/b?x=1&y=2",
  ]);
});

test("discoveredUrlsFromSitemap reads sitemap index locs and dedupes", () => {
  const xml = `<sitemapindex>
    <sitemap><loc>https://example.com/sitemap-1.xml</loc></sitemap>
    <sitemap><loc>https://example.com/sitemap-2.xml</loc></sitemap>
    <sitemap><loc>https://example.com/sitemap-1.xml</loc></sitemap>
  </sitemapindex>`;
  assert.deepEqual(discoveredUrlsFromSitemap(xml), [
    "https://example.com/sitemap-1.xml",
    "https://example.com/sitemap-2.xml",
  ]);
});

test("discoveredUrlsFromSitemap caps at 1000 URLs and neutralizes a DTD", () => {
  const locs = Array.from(
    { length: SITEMAP_URL_LIMIT + 5 },
    (_, i) => `<url><loc>https://example.com/p${i}</loc></url>`,
  ).join("");
  const xml = `<!DOCTYPE urlset [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
    <urlset>${locs}</urlset>`;
  const urls = discoveredUrlsFromSitemap(xml);
  assert.equal(urls.length, SITEMAP_URL_LIMIT);
  assert.ok(!urls.some((url) => url.includes("passwd")));
  assert.equal(urls[0], "https://example.com/p0");
});
