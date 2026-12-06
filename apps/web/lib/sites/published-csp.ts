import { SITE_AREAS } from "@systemcraft/shared";

export function siteRouteOwnsCsp(pathname: string): boolean {
  return (
    isPublishedSnapshotPath(pathname) ||
    pathname.startsWith("/s/preview/") ||
    pathname.startsWith("/api/media/") ||
    pathname.startsWith("/api/marketing/email-preview/")
  );
}

export function isPublishedSnapshotPath(pathname: string): boolean {
  const [scope, workspaceId, kind, slug] = pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
  return (
    scope === "s" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(workspaceId ?? "") &&
    SITE_AREAS.some((area) => area.kind === kind) &&
    Boolean(slug)
  );
}

export function publishedSnapshotRequestHeaders(
  headers: Headers,
  nonce: string,
): Headers {
  const result = new Headers(headers);
  result.set("x-snapshot-nonce", nonce);
  return result;
}
