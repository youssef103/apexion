import { and } from "@prisma/orm-postgres/orm-client";
import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";

export type CalendarBlockRecord = {
  id: string;
  workspaceId: string;
  title: string;
  startAt: string;
  endAt: string;
  createdAt: string;
};

const blockFields = [
  "id",
  "workspaceId",
  "title",
  "startAt",
  "endAt",
  "createdAt",
] as const;

type CalendarBlockRow = {
  id: string;
  workspaceId: string;
  title: string;
  startAt: { toString(): string };
  endAt: { toString(): string };
  createdAt: { toString(): string };
};

function toRecord(row: CalendarBlockRow): CalendarBlockRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    startAt: row.startAt.toString(),
    endAt: row.endAt.toString(),
    createdAt: row.createdAt.toString(),
  };
}

export async function listCalendarBlocks(
  workspaceId: string,
  from: Temporal.Instant,
  to: Temporal.Instant,
): Promise<CalendarBlockRecord[]> {
  const rows = await getDb()
    .orm.public.CalendarBlock.select(...blockFields)
    .where((block) =>
      and(
        block.workspaceId.eq(workspaceId),
        block.endAt.gt(from),
        block.startAt.lt(to),
      ),
    )
    .orderBy((block) => block.startAt.asc())
    .all();
  return rows.map(toRecord);
}

export async function createCalendarBlock(
  workspaceId: string,
  input: { title: string; start: Temporal.Instant; end: Temporal.Instant },
): Promise<CalendarBlockRecord> {
  const row = await getDb()
    .orm.public.CalendarBlock.select(...blockFields)
    .create({
      workspaceId,
      title: input.title,
      startAt: input.start,
      endAt: input.end,
    });
  return toRecord(row);
}

export async function deleteCalendarBlock(
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const db = getDb();
  const row = await db
    .orm.public.CalendarBlock.select("id")
    .where({ id, workspaceId })
    .first();
  if (!row) return false;
  await db.orm.public.CalendarBlock.select("id").where({ id, workspaceId }).delete();
  return true;
}
