import * as z from "zod";
import { capabilitySchema } from "./capabilities.ts";

export const MCP_TOKEN_PREFIX = "scmc_";

/** `scmc_<signed JWT>`: header.payload.HMAC, all base64url. */
export const mcpTokenSchema = z
  .string()
  .regex(/^scmc_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, {
    error: "Enter a valid MCP token.",
  });

export const mcpTokenNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Give the token a name." })
  .max(120, { error: "Keep the name under 120 characters." });

export const mcpScopesSchema = z
  .array(capabilitySchema)
  .refine((scopes) => new Set(scopes).size === scopes.length, {
    error: "Scopes must not contain duplicates.",
  })
  .refine((scopes) => !scopes.includes("platform.manage"), {
    error: "Platform-wide access cannot be granted to a workspace token.",
  });
export type McpScopes = z.infer<typeof mcpScopesSchema>;

export const revokeMcpTokenSchema = z.object({ id: z.string().uuid() });
export type RevokeMcpTokenInput = z.infer<typeof revokeMcpTokenSchema>;

export const mcpTokenRecordSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  name: z.string(),
  scopes: z.array(capabilitySchema),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type McpTokenRecordSchema = z.infer<typeof mcpTokenRecordSchema>;

export const createMcpTokenSchema = z.object({
  name: mcpTokenNameSchema,
  scopes: mcpScopesSchema,
});

export const createMcpTokenResultSchema = z.object({
  token: mcpTokenSchema,
  record: mcpTokenRecordSchema,
});

export const listMcpTokensResultSchema = z.object({
  tokens: z.array(mcpTokenRecordSchema),
});

export const revokeMcpTokenResultSchema = z.object({ ok: z.literal(true) });
