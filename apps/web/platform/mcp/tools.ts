import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AnySchema } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { createRouterClient } from "@orpc/server";
import { hasMcpScope } from "@systemcraft/shared";
import type { AppClient } from "@/lib/orpc/client";
import type { BaseContext } from "@/lib/orpc/procedures";
import { router } from "@/lib/orpc/router";
import { discoverMcpTools, type UnknownRecord } from "./discovery";
import { mcpAuthOverrideForWorkspace, type McpAuthOverride } from "./context";
import type { McpPrincipal } from "./token";

function toolError(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

/** MCP output must not contain credentials that authorise separate endpoints. */
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "webhookUrl")
        .map(([key, child]) => [key, redact(child)]),
    );
  }
  return value;
}

function serialize(value: unknown): string {
  return JSON.stringify(redact(value), null, 2) ?? "null";
}

/** Registers one in-process oRPC-backed tool per owner-scoped procedure. */
export async function createMcpServer(
  principal: McpPrincipal,
): Promise<McpServer | null> {
  const override: McpAuthOverride | null = await mcpAuthOverrideForWorkspace(
    principal.workspaceId,
  );
  if (!override) return null;

  const client: AppClient = createRouterClient(router, {
    context: async (): Promise<BaseContext> => ({
      headers: new Headers(),
      authOverride: override,
    }),
  });

  const server = new McpServer(
    { name: "systemcraft", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  for (const tool of discoverMcpTools()) {
    server.registerTool(
      tool.name,
      {
        description:
          tool.summary ??
          `${tool.name.replaceAll("_", " ")} in the ${tool.domain} domain.`,
        ...(tool.schema !== null
          ? { inputSchema: tool.schema as AnySchema }
          : {}),
        annotations: {
          title: tool.name,
          readOnlyHint: !tool.isWrite,
          destructiveHint: tool.isDestructive,
        },
      },
      async (args: unknown) => {
        if (
          typeof args === "object" &&
          args !== null &&
          "workspaceId" in args
        ) {
          return toolError(
            "workspaceId is taken from the token, not tool arguments.",
          );
        }
        if (tool.isWrite && !hasMcpScope(principal.scopes, tool.domain)) {
          return toolError(
            `This token is missing the ${tool.capability} scope.`,
          );
        }
        try {
          const target = tool.path.reduce<unknown>(
            (current, key) => (current as UnknownRecord)[key],
            client,
          );
          if (typeof target !== "function") {
            return toolError(`Procedure ${tool.name} is unavailable.`);
          }
          const result = await (target as (input: unknown) => Promise<unknown>)(
            args,
          );
          return {
            content: [{ type: "text" as const, text: serialize(result) }],
          };
        } catch (error) {
          return toolError(
            error instanceof Error ? error.message : "Tool call failed.",
          );
        }
      },
    );
  }

  return server;
}
