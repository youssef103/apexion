import { getDb } from "./client";
import { isUniqueViolation } from "./errors";

export type WorkspaceProfileRecord = {
  name: string;
  legalBusinessName: string | null;
  businessEmail: string | null;
  businessPhone: string | null;
  website: string | null;
  businessNiche: string | null;
  brandedDomain: string | null;
  registrationNumber: string | null;
  platformLanguage: string;
  logoUrl: string | null;
  currency: string;
  timeZone: string;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
};

export type WorkspaceRecord = {
  id: string;
  neonAuthOrgId: string | null;
} & WorkspaceProfileRecord;

const profileFields = [
  "name",
  "neonAuthOrgId",
  "legalBusinessName",
  "businessEmail",
  "businessPhone",
  "website",
  "businessNiche",
  "brandedDomain",
  "registrationNumber",
  "platformLanguage",
  "logoUrl",
  "currency",
  "timeZone",
  "addressStreet",
  "addressCity",
  "addressState",
  "addressPostalCode",
  "addressCountry",
] as const;

export type MemberRecord = {
  id: string;
  workspaceId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  name: string;
  avatarUrl: string | null;
  avatarKey: string | null;
};

export type Membership = { member: MemberRecord; workspace: WorkspaceRecord };

const memberFields = [
  "id",
  "workspaceId",
  "userId",
  "role",
  "name",
  "avatarUrl",
  "avatarKey",
] as const;

function toMemberRecord(row: MemberRecord): MemberRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    role: row.role,
    name: row.name,
    avatarUrl: row.avatarUrl,
    avatarKey: row.avatarKey,
  };
}

// Not workspace-scoped: this lookup is what establishes the caller's workspace scope.
export async function findMembershipByUserId(
  userId: string,
): Promise<Membership | null> {
  const row = await getDb()
    .orm.public.Member.select(...memberFields)
    .include("workspace", (workspace) =>
      workspace.select("id", ...profileFields),
    )
    .where({ userId })
    .first();
  if (!row) return null;
  if (!row.workspace) throw new Error(`Member ${row.id} has no workspace`);
  return {
    member: toMemberRecord(row),
    workspace: { ...row.workspace },
  };
}

export async function createWorkspaceWithOwner(input: {
  userId: string;
  workspaceName: string;
  ownerName: string;
  avatarUrl: string | null;
}): Promise<Membership & { created: boolean }> {
  const existing = await findMembershipByUserId(input.userId);
  if (existing) return { ...existing, created: false };

  try {
    const membership = await getDb().transaction(async (tx) => {
      const workspace = await tx.orm.public.Workspace.select(
        "id",
        ...profileFields,
      ).create({
        name: input.workspaceName,
      });
      await tx.orm.public.Widget.select("id").create({
        workspaceId: workspace.id,
        name: "Default widget",
      });
      const member = await tx.orm.public.Member.select(...memberFields).create({
        workspaceId: workspace.id,
        userId: input.userId,
        role: "owner",
        name: input.ownerName,
        avatarUrl: input.avatarUrl,
        avatarKey: null,
      });
      return { member: toMemberRecord(member), workspace };
    });
    return { ...membership, created: true };
  } catch (error) {
    if (!isUniqueViolation(error, "members_user_id_key")) throw error;
    const winner = await findMembershipByUserId(input.userId);
    if (!winner) throw error;
    return { ...winner, created: false };
  }
}

export async function getWorkspace(
  workspaceId: string,
): Promise<WorkspaceRecord | null> {
  return getDb()
    .orm.public.Workspace.select("id", ...profileFields)
    .where({ id: workspaceId })
    .first();
}

export async function updateWorkspaceProfile(
  workspaceId: string,
  update: Partial<WorkspaceProfileRecord>,
): Promise<WorkspaceRecord> {
  await getDb()
    .orm.public.Workspace.select("id")
    .where({ id: workspaceId })
    .update(update);
  const result = await getWorkspace(workspaceId);
  if (!result) throw new Error("The workspace is gone.");
  return result;
}

/** The workspace's owner member, for workflow actions that assign a contact. */
export async function getWorkspaceOwner(
  workspaceId: string,
): Promise<MemberRecord | null> {
  return getDb()
    .orm.public.Member.select(...memberFields)
    .where({ workspaceId, role: "owner" })
    .first();
}

/** Resolves the real member row for a user inside a tenant-selected workspace. */
export async function findMemberInWorkspace(
  workspaceId: string,
  userId: string,
): Promise<ReturnType<typeof toMemberRecord> | null> {
  const row = await getDb()
    .orm.public.Member.select(...memberFields)
    .where({ workspaceId, userId })
    .first();
  return row ? toMemberRecord(row) : null;
}
