import {
  findMembershipByUserId,
  getDb,
  getMediaFile,
  getWorkspace,
} from "@systemcraft/db";
import { auth } from "@/lib/auth/server";
import { resolveTenantSession } from "@/lib/orpc/procedures";
import { isMediaFileKey, readMediaBytes } from "@/lib/storage/media-files";

export const runtime = "nodejs";

const RANGE = /^bytes=(\d+)-(\d*)$/;

function contentType(mime: string): string {
  const value = mime.toLowerCase().split(";")[0]?.trim() ?? "";
  if (
    value === "text/html" ||
    value === "image/svg+xml" ||
    value === "application/javascript" ||
    value === "text/javascript"
  ) {
    return "application/octet-stream";
  }
  if (
    value.startsWith("image/") ||
    value.startsWith("video/") ||
    value.startsWith("audio/") ||
    value.startsWith("text/") ||
    value === "application/pdf" ||
    value === "application/json"
  ) {
    return value;
  }
  return "application/octet-stream";
}

function inlineName(name: string): string {
  const fallback =
    name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "file";
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * The signed-in workspace, matching the dashboard: a tenant session wins, and
 * otherwise the caller's own membership. Never a workspace id from the URL.
 */
async function workspaceFor(
  request: Request,
  userId: string,
): Promise<string | null> {
  const tenant = await resolveTenantSession(request.headers, userId);
  const workspaceId = tenant?.session.workspaceId;
  if (workspaceId && (await getWorkspace(workspaceId))) {
    if (tenant.session.agencyId) {
      const link = await getDb()
        .orm.public.Workspace.select("agencyId")
        .where({ id: workspaceId })
        .first();
      if (link?.agencyId !== tenant.session.agencyId) return null;
    }
    return workspaceId;
  }
  const membership = await findMembershipByUserId(userId);
  return membership?.workspace.id ?? null;
}

function sliceRange(
  bytes: Uint8Array,
  header: string,
): { body: Uint8Array; contentRange: string } | null {
  const match = RANGE.exec(header);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : bytes.length - 1;
  if (start > end || start >= bytes.length) return null;
  const bounded = Math.min(end, bytes.length - 1);
  return {
    body: bytes.subarray(start, bounded + 1),
    contentRange: `bytes ${start}-${bounded}/${bytes.length}`,
  };
}

/** Owner-only bytes. A file id from another workspace is not found. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return new Response("Unauthorized", { status: 401 });
  }
  const workspaceId = await workspaceFor(request, data.user.id);
  if (!workspaceId) return new Response("Not found", { status: 404 });

  const file = await getMediaFile(workspaceId, id);
  if (!file || !isMediaFileKey(workspaceId, file.storageKey)) {
    return new Response("Not found", { status: 404 });
  }
  const bytes = await readMediaBytes(file.storageKey);
  if (!bytes) return new Response("Not found", { status: 404 });

  const ranged = request.headers.get("range");
  const slice = ranged ? sliceRange(bytes, ranged) : null;
  const body = slice?.body ?? bytes;
  return new Response(new Uint8Array(body), {
    status: slice ? 206 : 200,
    headers: {
      "Content-Type": contentType(file.mime),
      "Content-Disposition": inlineName(file.name),
      "Content-Length": String(body.byteLength),
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
      "Cache-Control": "private, no-store",
      "Accept-Ranges": "bytes",
      ...(slice ? { "Content-Range": slice.contentRange } : {}),
    },
  });
}
