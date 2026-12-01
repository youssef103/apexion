import * as z from "zod";

export const memberRoleSchema = z.enum(["owner", "admin", "member"]);
export type MemberRole = z.infer<typeof memberRoleSchema>;

export const assignableMemberRoleSchema = z.enum(["admin", "member"]);

export const workspaceMemberSchema = z.object({
  id: z.string(),
  userId: z.string(),
  role: memberRoleSchema,
  name: z.string(),
  email: z.email().nullable(),
  avatarUrl: z.string().nullable(),
});
export type WorkspaceMember = z.infer<typeof workspaceMemberSchema>;

export const workspaceInvitationSchema = z.object({
  id: z.string(),
  email: z.email(),
  role: memberRoleSchema,
  neonInvitationId: z.string(),
});
export type WorkspaceInvitation = z.infer<typeof workspaceInvitationSchema>;

export const inviteMemberSchema = z.object({
  email: z.email(),
  role: assignableMemberRoleSchema,
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMemberRoleSchema = z.object({
  memberId: z.string(),
  role: assignableMemberRoleSchema,
});

export const updateMemberProfileSchema = z.object({
  memberId: z.string().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  avatarKey: z.string().nullable().optional(),
});

export const removeMemberSchema = z.object({ memberId: z.string() });

export const acceptInvitationSchema = z.object({
  invitationId: z.string(),
});
