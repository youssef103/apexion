const TOKEN = /^tk_[a-f0-9]{24}$/;

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  if (!TOKEN.test(token)) {
    return new Response("", { status: 404 });
  }
  const origin = new URL(request.url).origin;
  const script = `(function(){var i=new Image();i.src='${origin}/api/track/${token}?path='+encodeURIComponent(location.pathname+location.search)+'&ref='+encodeURIComponent(document.referrer);})();`;
  return new Response(script, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
