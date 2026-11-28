import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import { capabilitySchema } from "../schemas/capabilities";

export const tenantSessionSchema = z.object({
  kind: z.enum(["workspace", "agency"]),
  workspaceId: z.string().nullable(),
  agencyId: z.string().nullable(),
  expiresAt: z.string(),
  impersonating: z.literal(true),
  capabilities: z.array(capabilitySchema),
});
export type TenantSessionView = z.infer<typeof tenantSessionSchema>;

export const enterTenantWorkspaceSchema = z.object({
  workspaceId: z.string().min(1),
  reason: z.string().trim().max(200).optional(),
});
export const enterTenantAgencySchema = z.object({
  agencyId: z.string().min(1),
  reason: z.string().trim().max(200).optional(),
});

export const tenantSessionViewSchema = z.object({
  kind: z.enum(["workspace", "agency"]),
  actorName: z.string(),
  workspaceName: z.string().nullable(),
  agencyName: z.string().nullable(),
  expiresAt: z.string(),
  isSuperadmin: z.boolean(),
  impersonating: z.literal(true),
});
export type ActiveTenantSessionView = z.infer<typeof tenantSessionViewSchema>;

export const tenantContract = {
  getSession: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/tenant/current",
        summary: "Get the active tenant session without requiring a workspace",
        tags: ["Tenant"],
      }),
    )
    .output(tenantSessionViewSchema.nullable()),
  enterWorkspace: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/tenant/enter-workspace",
        summary: "Enter a workspace in an agency as an invited operator",
        description:
          "Issues a 60-minute, audited tenant session. The workspace id is taken from this request only to choose the tenant; every later workspace id comes from the session.",
        tags: ["Tenant"],
      }),
    )
    .input(enterTenantWorkspaceSchema)
    .output(tenantSessionSchema),
  enterAgency: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/tenant/enter-agency",
        summary: "Enter an agency as a platform superadmin",
        tags: ["Tenant"],
      }),
    )
    .input(enterTenantAgencySchema)
    .output(tenantSessionSchema),
  exit: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/tenant/exit",
        summary: "End the tenant session and clear its cookie",
        tags: ["Tenant"],
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
};
