import { getDb } from "./client";

export type WorkspaceMemberRecord = {
  id: string;
  workspaceId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  neonAuthMemberId: string | null;
  name: string;
  avatarUrl: string | null;
};

export type WorkspaceInvitationRecord = {
  id: string;
  workspaceId: string;
  email: string;
  role: "owner" | "admin" | "member";
  neonInvitationId: string;
};

const memberFields = [
  "id",
  "workspaceId",
  "userId",
  "role",
  "neonAuthMemberId",
  "name",
  "avatarUrl",
] as const;

const invitationFields = [
  "id",
  "workspaceId",
  "email",
  "role",
  "neonInvitationId",
] as const;

export async function listWorkspaceMembers(
  workspaceId: string,
): Promise<WorkspaceMemberRecord[]> {
  return getDb()
    .orm.public.Member.select(...memberFields)
    .where({ workspaceId })
    .orderBy((member) => member.name.asc())
    .all();
}

export async function listWorkspaceInvitations(
  workspaceId: string,
): Promise<WorkspaceInvitationRecord[]> {
  return getDb()
    .orm.public.WorkspaceInvitation.select(...invitationFields)
    .where({ workspaceId })
    .orderBy((invitation) => invitation.createdAt.desc())
    .all();
}

export async function createWorkspaceInvitation(input: {
  workspaceId: string;
  email: string;
  role: "admin" | "member";
  neonInvitationId: string;
}): Promise<WorkspaceInvitationRecord> {
  return getDb()
    .orm.public.WorkspaceInvitation.select(...invitationFields)
    .create(input);
}

export async function findInvitationByNeonId(
  neonInvitationId: string,
): Promise<WorkspaceInvitationRecord | null> {
  return getDb()
    .orm.public.WorkspaceInvitation.select(...invitationFields)
    .where({ neonInvitationId })
    .first();
}

export async function acceptWorkspaceInvitation(input: {
  workspaceId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  neonMemberId: string;
  name: string;
  avatarUrl: string | null;
  invitationId: string;
}): Promise<WorkspaceMemberRecord> {
  return getDb().transaction(async (tx) => {
    const member = await tx.orm.public.Member.select(...memberFields).create({
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
      neonAuthMemberId: input.neonMemberId,
      name: input.name,
      avatarUrl: input.avatarUrl,
      avatarKey: null,
    });
    await tx.orm.public.WorkspaceInvitation.select("id")
      .where({ id: input.invitationId })
      .delete();
    return member;
  });
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberId: string,
  role: "owner" | "admin" | "member",
): Promise<WorkspaceMemberRecord | null> {
  const row = await getDb()
    .orm.public.Member.select("id")
    .where({ id: memberId, workspaceId })
    .first();
  if (!row) return null;
  await getDb()
    .orm.public.Member.select("id")
    .where({ id: memberId, workspaceId })
    .update({ role });
  const updated = await getDb()
    .orm.public.Member.select(...memberFields)
    .where({ id: memberId, workspaceId })
    .first();
  return updated ?? null;
}

export async function updateWorkspaceMemberProfile(
  workspaceId: string,
  memberId: string,
  input: { name?: string; avatarKey?: string | null },
): Promise<WorkspaceMemberRecord | null> {
  const row = await getDb()
    .orm.public.Member.select("id")
    .where({ id: memberId, workspaceId })
    .first();
  if (!row) return null;
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.avatarKey !== undefined) patch.avatarKey = input.avatarKey;
  if (Object.keys(patch).length === 0) {
    const current = await getDb()
      .orm.public.Member.select(...memberFields)
      .where({ id: memberId, workspaceId })
      .first();
    return current ?? null;
  }
  await getDb()
    .orm.public.Member.select("id")
    .where({ id: memberId, workspaceId })
    .update(patch);
  const updated = await getDb()
    .orm.public.Member.select(...memberFields)
    .where({ id: memberId, workspaceId })
    .first();
  return updated ?? null;
}

export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.Member.select("id", "role")
    .where({ id: memberId, workspaceId })
    .first();
  if (!row || row.role === "owner") return false;
  await getDb()
    .orm.public.Member.select("id")
    .where({ id: memberId, workspaceId })
    .delete();
  return true;
}

export async function setWorkspaceOrgId(
  workspaceId: string,
  orgId: string,
): Promise<void> {
  await getDb()
    .orm.public.Workspace.select("id")
    .where({ id: workspaceId })
    .update({ neonAuthOrgId: orgId });
}
