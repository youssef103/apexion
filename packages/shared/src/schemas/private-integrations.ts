import * as z from "zod";
import { apiScopeIds } from "../scopes";

const scopeSchema = z.string().refine((id) => apiScopeIds.includes(id), {
  message: "Choose a valid scope.",
});

/** A workspace-owned API integration. Never carries token material. */
export const apiScopeSchema = z.object({
  id: z.string(),
  label: z.string(),
  group: z.string(),
  description: z.string(),
});

export const privateIntegrationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  scopes: z.array(scopeSchema),
  expiresAt: z.string().nullable(),
  tokenPreview: z.string(),
  createdByName: z.string(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PrivateIntegration = z.infer<typeof privateIntegrationSchema>;

export const createPrivateIntegrationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  scopes: z.array(scopeSchema).min(1, { error: "Select at least one scope." }),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type CreatePrivateIntegrationInput = z.infer<
  typeof createPrivateIntegrationSchema
>;

export const privateIntegrationIdSchema = z.object({
  id: z.string().uuid(),
});
export type PrivateIntegrationIdInput = z.infer<
  typeof privateIntegrationIdSchema
>;

/** The plaintext token exists only in this response, never in a list or a row. */
export const createPrivateIntegrationResultSchema = z.object({
  integration: privateIntegrationSchema,
  token: z.string(),
});
export type CreatePrivateIntegrationResult = z.infer<
  typeof createPrivateIntegrationResultSchema
>;
