import { findMembershipByUserId } from "@systemcraft/db";
import { auth } from "@/platform/auth/server";
import { presignAttachmentDownload } from "@/platform/storage/attachments";

export const runtime = "nodejs";

/** Owner-only redirect for private conversation attachments. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
  const { key } = await params;
  const [prefix, workspaceId, folder] = key;
  if (prefix !== "workspaces" || !workspaceId || folder !== "attachments") {
    return new Response("Not found", { status: 404 });
  }
  const { data } = await auth.getSession();
  if (!data?.user?.id || !data.user.emailVerified) {
    return new Response("Unauthorized", { status: 401 });
  }
  const membership = await findMembershipByUserId(data.user.id);
  if (!membership || membership.workspace.id !== workspaceId) {
    return new Response("Not found", { status: 404 });
  }
  const url = await presignAttachmentDownload(key.join("/"));
  return Response.redirect(url, 302);
}
