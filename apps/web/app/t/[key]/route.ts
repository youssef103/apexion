import {
  findTriggerLinkByKey,
  getWorkspaceFeaturesIfExists,
  recordTriggerLinkClick,
} from "@systemcraft/db";
import { isLocationFeatureEnabled } from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { checkSharedLimit } from "@/platform/security/shared-rate-limit";
import {
  clientIpFrom,
  hashKey,
  isAutomatedRequest,
} from "@/lib/marketing/public-redirect";

export const runtime = "nodejs";

const KEY = /^[a-z0-9]{4,32}$/i;
/** One workflow dispatch per visitor+link per window (clicks are still counted). */
const DISPATCH_WINDOW_MS = 10 * 60_000;

/**
 * Public trigger-link redirect. Records the click (for the Analyze tab) and
 * fires the workflow trigger, then 302s to the owner-defined destination.
 * Only http(s) destinations are ever redirected to. Crawlers / prefetchers
 * are redirected but neither counted nor allowed to trigger workflows.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
): Promise<Response> {
  const { key } = await params;
  if (!KEY.test(key)) return new Response("Not found", { status: 404 });
  const link = await findTriggerLinkByKey(key);
  if (!link) return new Response("Not found", { status: 404 });
  const features = await getWorkspaceFeaturesIfExists(link.workspaceId);
  if (!features || !isLocationFeatureEnabled(features, "triggerLinks")) {
    return new Response("Not found", { status: 404 });
  }
  let destination: URL;
  try {
    destination = new URL(link.url);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (destination.protocol !== "https:" && destination.protocol !== "http:") {
    return new Response("Not found", { status: 404 });
  }
  const redirect = new Response(null, {
    status: 302,
    headers: { Location: destination.toString(), "Cache-Control": "no-store" },
  });
  if (isAutomatedRequest(request.headers)) return redirect;
  try {
    const visitor = hashKey(clientIpFrom(request.headers), link.id);
    const limit = await checkSharedLimit({
      key: `trigger-link:${visitor}`,
      limit: 30,
      windowMs: 60_000,
    });
    if (!limit.allowed) return redirect;
    await recordTriggerLinkClick(
      { id: link.id, workspaceId: link.workspaceId },
      request.headers.get("referer"),
    );
    // Dedupe workflow dispatch per visitor + link; the window bucket makes the
    // key stable across instances without extra storage.
    const bucket = Math.floor(Date.now() / DISPATCH_WINDOW_MS);
    const dispatch = await checkSharedLimit({
      key: `trigger-link-dispatch:${visitor}:${bucket}`,
      limit: 1,
      windowMs: DISPATCH_WINDOW_MS,
    });
    if (dispatch.allowed) {
      await dispatchWorkflowTriggers({
        workspaceId: link.workspaceId,
        triggerKind: "triggerLinkClicked",
        contactKey: `${link.id}:${visitor.slice(0, 16)}:${bucket}`,
        data: { linkId: link.id, name: link.name, url: link.url },
      });
    }
  } catch {
    // Tracking must never block the visitor's redirect.
  }
  return redirect;
}
