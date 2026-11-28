import { getTrackingByToken, recordTrackingEvent } from "@systemcraft/db";
import * as z from "zod";

export const runtime = "nodejs";

const tokenSchema = z.string().regex(/^tk_[a-f0-9]{24}$/);

const PIXEL = Uint8Array.from(
  Buffer.from(
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    "base64",
  ),
);

function bounded(value: string | null, max: number): string | null {
  if (!value) return null;
  return value.slice(0, max);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  if (!tokenSchema.safeParse(token).success) {
    return new Response(null, { status: 404 });
  }
  const settings = await getTrackingByToken(token);
  if (!settings?.enabled) {
    return new Response(PIXEL, {
      headers: {
        "Content-Type": "image/gif",
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  }

  const url = new URL(request.url);
  await recordTrackingEvent({
    workspaceId: settings.workspaceId,
    token,
    path: bounded(url.searchParams.get("path"), 2048),
    referrer: bounded(
      url.searchParams.get("ref") ?? request.headers.get("referer"),
      2048,
    ),
  });

  return new Response(PIXEL, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
