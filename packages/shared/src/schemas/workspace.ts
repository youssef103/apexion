import * as z from "zod";
import { capabilitySchema } from "./capabilities";

export const businessNameSchema = z
  .string()
  .trim()
  .min(1, { error: "Enter your business name." })
  .max(80, { error: "Keep the name under 80 characters." });

export const createWorkspaceSchema = z.object({ name: businessNameSchema });
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceProfileSchema = z.object({
  name: businessNameSchema,
  legalBusinessName: z.string().trim().max(120).nullable(),
  businessEmail: z.email().nullable(),
  businessPhone: z.string().trim().max(40).nullable(),
  website: z.url().nullable(),
  businessNiche: z.string().trim().max(80).nullable(),
  brandedDomain: z.string().trim().max(160).nullable(),
  registrationNumber: z.string().trim().max(80).nullable(),
  platformLanguage: z.string().trim().min(2).max(20),
  logoUrl: z.string().max(3_500_000).nullable(),
  currency: z.string().trim().min(3).max(3),
  timeZone: z.string().trim().min(1).max(80),
  addressStreet: z.string().trim().max(160).nullable(),
  addressCity: z.string().trim().max(80).nullable(),
  addressState: z.string().trim().max(80).nullable(),
  addressPostalCode: z.string().trim().max(20).nullable(),
  addressCountry: z.string().trim().max(80).nullable(),
});
export type WorkspaceProfile = z.infer<typeof workspaceProfileSchema>;

export const saveWorkspaceProfileSchema = workspaceProfileSchema.partial();
export type SaveWorkspaceProfileInput = z.infer<
  typeof saveWorkspaceProfileSchema
>;

export const ownerSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  avatarUrl: z.string(),
});
export type Owner = z.infer<typeof ownerSchema>;

export const currentOwnerAgencySchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const currentOwnerSchema = z.object({
  owner: ownerSchema,
  workspace: workspaceSchema,
  role: z.string(),
  capabilities: z.array(capabilitySchema),
  isSuperadmin: z.boolean(),
  agency: currentOwnerAgencySchema.nullable(),
  impersonating: z.boolean(),
});
export type CurrentOwner = z.infer<typeof currentOwnerSchema>;
