import { getDb } from "./client";

// ---------------------------------------------------------------------------
// Agencies

export type AgencyBuiltInRoleValue = "owner" | "admin" | "member";

export type AgencyRecord = {
  id: string;
  name: string;
  ownerUserId: string;
  neonAuthOrgId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AgencySummary = AgencyRecord & { memberCount: number };

export type AgencyMemberRecord = {
  id: string;
  agencyId: string;
  userId: string;
  builtInRole: AgencyBuiltInRoleValue;
  roleId: string | null;
  neonAuthMemberId: string | null;
  name: string;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AgencyWorkspaceRecord = {
  id: string;
  name: string;
  agencyId: string | null;
};

export type AgencyWithOwner = {
  agency: AgencyRecord;
  owner: AgencyMemberRecord;
};

const agencyFields = [
  "id",
  "name",
  "ownerUserId",
  "neonAuthOrgId",
  "createdAt",
  "updatedAt",
] as const;

const memberFields = [
  "id",
  "agencyId",
  "userId",
  "builtInRole",
  "roleId",
  "neonAuthMemberId",
  "name",
  "avatarUrl",
  "createdAt",
  "updatedAt",
] as const;

type Timestamp = { toString(): string };

type AgencyRow = {
  id: string;
  name: string;
  ownerUserId: string;
  neonAuthOrgId: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

type AgencyMemberRow = {
  id: string;
  agencyId: string;
  userId: string;
  builtInRole: AgencyBuiltInRoleValue;
  roleId: string | null;
  neonAuthMemberId: string | null;
  name: string;
  avatarUrl: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

function toAgency(row: AgencyRow): AgencyRecord {
  return {
    id: row.id,
    name: row.name,
    ownerUserId: row.ownerUserId,
    neonAuthOrgId: row.neonAuthOrgId,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toMember(row: AgencyMemberRow): AgencyMemberRecord {
  return {
    id: row.id,
    agencyId: row.agencyId,
    userId: row.userId,
    builtInRole: row.builtInRole,
    roleId: row.roleId,
    neonAuthMemberId: row.neonAuthMemberId,
    name: row.name,
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

/** Agencies the user owns or belongs to, with a member count for each. */
export async function listAgenciesForUser(
  userId: string,
): Promise<AgencySummary[]> {
  const [owned, memberOf] = await Promise.all([
    getDb()
      .orm.public.Agency.select(...agencyFields)
      .where({ ownerUserId: userId })
      .all(),
    getDb()
      .orm.public.AgencyMember.select("agencyId")
      .where({ userId })
      .all(),
  ]);
  const ids = [
    ...new Set([
      ...owned.map((agency) => agency.id),
      ...memberOf.map((member) => member.agencyId),
    ]),
  ];
  if (ids.length === 0) return [];
  const [agencies, members] = await Promise.all([
    getDb()
      .orm.public.Agency.select(...agencyFields)
      .where((agency) => agency.id.in(ids))
      .all(),
    getDb()
      .orm.public.AgencyMember.select("agencyId")
      .where((member) => member.agencyId.in(ids))
      .all(),
  ]);
  const counts = new Map<string, number>();
  for (const member of members) {
    counts.set(member.agencyId, (counts.get(member.agencyId) ?? 0) + 1);
  }
  return agencies.map((row) => ({
    ...toAgency(row as AgencyRow),
    memberCount: counts.get(row.id) ?? 0,
  }));
}

export async function getAgency(
  agencyId: string,
): Promise<AgencyRecord | null> {
  const row = await getDb()
    .orm.public.Agency.select(...agencyFields)
    .where({ id: agencyId })
    .first();
  return row ? toAgency(row as AgencyRow) : null;
}

export async function createAgencyWithOwner(input: {
  name: string;
  ownerUserId: string;
  ownerName: string;
  avatarUrl: string | null;
}): Promise<AgencyWithOwner> {
  return getDb().transaction(async (tx) => {
    const agency = await tx.orm.public.Agency.select(...agencyFields).create({
      name: input.name,
      ownerUserId: input.ownerUserId,
    });
    const owner = await tx.orm.public.AgencyMember.select(
      ...memberFields,
    ).create({
      agencyId: agency.id,
      userId: input.ownerUserId,
      builtInRole: "owner",
      name: input.ownerName,
      avatarUrl: input.avatarUrl,
      neonAuthMemberId: null,
    });
    return {
      agency: toAgency(agency as AgencyRow),
      owner: toMember(owner as AgencyMemberRow),
    };
  });
}

export async function listAgencyWorkspaces(
  agencyId: string,
): Promise<AgencyWorkspaceRecord[]> {
  return getDb()
    .orm.public.Workspace.select("id", "name", "agencyId")
    .where({ agencyId })
    .orderBy((workspace) => workspace.name.asc())
    .all();
}

export async function listAgencyMembers(
  agencyId: string,
): Promise<AgencyMemberRecord[]> {
  const rows = await getDb()
    .orm.public.AgencyMember.select(...memberFields)
    .where({ agencyId })
    .orderBy((member) => member.createdAt.asc())
    .all();
  return rows.map((row) => toMember(row as AgencyMemberRow));
}

export async function getAgencyOwner(
  agencyId: string,
): Promise<AgencyMemberRecord | null> {
  const row = await getDb()
    .orm.public.AgencyMember.select(...memberFields)
    .where({ agencyId, builtInRole: "owner" })
    .first();
  return row ? toMember(row as AgencyMemberRow) : null;
}

export async function isAgencyOwnerOrAdmin(
  agencyId: string,
  userId: string,
): Promise<boolean> {
  const [agency, member] = await Promise.all([
    getDb()
      .orm.public.Agency.select("ownerUserId")
      .where({ id: agencyId })
      .first(),
    getDb()
      .orm.public.AgencyMember.select("builtInRole")
      .where({ agencyId, userId })
      .first(),
  ]);
  if (!agency) return false;
  if (agency.ownerUserId === userId) return true;
  return member?.builtInRole === "owner" || member?.builtInRole === "admin";
}

/** `null` when the workspace does not exist. */
export async function setWorkspaceAgency(
  workspaceId: string,
  agencyId: string | null,
): Promise<AgencyWorkspaceRecord | null> {
  return getDb()
    .orm.public.Workspace.select("id", "name", "agencyId")
    .where({ id: workspaceId })
    .update({ agencyId });
}
