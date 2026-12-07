import "server-only";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  findInvitationByNeonId,
  findMembershipByUserId,
  getWorkspace,
  listWorkspaceInvitations,
  listWorkspaceMembers,
  recordSettingsAudit,
  removeWorkspaceMember,
  setWorkspaceOrgId,
  updateWorkspaceMemberProfile,
  updateWorkspaceMemberRole,
} from "@systemcraft/db";
import { ForbiddenError, WorkspaceRequiredError } from "@systemcraft/shared";
import {
  acceptInvitation as acceptNeonInvitation,
  createOrganization,
  inviteMember as inviteNeonMember,
  listOrganizationMembers,
  removeMember as removeNeonMember,
  updateMemberRole as updateNeonMemberRole,
} from "@/platform/auth/organization";
import {
  managerProcedure,
  ownerProcedure,
  verifiedProcedure,
} from "../procedures";

async function requireOrg(workspaceId: string): Promise<string> {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) throw new WorkspaceRequiredError();
  if (workspace.neonAuthOrgId) return workspace.neonAuthOrgId;
  const orgId = await createOrganization({
    name: workspace.name,
    slug: `workspace-${workspace.id}`,
    workspaceId: workspace.id,
  });
  await setWorkspaceOrgId(workspace.id, orgId);
  return orgId;
}

function toMember(member: {
  id: string;
  userId: string;
  role: "owner" | "admin" | "member";
  name: string;
  avatarUrl: string | null;
}) {
  return {
    id: member.id,
    userId: member.userId,
    role: member.role,
    name: member.name,
    email: null,
    avatarUrl: member.avatarUrl,
  };
}

export const list = managerProcedure.users.list.handler(async ({ context }) => {
  const [members, invitations] = await Promise.all([
    listWorkspaceMembers(context.workspaceId),
    listWorkspaceInvitations(context.workspaceId),
  ]);
  return {
    members: members.map(toMember),
    invitations: invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      neonInvitationId: invitation.neonInvitationId,
    })),
  };
});

export const invite = managerProcedure.users.invite.handler(
  async ({ context, input }) => {
    const organizationId = await requireOrg(context.workspaceId);
    const neonInvitationId = await inviteNeonMember({
      organizationId,
      email: input.email,
      role: input.role,
    });
    const invitation = await createWorkspaceInvitation({
      workspaceId: context.workspaceId,
      email: input.email,
      role: input.role,
      neonInvitationId,
    });
    await recordSettingsAudit(context.workspaceId, {
      name: `Invitation to ${input.email}`,
      module: "settings",
      action: "created",
      actor: { id: context.member.id, name: context.member.name },
    });
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      neonInvitationId: invitation.neonInvitationId,
    };
  },
);

export const updateRole = managerProcedure.users.updateRole.handler(
  async ({ context, input }) => {
    const members = await listWorkspaceMembers(context.workspaceId);
    const target = members.find((member) => member.id === input.memberId);
    if (!target?.neonAuthMemberId || target.role === "owner") {
      throw new ForbiddenError();
    }
    const organizationId = await requireOrg(context.workspaceId);
    await updateNeonMemberRole({
      organizationId,
      memberId: target.neonAuthMemberId,
      role: input.role,
    });
    const updated = await updateWorkspaceMemberRole(
      context.workspaceId,
      input.memberId,
      input.role,
    );
    if (!updated) throw new ForbiddenError();
    await recordSettingsAudit(context.workspaceId, {
      name: `Role of ${updated.name}`,
      module: "settings",
      action: "updated",
      actor: { id: context.member.id, name: context.member.name },
    });
    return toMember(updated);
  },
);

export const updateProfile = ownerProcedure.users.updateProfile.handler(
  async ({ context, input }) => {
    const memberId = input.memberId ?? context.member.id;
    if (memberId !== context.member.id) {
      throw new ForbiddenError();
    }
    const updated = await updateWorkspaceMemberProfile(
      context.workspaceId,
      memberId,
      {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.avatarKey !== undefined
          ? { avatarKey: input.avatarKey }
          : {}),
      },
    );
    if (!updated) throw new ForbiddenError();
    await recordSettingsAudit(context.workspaceId, {
      name: `Profile of ${updated.name}`,
      module: "settings",
      action: "updated",
      actor: { id: context.member.id, name: context.member.name },
    });
    return toMember(updated);
  },
);

export const remove = managerProcedure.users.remove.handler(
  async ({ context, input }) => {
    const members = await listWorkspaceMembers(context.workspaceId);
    const target = members.find((member) => member.id === input.memberId);
    if (!target?.neonAuthMemberId || target.role === "owner") {
      throw new ForbiddenError();
    }
    const organizationId = await requireOrg(context.workspaceId);
    await removeNeonMember({
      organizationId,
      memberIdOrEmail: target.neonAuthMemberId,
    });
    const removed = await removeWorkspaceMember(
      context.workspaceId,
      input.memberId,
    );
    if (!removed) throw new ForbiddenError();
    await recordSettingsAudit(context.workspaceId, {
      name: `Removed ${target.name}`,
      module: "settings",
      action: "deleted",
      actor: { id: context.member.id, name: context.member.name },
    });
    return { ok: true as const };
  },
);

/** Invitees have no workspace yet, so acceptance runs on a verified session. */
export const acceptInvitation =
  verifiedProcedure.users.acceptInvitation.handler(
    async ({ context, input }) => {
      const invitation = await findInvitationByNeonId(input.invitationId);
      if (!invitation) throw new ForbiddenError();
      const existing = await findMembershipByUserId(context.user.id);
      if (existing && existing.workspace.id !== invitation.workspaceId) {
        throw new ForbiddenError();
      }
      await acceptNeonInvitation(input.invitationId);
      const orgMembers = await listOrganizationMembers(
        await requireOrg(invitation.workspaceId),
      );
      const neonMember = orgMembers.find(
        (member) => member.userId === context.user.id,
      );
      if (!neonMember) throw new ForbiddenError();
      const member = await acceptWorkspaceInvitation({
        workspaceId: invitation.workspaceId,
        userId: context.user.id,
        role: invitation.role,
        neonMemberId: neonMember.id,
        name: context.user.name,
        avatarUrl: context.user.image,
        invitationId: invitation.id,
      });
      await recordSettingsAudit(invitation.workspaceId, {
        name: `${member.name} joined`,
        module: "settings",
        action: "created",
        actor: { id: member.id, name: member.name },
      });
      return toMember(member);
    },
  );
