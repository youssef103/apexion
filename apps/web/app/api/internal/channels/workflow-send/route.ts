import { handleWorkflowSendMessage } from "@/lib/channels/workflow-send";

export const runtime = "nodejs";

/** Called by the jobs function for a workflow SMS or WhatsApp step; signed with FUNCTIONS_SECRET. */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 20_000) return new Response(null, { status: 413 });
  const result = await handleWorkflowSendMessage(
    raw,
    request.headers.get("x-systemcraft-signature"),
  );
  if (result === "unauthorized") return new Response(null, { status: 401 });
  if (result === "invalid") return new Response(null, { status: 400 });
  return Response.json(result);
}
