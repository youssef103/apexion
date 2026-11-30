import {
  getSnapshotByPath,
  getWorkspaceFeaturesIfExists,
} from "@systemcraft/db";
import { SITE_AREAS } from "@systemcraft/shared";
import { randomBytes } from "node:crypto";
import { snapshotCsp } from "@/lib/sites/csp";

export const dynamic = "force-dynamic";

/**
 * Serves immutable published snapshots by workspace + slug path. The nonce is
 * generated per response and swapped into the stored HTML, so the CSP stays
 * strict even though a published form needs a small submit script.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const snapshotPath = `/s/${path.join("/")}`;
  if (snapshotPath.length > 500 || path.length < 3) {
    return new Response("Not found", { status: 404 });
  }
  const workspaceId = path[0]!;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(workspaceId)) {
    return new Response("Not found", { status: 404 });
  }
  const area = SITE_AREAS.find((candidate) => candidate.kind === path[1]);
  if (!area) {
    return new Response("Not found", { status: 404 });
  }
  const features = await getWorkspaceFeaturesIfExists(workspaceId);
  if (!features || !features[area.flag]) {
    return new Response("Not found", { status: 404 });
  }
  const html = await getSnapshotByPath(
    workspaceId,
    area.kind,
    path[2]!,
    snapshotPath,
  );
  if (html === null) {
    return new Response("Not found", { status: 404 });
  }

  const suppliedNonce = request.headers.get("x-snapshot-nonce");
  // The rewrite proxy passes its nonce through an internal header. A direct
  // request can supply that header too, so only accept a strict base64 value;
  // never reflect arbitrary header text into HTML or the CSP.
  const nonce =
    suppliedNonce && /^[A-Za-z0-9+/]{22,24}={0,2}$/.test(suppliedNonce)
      ? suppliedNonce
      : randomBytes(16).toString("base64");
  const body = html.replaceAll("__SC_NONCE__", nonce);
  const csp = snapshotCsp(nonce);

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": csp,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cache-control": "no-store",
    },
  });
}
