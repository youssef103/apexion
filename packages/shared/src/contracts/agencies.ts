import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import { agencyMemberSchema } from "../schemas/agencies";
import { businessNameSchema, workspaceSchema } from "../schemas/workspace";

export const agencySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type AgencySummary = z.infer<typeof agencySummarySchema>;

export const assignableAgencyRoleSchema = z.union([
  z.object({ builtInRole: z.enum(["admin", "member"]) }),
  z.object({ roleId: z.string().min(1) }),
]);
export type AssignableAgencyRole = z.infer<typeof assignableAgencyRoleSchema>;

export const inviteAgencyMemberSchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1),
  role: assignableAgencyRoleSchema,
});
export const updateAgencyMemberRoleSchema = z.object({
  memberId: z.string().min(1),
  role: assignableAgencyRoleSchema,
});
export const removeAgencyMemberSchema = z.object({
  memberId: z.string().min(1),
});
export const selectAgencySchema = z.object({ agencyId: z.string().min(1) });

export const agenciesContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agencies",
        summary: "List the agencies the signed-in user belongs to",
        tags: ["Agencies"],
      }),
    )
    .output(z.array(agencySummarySchema)),
  get: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agencies/current",
        summary: "Get the agency selected for the current session",
        tags: ["Agencies"],
      }),
    )
    .output(agencySummarySchema),
  listWorkspaces: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agencies/current/workspaces",
        summary: "List the workspaces owned by the selected agency",
        tags: ["Agencies"],
      }),
    )
    .output(z.array(workspaceSchema)),
  createWorkspace: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agencies/current/workspaces",
        summary: "Create a workspace owned by the selected agency",
        tags: ["Agencies"],
      }),
    )
    .input(z.object({ name: businessNameSchema }))
    .output(workspaceSchema),
  select: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agencies/select",
        summary: "Choose which agency the session acts in",
        tags: ["Agencies"],
      }),
    )
    .input(selectAgencySchema)
    .output(z.object({ ok: z.literal(true) })),
  listMembers: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/agencies/current/members",
        summary: "List the selected agency's members and owner",
        tags: ["Agencies"],
      }),
    )
    .output(
      z.object({
        members: z.array(agencyMemberSchema),
        owner: z.object({ userId: z.string(), name: z.string() }).nullable(),
      }),
    ),
  inviteMember: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/agencies/current/members",
        summary: "Add a member to the selected agency",
        tags: ["Agencies"],
      }),
    )
    .input(inviteAgencyMemberSchema)
    .output(agencyMemberSchema),
  updateMemberRole: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/agencies/current/members/{memberId}/role",
        summary: "Change an agency member's role",
        description: "The sole owner's role can't be changed.",
        tags: ["Agencies"],
      }),
    )
    .input(updateAgencyMemberRoleSchema)
    .output(agencyMemberSchema),
  removeMember: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/agencies/current/members/{memberId}",
        summary: "Remove a member from the selected agency",
        description: "The sole owner can't be removed.",
        tags: ["Agencies"],
      }),
    )
    .input(removeAgencyMemberSchema)
    .output(z.object({ ok: z.literal(true) })),
};

const platformWorkspaceSchema = workspaceSchema.extend({
  agencyId: z.string().nullable(),
});

export const platformContract = {
  getCurrent: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/platform/current",
        summary: "Get the signed-in platform superadmin",
        tags: ["Platform"],
      }),
    )
    .output(
      z.object({
        userId: z.string(),
        name: z.string(),
        email: z.string(),
      }),
    ),
  listAdmins: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/platform/admins",
        summary: "List platform superadmins",
        tags: ["Platform"],
      }),
    )
    .output(z.array(z.object({ userId: z.string(), createdAt: z.string() }))),
  setAdmin: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/platform/admins/{userId}",
        summary: "Grant or revoke platform superadmin access",
        tags: ["Platform"],
      }),
    )
    .input(z.object({ userId: z.string().min(1), enabled: z.boolean() }))
    .output(z.object({ ok: z.literal(true) })),
  listAgencies: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/platform/agencies",
        summary: "List every agency on the platform",
        tags: ["Platform"],
      }),
    )
    .output(z.array(agencySummarySchema)),
  listWorkspaces: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/platform/workspaces",
        summary: "List every workspace on the platform",
        tags: ["Platform"],
      }),
    )
    .output(z.array(platformWorkspaceSchema)),
  suspendAgency: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/platform/agencies/{agencyId}/suspend",
        summary: "Record a platform suspension for an agency",
        tags: ["Platform"],
      }),
    )
    .input(
      z.object({
        agencyId: z.string().min(1),
        reason: z.string().trim().max(200).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
  suspendWorkspace: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/platform/workspaces/{workspaceId}/suspend",
        summary: "Record a platform suspension for a workspace",
        tags: ["Platform"],
      }),
    )
    .input(
      z.object({
        workspaceId: z.string().min(1),
        reason: z.string().trim().max(200).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
};
