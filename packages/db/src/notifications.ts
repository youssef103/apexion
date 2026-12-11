import { and } from "@prisma/orm-postgres/orm-client";
import { getDb } from "./client";
import { isNotificationRecipient } from "./notification-recipients.ts";
import { getCustomRoleCapabilities } from "./roles";

export type NotificationTypeValue =
  | "handoff"
  | "visitor_message"
  | "appointment_created"
  | "appointment_cancelled"
  | "source_failed"
  | "conversation_closed"
  | "workflow_notification";

export type NotificationEntityTypeValue =
  "conversation" | "appointment" | "source" | "workflow";

export type NotificationParams = Record<string, string | number>;

export type NotificationInput = {
  type: NotificationTypeValue;
  titleKey: string;
  bodyKey: string;
  params: NotificationParams;
  entityType: NotificationEntityTypeValue;
  entityId: string;
};

export type NotificationFilter = "all" | "unread" | "read";

export type NotificationRecord = {
  id: string;
  workspaceId: string;
  recipientMemberId: string;
  type: NotificationTypeValue;
  titleKey: string;
  bodyKey: string;
  params: NotificationParams;
  entityType: NotificationEntityTypeValue;
  entityId: string;
  readAt: string | null;
  createdAt: string;
};

type NotificationRow = Omit<NotificationRecord, "readAt" | "createdAt"> & {
  readAt: { toString(): string } | null;
  createdAt: { toString(): string };
};

const notificationFields = [
  "id",
  "workspaceId",
  "recipientMemberId",
  "type",
  "titleKey",
  "bodyKey",
  "params",
  "entityType",
  "entityId",
  "readAt",
  "createdAt",
] as const;

function toRecord(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    recipientMemberId: row.recipientMemberId,
    type: row.type,
    titleKey: row.titleKey,
    bodyKey: row.bodyKey,
    params: { ...row.params },
    entityType: row.entityType,
    entityId: row.entityId,
    readAt: row.readAt ? row.readAt.toString() : null,
    createdAt: row.createdAt.toString(),
  };
}

/**
 * Writes one row per workspace member holding `conversations.manage`, then
 * returns the saved rows so callers can publish only after Postgres committed.
 * An empty workspace writes nothing. Entity ids are validated by the caller's
 * oRPC schemas; this module never trusts client-supplied workspace ids.
 */
export async function createNotifications(
  workspaceId: string,
  input: NotificationInput,
): Promise<NotificationRecord[]> {
  const db = getDb();
  const [workspace, members] = await Promise.all([
    db.orm.public.Workspace.select("agencyId")
      .where({ id: workspaceId })
      .first(),
    db.orm.public.Member.select("id", "role", "roleId")
      .where({ workspaceId })
      .all(),
  ]);
  if (!workspace) return [];

  const recipientIds: string[] = [];
  for (const member of members) {
    const customCapabilities =
      workspace.agencyId && member.roleId
        ? await getCustomRoleCapabilities(workspace.agencyId, member.roleId)
        : null;
    if (
      isNotificationRecipient(
        { role: member.role, roleId: member.roleId },
        customCapabilities,
      )
    ) {
      recipientIds.push(member.id);
    }
  }
  if (recipientIds.length === 0) return [];

  // One write at a time: a transaction has a single connection, and a write
  // that opens a savepoint rejects any other work sent on the same `tx`.
  const rows = await db.transaction(async (tx) => {
    const created = [];
    for (const recipientMemberId of recipientIds) {
      created.push(
        await tx.orm.public.Notification.select(...notificationFields).create({
          workspaceId,
          recipientMemberId,
          type: input.type,
          titleKey: input.titleKey,
          bodyKey: input.bodyKey,
          params: input.params,
          entityType: input.entityType,
          entityId: input.entityId,
          readAt: null,
        }),
      );
    }
    return created;
  });
  return rows.map((row) => toRecord(row as NotificationRow));
}

/** A member sees only their own rows in their own workspace. */
export async function listNotifications(
  workspaceId: string,
  memberId: string,
  filter: NotificationFilter,
  limit: number,
  offset: number,
): Promise<NotificationRecord[]> {
  const rows = await getDb()
    .orm.public.Notification.select(...notificationFields)
    .where((notification) => {
      const own = [
        notification.workspaceId.eq(workspaceId),
        notification.recipientMemberId.eq(memberId),
      ];
      if (filter === "unread") {
        return and(...own, notification.readAt.isNull());
      }
      if (filter === "read") {
        return and(...own, notification.readAt.isNotNull());
      }
      return and(...own);
    })
    .orderBy([
      (notification) => notification.createdAt.desc(),
      (notification) => notification.id.desc(),
    ])
    .limit(limit)
    .offset(offset)
    .all();
  return rows.map((row) => toRecord(row as NotificationRow));
}

export async function countUnreadNotifications(
  workspaceId: string,
  memberId: string,
): Promise<number> {
  const count = getDb().raw.sql`
    SELECT count(*) AS total FROM notifications
    WHERE workspace_id = ${workspaceId}::uuid
      AND recipient_member_id = ${memberId}::uuid
      AND read_at IS NULL`
    .returnsRow({ total: "pg/int8number@1" })
    .build();
  const [row] = await getDb().runtime().query(count);
  return row?.total ?? 0;
}

/** Returns whether a row was actually marked; a stale id is not an error. */
export async function markNotificationRead(
  workspaceId: string,
  memberId: string,
  notificationId: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    UPDATE notifications SET read_at = clock_timestamp()
    WHERE id = ${notificationId}::uuid
      AND workspace_id = ${workspaceId}::uuid
      AND recipient_member_id = ${memberId}::uuid
      AND read_at IS NULL
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.length > 0;
}

export async function markAllNotificationsRead(
  workspaceId: string,
  memberId: string,
): Promise<number> {
  const plan = getDb().raw.sql`
    UPDATE notifications SET read_at = clock_timestamp()
    WHERE workspace_id = ${workspaceId}::uuid
      AND recipient_member_id = ${memberId}::uuid
      AND read_at IS NULL
    RETURNING id`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.length;
}

/** True when an event of this type has already produced rows for this entity. */
export async function hasNotification(
  workspaceId: string,
  entityType: string,
  entityId: string,
  type: string,
): Promise<boolean> {
  const plan = getDb().raw.sql`
    SELECT id FROM notifications
    WHERE workspace_id = ${workspaceId}::uuid
      AND entity_type = ${entityType}
      AND entity_id = ${entityId}::uuid
      AND type = ${type}
    LIMIT 1`
    .returnsRow({ id: "pg/uuid@1" })
    .build();
  const rows = await getDb().runtime().query(plan);
  return rows.length > 0;
}
