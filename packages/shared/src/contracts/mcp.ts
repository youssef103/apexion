import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { ownerErrors } from "../errors";
import {
  createMcpTokenResultSchema,
  createMcpTokenSchema,
  listMcpTokensResultSchema,
  revokeMcpTokenResultSchema,
  revokeMcpTokenSchema,
} from "../schemas/mcp";
import { capabilitySchema } from "../schemas/capabilities";

const tag = "MCP";

/** Token management for the workspace's MCP integration. */
export const mcpContract = {
  scopes: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mcp/scopes",
        summary: "List the capabilities an MCP token can be granted",
        tags: [tag],
      }),
    )
    .output(z.array(capabilitySchema)),
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mcp/tokens",
        summary: "List the workspace's MCP tokens, newest first",
        tags: [tag],
      }),
    )
    .output(listMcpTokensResultSchema),
  create: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mcp/tokens",
        summary: "Issue an MCP token; the plaintext is returned once",
        tags: [tag],
      }),
    )
    .input(createMcpTokenSchema)
    .output(createMcpTokenResultSchema),
  revoke: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mcp/tokens/{id}/revoke",
        summary: "Revoke an MCP token",
        tags: [tag],
      }),
    )
    .input(revokeMcpTokenSchema)
    .output(revokeMcpTokenResultSchema),
};
