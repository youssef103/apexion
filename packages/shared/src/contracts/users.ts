import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors } from "../errors";
import {
  acceptInvitationSchema,
  inviteMemberSchema,
  removeMemberSchema,
  updateMemberProfileSchema,
  updateMemberRoleSchema,
  workspaceInvitationSchema,
  workspaceMemberSchema,
} from "../schemas/users";

export const usersContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/users",
        summary: "List workspace members and pending invitations",
        tags: ["Users"],
      }),
    )
    .output(
      z.object({
        members: z.array(workspaceMemberSchema),
        invitations: z.array(workspaceInvitationSchema),
      }),
    ),
  invite: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/users/invite",
        summary: "Invite a member to the workspace",
        tags: ["Users"],
      }),
    )
    .input(inviteMemberSchema)
    .output(workspaceInvitationSchema),
  updateRole: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/users/{memberId}/role",
        summary: "Change a member's role",
        tags: ["Users"],
      }),
    )
    .input(updateMemberRoleSchema)
    .output(workspaceMemberSchema),
  remove: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/users/{memberId}",
        summary: "Remove a member from the workspace",
        tags: ["Users"],
      }),
    )
    .input(removeMemberSchema)
    .output(z.object({ ok: z.literal(true) })),
  updateProfile: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/users/{memberId}/profile",
        summary: "Update a member's name and avatar",
        tags: ["Users"],
      }),
    )
    .input(updateMemberProfileSchema)
    .output(workspaceMemberSchema),
  acceptInvitation: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/users/invitations/accept",
        summary: "Accept a workspace invitation",
        tags: ["Users"],
      }),
    )
    .input(acceptInvitationSchema)
    .output(workspaceMemberSchema),
};
