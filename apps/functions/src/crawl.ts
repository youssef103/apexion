import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { discoveredUrlsFromSitemap } from "./knowledge-extra.ts";

/**
 * Pure URL discovery for website sources. This module never fetches: the
 * caller injects `fetchPage`, and every candidate is validated as credential-
 * free http(s) and scoped to the root before it can be returned or followed.
 */

export type CrawlMode = "exact" | "path" | "domain";
export type CrawlPage = { body: string; finalUrl: string };
export type FetchPage = (url: string) => Promise<CrawlPage>;
export type DiscoveredCrawlUrl = { url: string; title: string | null };

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;
type Scope = { origin: string; pathPrefix: string | null };

const INVALID_URL_MESSAGE = "Enter a valid http or https address.";

function normalizeUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  url.hash = "";
  return url;
}

function scopeFor(root: URL, mode: CrawlMode): Scope {
  return {
    origin: root.origin,
    // A trailing slash on the root path is the same directory.
    pathPrefix: mode === "path" ? root.pathname.replace(/\/+$/, "") : null,
  };
}

function inScope(url: URL, scope: Scope): boolean {
  if (url.origin !== scope.origin) return false;
  if (scope.pathPrefix === null) return true;
  const path = url.pathname;
  return path === scope.pathPrefix || path.startsWith(`${scope.pathPrefix}/`);
}

function resolveInScope(raw: string, base: URL, scope: Scope): string | null {
  let absolute: URL;
  try {
    absolute = new URL(raw, base);
  } catch {
    return null;
  }
  const normalized = normalizeUrl(absolute.href);
  if (!normalized || !inScope(normalized, scope)) return null;
  return normalized.href;
}

function textOf(node: Node): string {
  const parent = node as DefaultTreeAdapterTypes.ParentNode;
  if (!("childNodes" in parent) || !parent.childNodes) return "";
  const parts: string[] = [];
  for (const child of parent.childNodes) {
    if (child.nodeName === "#text" && "value" in child) parts.push(child.value);
    else parts.push(textOf(child));
  }
  return parts.join("");
}

function titleFromHtml(body: string): string | null {
  const document = parse(body);
  let title: string | null = null;
  const visit = (node: Node): void => {
    const parent = node as DefaultTreeAdapterTypes.ParentNode;
    if (!("childNodes" in parent) || !parent.childNodes) return;
    for (const child of parent.childNodes) {
      if (title) return;
      const element = "tagName" in child ? (child as Element) : null;
      if (element?.tagName === "title") {
        const text = textOf(element).replace(/\s+/g, " ").trim();
        if (text) title = text;
      }
      visit(child);
    }
  };
  visit(document);
  return title;
}

function linksFromHtml(body: string, base: URL, scope: Scope): string[] {
  const links = new Set<string>();
  const visit = (node: Node): void => {
    const parent = node as DefaultTreeAdapterTypes.ParentNode;
    if (!("childNodes" in parent) || !parent.childNodes) return;
    for (const child of parent.childNodes) {
      const element = "tagName" in child ? (child as Element) : null;
      if (element?.tagName === "a") {
        const href = element.attrs?.find((attr) => attr.name === "href")?.value;
        if (href) {
          const resolved = resolveInScope(href, base, scope);
          if (resolved) links.add(resolved);
        }
      }
      visit(child);
    }
  };
  visit(parse(body));
  return [...links];
}

async function discoverFromSitemap(
  root: URL,
  scope: Scope,
  maxPages: number,
  fetchPage: FetchPage,
): Promise<DiscoveredCrawlUrl[] | null> {
  const sitemapUrl = new URL("/sitemap.xml", root).href;
  let body: string;
  try {
    body = (await fetchPage(sitemapUrl)).body;
  } catch {
    return null;
  }
  const urls = discoveredUrlsFromSitemap(body)
    .map((loc) => resolveInScope(loc, root, scope))
    .filter((url): url is string => url !== null);
  const unique = [...new Set(urls)].slice(0, maxPages);
  return unique.length > 0 ? unique.map((url) => ({ url, title: null })) : null;
}

async function discoverFromLinks(
  root: URL,
  scope: Scope,
  maxPages: number,
  fetchPage: FetchPage,
): Promise<DiscoveredCrawlUrl[]> {
  const queue: string[] = [];
  const queued = new Set<string>([root.href]);
  const fetched = new Set<string>();
  const resultUrls = new Set<string>();
  const results: DiscoveredCrawlUrl[] = [];
  // A bounded frontier keeps one hostile page from growing the queue forever.
  const maxQueue = Math.max(maxPages * 20, 100);
  queue.push(root.href);

  while (queue.length > 0 && results.length < maxPages) {
    const current = queue.shift();
    if (!current || fetched.has(current)) continue;
    fetched.add(current);

    let page: CrawlPage;
    try {
      page = await fetchPage(current);
    } catch {
      continue;
    }
    const final = normalizeUrl(page.finalUrl);
    if (!final || !inScope(final, scope)) continue;
    const canonical = final.href;
    if (!resultUrls.has(canonical)) {
      resultUrls.add(canonical);
      results.push({ url: canonical, title: titleFromHtml(page.body) });
      if (results.length >= maxPages) break;
    }
    for (const link of linksFromHtml(page.body, final, scope)) {
      if (queued.size >= maxQueue || queued.has(link) || fetched.has(link)) {
        continue;
      }
      queued.add(link);
      queue.push(link);
    }
  }
  return results.slice(0, maxPages);
}

/**
 * The candidate URLs for a crawl, in discovery order. `exact` needs no fetch;
 * `path` and `domain` prefer the origin's sitemap, then fall back to following
 * in-scope links from the root page.
 */
export async function discoverCrawlUrls(
  rootUrl: string,
  mode: CrawlMode,
  maxPages: number,
  fetchPage: FetchPage,
): Promise<DiscoveredCrawlUrl[]> {
  const root = normalizeUrl(rootUrl);
  if (!root) throw new Error(INVALID_URL_MESSAGE);
  if (maxPages <= 0) return [];
  if (mode === "exact") return [{ url: root.href, title: null }];

  const scope = scopeFor(root, mode);
  const fromSitemap = await discoverFromSitemap(
    root,
    scope,
    maxPages,
    fetchPage,
  );
  if (fromSitemap) return fromSitemap;
  return discoverFromLinks(root, scope, maxPages, fetchPage);
}
