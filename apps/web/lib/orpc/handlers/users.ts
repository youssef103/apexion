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
  updateWorkspaceMemberRole,
} from "@systemcraft/db";
import { ForbiddenError, WorkspaceRequiredError } from "@systemcraft/shared";
import { auth } from "@/lib/auth/server";
import { managerProcedure, verifiedProcedure } from "../procedures";

type NeonResult<T> = { data: T; error?: unknown } | T;

function unwrap<T>(result: NeonResult<T>): T {
  if (result && typeof result === "object" && "data" in result) {
    const wrapped = result as { data: T; error?: unknown };
    if (wrapped.error) {
      throw new ForbiddenError();
    }
    return wrapped.data;
  }
  return result;
}

async function requireOrg(workspaceId: string): Promise<string> {
  const workspace = await getWorkspace(workspaceId);
  if (!workspace) throw new WorkspaceRequiredError();
  if (workspace.neonAuthOrgId) return workspace.neonAuthOrgId;
  const created = unwrap(
    await auth.organization.create({
      name: workspace.name,
      slug: `workspace-${workspace.id}`,
      metadata: { workspaceId: workspace.id },
    }),
  ) as { id?: string };
  if (!created.id) throw new Error("The organization wasn't created.");
  await setWorkspaceOrgId(workspace.id, created.id);
  return created.id;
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
    const created = unwrap(
      await auth.organization.inviteMember({
        organizationId,
        email: input.email,
        role: input.role,
      }),
    ) as { id?: string; invitationId?: string };
    const neonInvitationId = created.id ?? created.invitationId;
    if (!neonInvitationId) throw new Error("The invitation wasn't created.");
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
    unwrap(
      await auth.organization.updateMemberRole({
        organizationId,
        memberId: target.neonAuthMemberId,
        role: input.role,
      }),
    );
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

export const remove = managerProcedure.users.remove.handler(
  async ({ context, input }) => {
    const members = await listWorkspaceMembers(context.workspaceId);
    const target = members.find((member) => member.id === input.memberId);
    if (!target?.neonAuthMemberId || target.role === "owner") {
      throw new ForbiddenError();
    }
    const organizationId = await requireOrg(context.workspaceId);
    unwrap(
      await auth.organization.removeMember({
        organizationId,
        memberIdOrEmail: target.neonAuthMemberId,
      }),
    );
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
      unwrap(
        await auth.organization.acceptInvitation({
          invitationId: input.invitationId,
        }),
      );
      const membersResult = unwrap(
        await auth.organization.listMembers({
          query: { organizationId: await requireOrg(invitation.workspaceId) },
        }),
      ) as unknown as {
        members?: Array<{ id?: string; userId?: string }>;
      };
      const orgMembers = Array.isArray(membersResult)
        ? membersResult
        : (membersResult.members ?? []);
      const neonMember = orgMembers.find(
        (member) => member.userId === context.user.id,
      );
      if (!neonMember?.id) throw new ForbiddenError();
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
