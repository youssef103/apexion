import * as z from "zod";

/** A permission an agency built-in role or custom role can grant. */
export const capabilitySchema = z.enum([
  "agency.manage",
  "billing.manage",
  "integrations.manage",
  "users.manage",
  "settings.manage",
  "features.manage",
  "workspaces.create",
  "workspaces.access",
  "conversations.manage",
  "reports.view",
  "platform.manage",
]);
export type Capability = z.infer<typeof capabilitySchema>;

/** Built-in roles are fixed; custom roles are stored in Postgres. */
export const builtInCapabilities: Record<
  "owner" | "admin" | "member",
  Capability[]
> = {
  owner: [
    "agency.manage",
    "billing.manage",
    "integrations.manage",
    "users.manage",
    "settings.manage",
    "features.manage",
    "workspaces.create",
    "workspaces.access",
    "conversations.manage",
    "reports.view",
  ],
  admin: [
    "integrations.manage",
    "users.manage",
    "settings.manage",
    "features.manage",
    "workspaces.create",
    "workspaces.access",
    "conversations.manage",
    "reports.view",
  ],
  member: ["conversations.manage", "reports.view"],
};
