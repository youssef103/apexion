import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import { Temporal } from "temporal-polyfill";
import { getDb } from "../client";
import { asVarchar } from "../varchar";
import { normalizeBrandTokens, type BrandBoardColor } from "./brand-board-tokens";
import { matchesSearch, pageOf, type PageResult } from "./shared";

export type MarketingCountdownTimerRecord = {
  id: string;
  workspaceId: string;
  name: string;
  template: string;
  endsAt: string;
  settings: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type MarketingCountdownTimerListInput = {
  page: number;
  pageSize: number;
  search?: string;
};

export type MarketingCountdownTimerCreate = {
  name: string;
  template: string;
  endsAt: string;
  settings: Record<string, unknown>;
};

export type MarketingCountdownTimerUpdate = {
  name?: string;
  template?: string;
  endsAt?: string;
  settings?: Record<string, unknown>;
};

const timerFields = [
  "id",
  "workspaceId",
  "name",
  "template",
  "endsAt",
  "settings",
  "createdAt",
  "updatedAt",
] as const;

type TimerRow = {
  id: string;
  workspaceId: string;
  name: string;
  template: string;
  endsAt: { toString(): string };
  settings: unknown;
  createdAt: { toString(): string };
  updatedAt: { toString(): string };
};

function toTimerRecord(row: TimerRow): MarketingCountdownTimerRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    template: row.template,
    endsAt: row.endsAt.toString(),
    settings: row.settings as Record<string, unknown>,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

export async function listCountdownTimers(
  workspaceId: string,
  input: MarketingCountdownTimerListInput,
): Promise<PageResult<MarketingCountdownTimerRecord>> {
  const rows = await getDb()
    .orm.public.MarketingCountdownTimer.select(...timerFields)
    .where({ workspaceId })
    .orderBy((t) => t.updatedAt.desc())
    .all();
  const items = rows
    .map((row) => toTimerRecord(row as TimerRow))
    .filter((row) => matchesSearch(input.search, row.name, row.template));
  return pageOf(items, input.page, input.pageSize);
}

export async function getCountdownTimer(
  workspaceId: string,
  id: string,
): Promise<MarketingCountdownTimerRecord | null> {
  const row = await getDb()
    .orm.public.MarketingCountdownTimer.select(...timerFields)
    .where({ id, workspaceId })
    .first();
  return row ? toTimerRecord(row as TimerRow) : null;
}

export async function createCountdownTimer(
  workspaceId: string,
  input: MarketingCountdownTimerCreate,
): Promise<MarketingCountdownTimerRecord> {
  const row = await getDb()
    .orm.public.MarketingCountdownTimer.select(...timerFields)
    .create({
      workspaceId,
      name: asVarchar<120>(input.name),
      template: asVarchar<60>(input.template),
      endsAt: Temporal.Instant.from(input.endsAt),
      settings: input.settings as JsonValue,
    });
  return toTimerRecord(row as TimerRow);
}

export async function updateCountdownTimer(
  workspaceId: string,
  id: string,
  patch: MarketingCountdownTimerUpdate,
): Promise<MarketingCountdownTimerRecord | null> {
  const row = await getDb()
    .orm.public.MarketingCountdownTimer.select(...timerFields)
    .where({ id, workspaceId })
    .update({
      ...(patch.name !== undefined ? { name: asVarchar<120>(patch.name) } : {}),
      ...(patch.template !== undefined
        ? { template: asVarchar<60>(patch.template) }
        : {}),
      ...(patch.endsAt !== undefined
        ? { endsAt: Temporal.Instant.from(patch.endsAt) }
        : {}),
      ...(patch.settings !== undefined
        ? { settings: patch.settings as JsonValue }
        : {}),
    });
  return row ? toTimerRecord(row as TimerRow) : null;
}

export async function deleteCountdownTimer(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const row = await getDb()
    .orm.public.MarketingCountdownTimer.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await getDb()
    .orm.public.MarketingCountdownTimer.select("id")
    .where({ id, workspaceId })
    .delete();
  return true;
}

/**
 * Looks a timer up by id alone, for the public countdown image (the id is
 * the unguessable handle embedded in emails). Callers must still check the
 * workspace's countdownTimers feature.
 */
export async function findCountdownTimerForImage(
  id: string,
): Promise<MarketingCountdownTimerRecord | null> {
  const row = await getDb()
    .orm.public.MarketingCountdownTimer.select(...timerFields)
    .where({ id })
    .first();
  return row ? toTimerRecord(row as TimerRow) : null;
}

/**
 * Brand colours a countdown takes when it has no explicit colours: the board
 * the timer links to, else the workspace's default board. Null when the
 * workspace has neither (or the board has no colours).
 */
export async function findCountdownBrandColors(
  workspaceId: string,
  boardId: string | null,
): Promise<BrandBoardColor[] | null> {
  const table = getDb().orm.public.MarketingBrandBoard;
  const linked = boardId
    ? await table.select("tokens").where({ id: boardId, workspaceId }).first()
    : null;
  const row =
    linked ??
    (await table.select("tokens").where({ workspaceId, isDefault: true }).first());
  if (!row) return null;
  const colors = normalizeBrandTokens((row as { tokens: unknown }).tokens).colors;
  return colors.length > 0 ? colors : null;
}
