import { handlePreviewRequest } from "@/lib/sites/preview-route";
import { previewDeps } from "@/lib/sites/preview-deps";

export const dynamic = "force-dynamic";

/**
 * Authenticated draft preview of one Sites object (`/s/preview/<id>`), for the
 * editor's Preview button. The published `/s/<workspace>/...` route stays the
 * only public one; a workspace id is a UUID, so "preview" can never collide.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handlePreviewRequest(request, id, previewDeps);
}
