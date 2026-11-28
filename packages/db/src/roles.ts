import { getDb } from "./client";

// ---------------------------------------------------------------------------
// Agency custom roles

export type CustomRoleRecord = {
  id: string;
  agencyId: string;
  name: string;
  capabilities: string[];
  createdAt: string;
  updatedAt: string;
};

export type CustomRoleInput = {
  name: string;
  capabilities: string[];
};

const roleFields = [
  "id",
  "agencyId",
  "name",
  "capabilities",
  "createdAt",
  "updatedAt",
] as const;

type Timestamp = { toString(): string };

type RoleRow = {
  id: string;
  agencyId: string;
  name: string;
  capabilities: readonly string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

function toRecord(row: RoleRow): CustomRoleRecord {
  return {
    id: row.id,
    agencyId: row.agencyId,
    name: row.name,
    capabilities: [...row.capabilities],
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function listCustomRoles(
  agencyId: string,
): Promise<CustomRoleRecord[]> {
  const rows = await getDb()
    .orm.public.CustomRole.select(...roleFields)
    .where({ agencyId })
    .orderBy((role) => role.name.asc())
    .all();
  return rows.map((row) => toRecord(row as RoleRow));
}

export async function createCustomRole(
  agencyId: string,
  input: CustomRoleInput,
): Promise<CustomRoleRecord> {
  const row = await getDb()
    .orm.public.CustomRole.select(...roleFields)
    .create({
      agencyId,
      name: input.name,
      capabilities: input.capabilities,
    });
  return toRecord(row as RoleRow);
}

/** `null` when the role does not belong to this agency. */
export async function updateCustomRole(
  agencyId: string,
  roleId: string,
  input: CustomRoleInput,
): Promise<CustomRoleRecord | null> {
  const row = await getDb()
    .orm.public.CustomRole.select(...roleFields)
    .where({ id: roleId, agencyId })
    .update({ name: input.name, capabilities: input.capabilities });
  return row ? toRecord(row as RoleRow) : null;
}

export async function deleteCustomRole(
  agencyId: string,
  roleId: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.CustomRole.select("id")
    .where({ id: roleId, agencyId })
    .delete();
  return row !== null;
}

/** `null` when the role does not belong to this agency. */
export async function getCustomRoleCapabilities(
  agencyId: string,
  roleId: string,
): Promise<string[] | null> {
  const row = await getDb()
    .orm.public.CustomRole.select("capabilities")
    .where({ id: roleId, agencyId })
    .first();
  return row ? [...row.capabilities] : null;
}
