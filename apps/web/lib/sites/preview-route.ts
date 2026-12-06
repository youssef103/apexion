import {
  isPublishableSiteKind,
  publishedSitePath,
  siteDocumentSchema,
  siteFlagForKind,
  type SiteDocument,
  type SiteKind,
} from "@systemcraft/shared";
import { snapshotCsp } from "./csp";
import { isPreviewableSiteKind } from "./preview";
import {
  documentForPreview,
  injectPreviewChrome,
  pickPreviewSnapshot,
  rewritePreviewLinks,
  stripSubmitTokens,
  type PreviewChrome,
  type PreviewSnapshot,
} from "./preview-render";

/** The slice of a stored Sites object the preview reads. */
export type PreviewObject = {
  id: string;
  workspaceId: string;
  kind: SiteKind;
  slug: string;
  publishedVersion: number | null;
  document: unknown;
};

export type PreviewDeps<T extends PreviewObject = PreviewObject> = {
  /** The signed-in, email-verified user, or null. */
  getSessionUser(): Promise<{ id: string } | null>;
  /** The workspace the caller acts in: tenant session first, else membership. */
  resolveWorkspaceId(headers: Headers, userId: string): Promise<string | null>;
  /** Feature flags of the workspace, keyed by flag name. */
  getFeatures(workspaceId: string): Promise<Readonly<Record<string, unknown>>>;
  /** Must filter by workspace: another workspace's id yields null. */
  getObject(workspaceId: string, id: string): Promise<T | null>;
  render(
    workspaceId: string,
    object: T,
    document: SiteDocument,
  ): Promise<PreviewSnapshot[]>;
  chrome(kind: SiteKind): Promise<PreviewChrome>;
  nonce(): string;
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff",
} as const;

function plain(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": "text/plain; charset=utf-8",
    },
  });
}

const notFound = () => plain(404, "Not found");

/**
 * Authenticated draft preview of one Sites object. Another workspace's id,
 * a disabled feature and a kind with nothing to render are all a plain 404, so
 * the route never reveals whether an id exists elsewhere.
 */
export async function handlePreviewRequest<T extends PreviewObject>(
  request: Request,
  objectId: string,
  deps: PreviewDeps<T>,
): Promise<Response> {
  if (!UUID.test(objectId)) return notFound();
  const user = await deps.getSessionUser();
  if (!user) return plain(401, "Sign in to preview this page.");
  const workspaceId = await deps.resolveWorkspaceId(request.headers, user.id);
  if (!workspaceId) return notFound();
  const object = await deps.getObject(workspaceId, objectId);
  if (!object || object.workspaceId !== workspaceId) return notFound();
  const features = await deps.getFeatures(workspaceId);
  if (!features[siteFlagForKind(object.kind)]) return notFound();

  const url = new URL(request.url);

  if (url.searchParams.get("live") === "1") {
    if (
      !isPublishableSiteKind(object.kind) ||
      object.publishedVersion === null
    ) {
      return notFound();
    }
    return new Response(null, {
      status: 307,
      headers: {
        ...PRIVATE_HEADERS,
        location: publishedSitePath(workspaceId, object.kind, object.slug),
      },
    });
  }

  if (!isPreviewableSiteKind(object.kind)) return notFound();
  const parsed = siteDocumentSchema.safeParse(object.document);
  if (!parsed.success) return plain(422, "This draft can't be previewed.");

  const base = publishedSitePath(workspaceId, object.kind, object.slug);
  const snapshots = await deps.render(
    workspaceId,
    object,
    documentForPreview(parsed.data),
  );
  const requested = url.searchParams.get("page");
  if (requested && requested.length > 200) return notFound();
  const page = pickPreviewSnapshot(snapshots, base, requested);
  if (!page) return notFound();

  const chrome = await deps.chrome(object.kind);
  const html = injectPreviewChrome(
    stripSubmitTokens(
      rewritePreviewLinks(page.html, snapshots, base, object.id),
    ),
    chrome,
  );
  const nonce = deps.nonce();
  return new Response(html.replaceAll("__SC_NONCE__", nonce), {
    status: 200,
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": snapshotCsp(nonce),
      "referrer-policy": "no-referrer",
    },
  });
}
