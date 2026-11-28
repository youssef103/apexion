import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { asVarchar } from "./varchar";

// ---------------------------------------------------------------------------
// Invites

export type PortalInviteRecord = {
  id: string;
  workspaceId: string;
  objectId: string;
  label: string;
  email: string;
  tokenHash: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

const inviteFields = [
  "id",
  "workspaceId",
  "objectId",
  "label",
  "email",
  "tokenHash",
  "revokedAt",
  "lastUsedAt",
  "createdAt",
] as const;

type InviteRow = {
  id: string;
  workspaceId: string;
  objectId: string;
  label: string;
  email: string;
  tokenHash: string;
  revokedAt: { toString(): string } | null;
  lastUsedAt: { toString(): string } | null;
  createdAt: { toString(): string };
};

function toInvite(row: InviteRow): PortalInviteRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    objectId: row.objectId,
    label: row.label,
    email: row.email,
    tokenHash: row.tokenHash,
    revokedAt: row.revokedAt ? row.revokedAt.toString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toString() : null,
    createdAt: row.createdAt.toString(),
  };
}

export async function createPortalInvite(input: {
  workspaceId: string;
  objectId: string;
  label: string;
  email: string;
  tokenHash: string;
}): Promise<PortalInviteRecord> {
  const row = await getDb()
    .orm.public.PortalInvite.select(...inviteFields)
    .create({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      label: asVarchar<120>(input.label),
      email: asVarchar<320>(input.email),
      tokenHash: input.tokenHash,
    });
  return toInvite(row as InviteRow);
}

export async function listPortalInvites(
  workspaceId: string,
  objectId: string,
): Promise<PortalInviteRecord[]> {
  const rows = await getDb()
    .orm.public.PortalInvite.select(...inviteFields)
    .where({ workspaceId, objectId })
    .orderBy((i) => i.createdAt.desc())
    .all();
  return rows.map((row) => toInvite(row as InviteRow));
}

export async function findPortalInviteByTokenHash(
  tokenHash: string,
): Promise<PortalInviteRecord | null> {
  const row = await getDb()
    .orm.public.PortalInvite.select(...inviteFields)
    .where({ tokenHash })
    .first();
  return row ? toInvite(row as InviteRow) : null;
}

export async function findPortalInviteById(
  workspaceId: string,
  id: string,
): Promise<PortalInviteRecord | null> {
  const row = await getDb()
    .orm.public.PortalInvite.select(...inviteFields)
    .where({ id, workspaceId })
    .first();
  return row ? toInvite(row as InviteRow) : null;
}

export async function revokePortalInvite(
  workspaceId: string,
  id: string,
): Promise<PortalInviteRecord | null> {
  const row = await getDb()
    .orm.public.PortalInvite.select(...inviteFields)
    .where({ id, workspaceId })
    .update({ revokedAt: Temporal.Now.instant() });
  return row ? toInvite(row as InviteRow) : null;
}

export async function touchPortalInvite(id: string): Promise<void> {
  await getDb()
    .orm.public.PortalInvite.select("id")
    .where({ id })
    .update({ lastUsedAt: Temporal.Now.instant() });
}

// ---------------------------------------------------------------------------
// Sessions

export type PortalSessionRecord = {
  id: string;
  workspaceId: string;
  inviteId: string;
  tokenHash: string;
  expiresAt: string | null;
};

type SessionRow = {
  id: string;
  workspaceId: string;
  inviteId: string;
  tokenHash: string;
  expiresAt: { toString(): string } | null;
};

function toSession(row: SessionRow): PortalSessionRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    inviteId: row.inviteId,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt ? row.expiresAt.toString() : null,
  };
}

export async function createPortalSession(input: {
  id: string;
  workspaceId: string;
  inviteId: string;
  tokenHash: string;
  expiresAt: Temporal.Instant;
}): Promise<PortalSessionRecord> {
  const row = await getDb()
    .orm.public.PortalSession.select(
      "id",
      "workspaceId",
      "inviteId",
      "tokenHash",
      "expiresAt",
    )
    .create({
      id: input.id,
      workspaceId: input.workspaceId,
      inviteId: input.inviteId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
  return toSession(row as SessionRow);
}

export async function findPortalSessionByTokenHash(
  tokenHash: string,
): Promise<PortalSessionRecord | null> {
  const row = await getDb()
    .orm.public.PortalSession.select(
      "id",
      "workspaceId",
      "inviteId",
      "tokenHash",
      "expiresAt",
    )
    .where({ tokenHash })
    .first();
  return row ? toSession(row as SessionRow) : null;
}

export async function revokePortalSessionsForInvite(
  workspaceId: string,
  inviteId: string,
): Promise<void> {
  await getDb()
    .orm.public.PortalSession.select("id")
    .where({ workspaceId, inviteId })
    .delete();
}

// ---------------------------------------------------------------------------
// Files

export type PortalFileRecord = {
  id: string;
  workspaceId: string;
  objectId: string;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
  createdAt: string;
};

type FileRow = {
  id: string;
  workspaceId: string;
  objectId: string;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
  createdAt: { toString(): string };
};

function toFile(row: FileRow): PortalFileRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    objectId: row.objectId,
    name: row.name,
    storageKey: row.storageKey,
    mime: row.mime,
    size: row.size,
    createdAt: row.createdAt.toString(),
  };
}

const fileFields = [
  "id",
  "workspaceId",
  "objectId",
  "name",
  "storageKey",
  "mime",
  "size",
  "createdAt",
] as const;

export async function listPortalFiles(
  workspaceId: string,
  objectId: string,
): Promise<PortalFileRecord[]> {
  const rows = await getDb()
    .orm.public.PortalFile.select(...fileFields)
    .where({ workspaceId, objectId })
    .orderBy((f) => f.createdAt.desc())
    .all();
  return rows.map((row) => toFile(row as FileRow));
}

export async function createPortalFile(input: {
  workspaceId: string;
  objectId: string;
  name: string;
  storageKey: string;
  mime: string;
  size: number;
}): Promise<PortalFileRecord> {
  const row = await getDb()
    .orm.public.PortalFile.select(...fileFields)
    .create({
      workspaceId: input.workspaceId,
      objectId: input.objectId,
      name: asVarchar<200>(input.name),
      storageKey: input.storageKey,
      mime: asVarchar<100>(input.mime),
      size: input.size,
    });
  return toFile(row as FileRow);
}

export async function getPortalFileById(
  workspaceId: string,
  id: string,
): Promise<PortalFileRecord | null> {
  const row = await getDb()
    .orm.public.PortalFile.select(...fileFields)
    .where({ id, workspaceId })
    .first();
  return row ? toFile(row as FileRow) : null;
}

export async function deletePortalFile(
  workspaceId: string,
  id: string,
): Promise<PortalFileRecord | null> {
  const existing = await getDb()
    .orm.public.PortalFile.select(...fileFields)
    .where({ id, workspaceId })
    .first();
  if (!existing) return null;
  await getDb()
    .orm.public.PortalFile.select("id")
    .where({ id, workspaceId })
    .delete();
  return toFile(existing as FileRow);
}

// ---------------------------------------------------------------------------
// Appointments visible to a portal client

export async function listPortalAppointments(
  workspaceId: string,
  email: string,
  limit = 50,
): Promise<
  {
    id: string;
    title: string;
    startAt: string;
    endAt: string;
    status: string;
    meetLink: string | null;
  }[]
> {
  const rows = await getDb()
    .orm.public.Appointment.select(
      "id",
      "typeTitle",
      "startAt",
      "endAt",
      "status",
      "googleMeetLink",
    )
    .where({ workspaceId, visitorEmail: asVarchar<320>(email) })
    .orderBy((a) => a.startAt.desc())
    .limit(limit)
    .all();
  return rows.map((row) => ({
    id: row.id,
    title: row.typeTitle,
    startAt: row.startAt.toString(),
    endAt: row.endAt.toString(),
    status: row.status,
    meetLink: row.googleMeetLink,
  }));
}
