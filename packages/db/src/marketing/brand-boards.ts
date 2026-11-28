import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type BrandBoardColor = { name: string; hex: string };

export type BrandBoardStyle = {
  label: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
};

export type BrandBoardTokensRecord = {
  colors: BrandBoardColor[];
  fontFamily: string;
  styles: BrandBoardStyle[];
  logoUrl: string | null;
};

export type MarketingBrandBoardRecord = {
  id: string;
  workspaceId: string;
  name: string;
  tokens: BrandBoardTokensRecord;
  sourceUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MarketingBrandBoardListInput = {
  page: number;
  pageSize: number;
  search?: string;
};

export type MarketingBrandBoardCreate = {
  name: string;
  tokens: BrandBoardTokensRecord;
  sourceUrl?: string;
};

export type MarketingBrandBoardUpdate = {
  name?: string;
  tokens?: BrandBoardTokensRecord;
  sourceUrl?: string | null;
};

const boardFields = [
  "id",
  "workspaceId",
  "name",
  "tokens",
  "sourceUrl",
  "createdAt",
  "updatedAt",
] as const;

type BoardRow = {
  id: string;
  workspaceId: string;
  name: string;
  tokens: unknown;
  sourceUrl: string | null;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toBoardRecord(row: BoardRow): MarketingBrandBoardRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    tokens: row.tokens as BrandBoardTokensRecord,
    sourceUrl: row.sourceUrl,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function listBrandBoards(
  workspaceId: string,
  input: MarketingBrandBoardListInput,
): Promise<PageResult<MarketingBrandBoardRecord>> {
  const rows = await getDb()
    .orm.public.MarketingBrandBoard.select(...boardFields)
    .where({ workspaceId })
    .orderBy((b) => b.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toBoardRecord(row as BoardRow))
    .filter((row) => matchesSearch(input.search, row.name, row.sourceUrl));
  return pageOf(items, input.page, input.pageSize);
}

export async function getBrandBoard(
  workspaceId: string,
  id: string,
): Promise<MarketingBrandBoardRecord | null> {
  const row = await getDb()
    .orm.public.MarketingBrandBoard.select(...boardFields)
    .where({ id, workspaceId })
    .first();
  return row ? toBoardRecord(row as BoardRow) : null;
}

export async function createBrandBoard(
  workspaceId: string,
  input: MarketingBrandBoardCreate,
): Promise<MarketingBrandBoardRecord> {
  const row = await getDb()
    .orm.public.MarketingBrandBoard.select(...boardFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      tokens: input.tokens as JsonValue,
      sourceUrl: input.sourceUrl ?? null,
    });
  return toBoardRecord(row as BoardRow);
}

export async function updateBrandBoard(
  workspaceId: string,
  id: string,
  patch: MarketingBrandBoardUpdate,
): Promise<MarketingBrandBoardRecord | null> {
  const row = await getDb()
    .orm.public.MarketingBrandBoard.select(...boardFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<120>(patch.name) } : {}),
      ...(patch.tokens !== undefined
        ? { tokens: patch.tokens as JsonValue }
        : {}),
      ...(patch.sourceUrl !== undefined ? { sourceUrl: patch.sourceUrl } : {}),
    });
  return row ? toBoardRecord(row as BoardRow) : null;
}

export async function deleteBrandBoard(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingBrandBoard.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingBrandBoard.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}
