import { getLocale } from "next-intl/server";
import { localizedHref } from "@/i18n/links";
import { serverClient } from "@/lib/orpc/server";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("snapshot");
  if (!token || token.length > 12000)
    return new Response(null, { status: 404 });
  const report = await serverClient.dashboard
    .getReport({ token })
    .catch(() => null);
  if (!report) return new Response(null, { status: 404 });
  url.pathname = `${localizedHref("/dashboard", await getLocale())}/report`;
  url.search = new URLSearchParams({ snapshot: token, print: "1" }).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: url.toString(), "Cache-Control": "private, no-store" },
  });
}
