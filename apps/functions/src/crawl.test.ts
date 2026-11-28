import assert from "node:assert/strict";
import test from "node:test";
import type { CrawlPage, FetchPage } from "./crawl.ts";
import { discoverCrawlUrls } from "./crawl.ts";

type PageMap = Record<string, CrawlPage>;

function fakeFetch(pages: PageMap, calls: string[] = []): FetchPage {
  return async (url) => {
    calls.push(url);
    const page = pages[url];
    if (!page) throw new Error(`No page for ${url}`);
    return page;
  };
}

const page = (body: string, finalUrl?: string): CrawlPage => ({
  body,
  finalUrl: finalUrl ?? "https://example.com/",
});

test("exact mode returns the normalized root without fetching", async () => {
  const calls: string[] = [];
  const found = await discoverCrawlUrls(
    "https://example.com/docs",
    "exact",
    10,
    fakeFetch({}, calls),
  );
  assert.deepEqual(found, [{ url: "https://example.com/docs", title: null }]);
  assert.deepEqual(calls, []);
});

test("rejects invalid root URLs: non-http, credentials and malformed", async () => {
  const fetchPage = fakeFetch({});
  for (const root of [
    "javascript:alert(1)",
    "ftp://example.com/",
    "https://user:pass@example.com/",
    "not a url",
  ]) {
    await assert.rejects(
      discoverCrawlUrls(root, "exact", 10, fetchPage),
      /valid http or https address/,
    );
  }
});

test("domain mode follows in-scope links, parses titles and dedupes", async () => {
  const calls: string[] = [];
  const fetchPage = fakeFetch(
    {
      "https://example.com/": page(
        `<html><head><title>Home page</title></head><body>
          <a href="/about">About</a><a href="/about">Again</a>
          <a href="/docs/page">Docs</a>
          <a href="https://other.test/x">Elsewhere</a>
          <a href="mailto:hi@example.com">Mail</a>
        </body></html>`,
      ),
      "https://example.com/about": page(
        "<html><head><title>About Us</title></head><body>About</body></html>",
        "https://example.com/about",
      ),
      "https://example.com/docs/page": page(
        "<html><head><title>Docs & Guide</title></head><body>Docs</body></html>",
        "https://example.com/docs/page",
      ),
    },
    calls,
  );
  const found = await discoverCrawlUrls(
    "https://example.com/",
    "domain",
    10,
    fetchPage,
  );
  assert.deepEqual(found, [
    { url: "https://example.com/", title: "Home page" },
    { url: "https://example.com/about", title: "About Us" },
    { url: "https://example.com/docs/page", title: "Docs & Guide" },
  ]);
  assert.ok(calls.includes("https://example.com/sitemap.xml"));
  assert.ok(!calls.includes("https://other.test/x"));
  assert.equal(
    calls.filter((url) => url === "https://example.com/about").length,
    1,
  );
});

test("path mode stays under the root path and normalizes links", async () => {
  const calls: string[] = [];
  const fetchPage = fakeFetch(
    {
      "https://example.com/docs/": page(
        `<html><head><title>Docs home</title></head><body>
          <a href="a">A</a>
          <a href="/docs/b?x=1#section">B</a>
          <a href="/other">Out</a>
          <a href="/docs/../secret">Traversal</a>
          <a href="https://elsewhere.test/docs/x">Cross origin</a>
        </body></html>`,
        "https://example.com/docs/",
      ),
      "https://example.com/docs/a": page(
        "<title>Page A</title>",
        "https://example.com/docs/a",
      ),
      "https://example.com/docs/b?x=1": page(
        "<title>Page B</title>",
        "https://example.com/docs/b?x=1",
      ),
    },
    calls,
  );
  const found = await discoverCrawlUrls(
    "https://example.com/docs/",
    "path",
    10,
    fetchPage,
  );
  assert.deepEqual(found, [
    { url: "https://example.com/docs/", title: "Docs home" },
    { url: "https://example.com/docs/a", title: "Page A" },
    { url: "https://example.com/docs/b?x=1", title: "Page B" },
  ]);
  assert.ok(!calls.includes("https://example.com/other"));
  assert.ok(!calls.includes("https://example.com/secret"));
  assert.ok(!calls.includes("https://elsewhere.test/docs/x"));
});

test("rejects invalid discovered links and out-of-scope redirect targets", async () => {
  const calls: string[] = [];
  const fetchPage = fakeFetch(
    {
      "https://example.com/": page(
        `<html><body>
          <a href="javascript:alert(1)">JS</a>
          <a href="https://user:pass@example.com/private">Credentials</a>
          <a href="//evil.test/x">Protocol relative</a>
          <a href="/safe">Safe</a>
        </body></html>`,
      ),
      "https://example.com/safe": page(
        "<title>Safe</title>",
        "https://evil.test/redirected",
      ),
    },
    calls,
  );
  const found = await discoverCrawlUrls(
    "https://example.com/",
    "domain",
    10,
    fetchPage,
  );
  assert.deepEqual(found, [{ url: "https://example.com/", title: null }]);
  assert.ok(!calls.includes("https://user:pass@example.com/private"));
  assert.ok(!calls.includes("https://evil.test/x"));
});

test("prefers the origin sitemap, scoped and capped, without fetching pages", async () => {
  const calls: string[] = [];
  const fetchPage = fakeFetch(
    {
      "https://example.com/sitemap.xml": page(
        `<sitemapindex>
          <sitemap><loc>https://example.com/a</loc></sitemap>
          <sitemap><loc>https://example.com/a</loc></sitemap>
          <sitemap><loc>https://example.com/b</loc></sitemap>
          <sitemap><loc>https://other.test/c</loc></sitemap>
          <sitemap><loc>javascript:alert(1)</loc></sitemap>
        </sitemapindex>`,
      ),
    },
    calls,
  );
  const found = await discoverCrawlUrls(
    "https://example.com/",
    "domain",
    2,
    fetchPage,
  );
  assert.deepEqual(found, [
    { url: "https://example.com/a", title: null },
    { url: "https://example.com/b", title: null },
  ]);
  assert.deepEqual(calls, ["https://example.com/sitemap.xml"]);
});

test("falls back to link discovery when the sitemap has no in-scope URLs", async () => {
  const calls: string[] = [];
  const fetchPage = fakeFetch(
    {
      "https://example.com/sitemap.xml": page("<urlset></urlset>"),
      "https://example.com/": page(
        '<title>Root</title><a href="/one">One</a><a href="/two">Two</a>',
        "https://example.com/",
      ),
      "https://example.com/one": page(
        "<title>One</title>",
        "https://example.com/one",
      ),
      "https://example.com/two": page(
        "<title>Two</title>",
        "https://example.com/two",
      ),
    },
    calls,
  );
  const found = await discoverCrawlUrls(
    "https://example.com/",
    "domain",
    2,
    fetchPage,
  );
  assert.deepEqual(found, [
    { url: "https://example.com/", title: "Root" },
    { url: "https://example.com/one", title: "One" },
  ]);
  assert.ok(calls.includes("https://example.com/sitemap.xml"));
  assert.ok(
    !calls.includes("https://example.com/two"),
    "maxPages stops the crawl",
  );
});
