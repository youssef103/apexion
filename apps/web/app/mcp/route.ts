import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/platform/mcp/tools";
import { verifyMcpToken } from "@/platform/mcp/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Stateless Streamable HTTP: every request gets its own transport and a router
 * client bound to the verified token's workspace. The web-standard transport
 * is the SDK's Request/Response variant of StreamableHTTPServerTransport,
 * which is tied to Node's IncomingMessage/ServerResponse.
 */
async function handle(request: Request): Promise<Response> {
  const principal = await verifyMcpToken(request.headers.get("authorization"));
  if (!principal) {
    return Response.json(
      { error: "unauthorized" },
      {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="systemcraft-mcp"' },
      },
    );
  }

  const server = await createMcpServer(principal);
  if (!server) {
    return Response.json({ error: "workspace_unavailable" }, { status: 403 });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
