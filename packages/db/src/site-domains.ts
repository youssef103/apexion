import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { asVarchar, asVarcharOrNull } from "./varchar";

export type SiteDomainRecord = {
  id: string;
  workspaceId: string;
  objectId: string;
  host: string;
  verificationToken: string;
  verifiedAt: string | null;
  createdAt: string;
};

const fields = [
  "id",
  "workspaceId",
  "objectId",
  "host",
  "verificationToken",
  "verifiedAt",
  "createdAt",
] as const;

type Row = {
  id: string;
  workspaceId: string;
  objectId: string;
  host: string;
  verificationToken: string;
  verifiedAt: { toString(): string } | null;
  createdAt: { toString(): string };
};

function toRecord(row: Row): SiteDomainRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    objectId: row.objectId,
    host: row.host,
    verificationToken: row.verificationToken,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toString() : null,
    createdAt: row.createdAt.toString(),
  };
}

export async function listSiteDomains(
  workspaceId: string,
  objectId?: string,
): Promise<SiteDomainRecord[]> {
  const rows = await getDb()
    .orm.public.SiteDomain.select(...fields)
    .where({
      workspaceId,
      ...(objectId ? { objectId } : {}),
    })
    .orderBy((d) => d.createdAt.desc())
    .all();
  return rows.map((row) => toRecord(row as Row));
}

export async function getSiteDomain(
  workspaceId: string,
  id: string,
): Promise<SiteDomainRecord | null> {
  const row = await getDb()
    .orm.public.SiteDomain.select(...fields)
    .where({ id, workspaceId })
    .first();
  return row ? toRecord(row as Row) : null;
}

/** Used only by public Host routing; the host itself is the lookup key. */
export async function getSiteDomainByHost(
  host: string,
): Promise<SiteDomainRecord | null> {
  const row = await getDb()
    .orm.public.SiteDomain.select(...fields)
    .where({ host: asVarchar<253>(host) })
    .first();
  return row ? toRecord(row as Row) : null;
}

export async function createSiteDomain(input: {
  workspaceId: string;
  objectId: string;
  host: string;
  verificationToken: string;
}): Promise<SiteDomainRecord> {
  const row = await getDb()
    .orm.public.SiteDomain.select(...fields)
    .create({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      host: asVarchar<253>(input.host),
      verificationToken: input.verificationToken,
    });
  return toRecord(row as Row);
}

export async function markSiteDomainVerified(
  workspaceId: string,
  id: string,
): Promise<SiteDomainRecord | null> {
  const row = await getDb()
    .orm.public.SiteDomain.select(...fields)
    .where({ id, workspaceId })
    .update({ verifiedAt: Temporal.Now.instant() });
  return row ? toRecord(row as Row) : null;
}

export async function deleteSiteDomain(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const existing = await getSiteDomain(workspaceId, id);
  if (!existing) return false;
  await getDb()
    .orm.public.SiteDomain.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

export async function setDomainVerificationToken(
  workspaceId: string,
  id: string,
  token: string,
): Promise<void> {
  await getDb()
    .orm.public.SiteDomain.select("id")
    .where({ id, workspaceId })
    .update({ verificationToken: token });
}

export function domainHostOrNull(host: string): string | null {
  return asVarcharOrNull<253>(host) as string | null;
}
