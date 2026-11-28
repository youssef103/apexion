import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { MarketingSnippetFolderNotFoundError } from "./errors";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type MarketingSnippetRecord = {
  id: string;
  workspaceId: string;
  folderId: string | null;
  name: string;
  subject: string | null;
  body: string;
  type: "text" | "email";
  createdAt: string;
  updatedAt: string;
};

export type MarketingSnippetFolderRecord = {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: string;
};

export type MarketingSnippetListInput = {
  page: number;
  pageSize: number;
  search?: string;
  folderId?: string | null;
};

export type MarketingSnippetCreate = {
  name: string;
  subject: string | null;
  body: string;
  type: "text" | "email";
  folderId: string | null;
};

export type MarketingSnippetUpdate = {
  name?: string;
  subject?: string | null;
  body?: string;
  type?: "text" | "email";
  folderId?: string | null;
};

const snippetFields = [
  "id",
  "workspaceId",
  "folderId",
  "name",
  "subject",
  "body",
  "type",
  "createdAt",
  "updatedAt",
] as const;

const folderFields = ["id", "workspaceId", "name", "createdAt"] as const;

type SnippetRow = {
  id: string;
  workspaceId: string;
  folderId: string | null;
  name: string;
  subject: string | null;
  body: string;
  type: "text" | "email";
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

type FolderRow = {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: { toString(): string };
};

function toSnippetRecord(row: SnippetRow): MarketingSnippetRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    folderId: row.folderId,
    name: row.name,
    subject: row.subject,
    body: row.body,
    type: row.type,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function toFolderRecord(row: FolderRow): MarketingSnippetFolderRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    createdAt: row.createdAt.toString(),
  };
}

async function verifyFolder(
  workspaceId: string,
  folderId: string,
): Promise<void> {
  const row = await getDb()
    .orm.public.MarketingSnippetFolder.select("id")
    .where({ id: folderId, workspaceId })
    .first();
  if (!row) throw new MarketingSnippetFolderNotFoundError();
}

export async function listSnippets(
  workspaceId: string,
  input: MarketingSnippetListInput,
): Promise<PageResult<MarketingSnippetRecord>> {
  const rows = await getDb()
    .orm.public.MarketingSnippet.select(...snippetFields)
    .where({
      workspaceId,
      ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
    })
    .orderBy((s) => s.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toSnippetRecord(row as SnippetRow))
    .filter((row) => matchesSearch(input.search, row.name, row.body));
  return pageOf(items, input.page, input.pageSize);
}

export async function getSnippet(
  workspaceId: string,
  id: string,
): Promise<MarketingSnippetRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSnippet.select(...snippetFields)
    .where({ id, workspaceId })
    .first();
  return row ? toSnippetRecord(row as SnippetRow) : null;
}

export async function createSnippet(
  workspaceId: string,
  input: MarketingSnippetCreate,
): Promise<MarketingSnippetRecord> {
  if (input.folderId) await verifyFolder(workspaceId, input.folderId);
  const row = await getDb()
    .orm.public.MarketingSnippet.select(...snippetFields)
    .create({
      workspaceId,
      folderId: input.folderId,
      name: asVarchar<120>(input.name),
      subject: input.subject ? asVarchar<160>(input.subject) : null,
      body: input.body,
      type: input.type,
    });
  return toSnippetRecord(row as SnippetRow);
}

export async function updateSnippet(
  workspaceId: string,
  id: string,
  patch: MarketingSnippetUpdate,
): Promise<MarketingSnippetRecord | null> {
  if (patch.folderId) await verifyFolder(workspaceId, patch.folderId);
  const row = await getDb()
    .orm.public.MarketingSnippet.select(...snippetFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<120>(patch.name) } : {}),
      ...(patch.subject !== undefined
        ? { subject: patch.subject ? asVarchar<160>(patch.subject) : null }
        : {}),
      ...(patch.body !== undefined ? { body: patch.body } : {}),
      ...(patch.type !== undefined ? { type: patch.type } : {}),
      ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
    });
  return row ? toSnippetRecord(row as SnippetRow) : null;
}

export async function deleteSnippet(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingSnippet.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingSnippet.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

export async function listSnippetFolders(
  workspaceId: string,
): Promise<MarketingSnippetFolderRecord[]> {
  const rows = await getDb()
    .orm.public.MarketingSnippetFolder.select(...folderFields)
    .where({ workspaceId })
    .orderBy((f) => f.name.asc())
    .all();
  return rows.map((row) => toFolderRecord(row as FolderRow));
}

export async function createSnippetFolder(
  workspaceId: string,
  input: { name: string },
): Promise<MarketingSnippetFolderRecord> {
  const row = await getDb()
    .orm.public.MarketingSnippetFolder.select(...folderFields)
    .create({ workspaceId, name: asVarchar<120>(input.name) });
  return toFolderRecord(row as FolderRow);
}
