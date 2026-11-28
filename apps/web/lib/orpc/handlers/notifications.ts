import "server-only";
import {
  countUnreadNotifications,
  createNotifications,
  hasNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationInput,
  type NotificationRecord,
} from "@systemcraft/db";
import type { Notification } from "@systemcraft/shared";
import { publishWorkspaceEvent } from "@/lib/realtime/publish";
import { ownerProcedure } from "../procedures";

function toNotification(record: NotificationRecord): Notification {
  return {
    id: record.id,
    workspaceId: record.workspaceId,
    recipientMemberId: record.recipientMemberId,
    type: record.type,
    titleKey: record.titleKey,
    bodyKey: record.bodyKey,
    params: record.params,
    entityType: record.entityType,
    entityId: record.entityId,
    readAt: record.readAt,
    createdAt: record.createdAt,
  };
}

/**
 * The write is committed before anything is published, and neither a failed
 * write nor a failed publish ever fails the user action that raised the event.
 */
export async function notifyWorkspace(
  workspaceId: string,
  input: NotificationInput,
): Promise<void> {
  try {
    const records = await createNotifications(workspaceId, input);
    if (records.length === 0) return;
    await publishWorkspaceEvent(workspaceId, { type: "notification.created" });
  } catch (error) {
    console.error(
      `Notification ${input.type} for workspace ${workspaceId} failed:`,
      error,
    );
  }
}

export const list = ownerProcedure.notifications.list.handler(
  async ({ context, input }) => {
    const records = await listNotifications(
      context.workspaceId,
      context.member.id,
      input.filter,
      input.limit,
      input.offset,
    );
    return { notifications: records.map(toNotification) };
  },
);

export const unreadCount = ownerProcedure.notifications.unreadCount.handler(
  async ({ context }) => ({
    count: await countUnreadNotifications(
      context.workspaceId,
      context.member.id,
    ),
  }),
);

export const markRead = ownerProcedure.notifications.markRead.handler(
  async ({ context, input }) => ({
    success: await markNotificationRead(
      context.workspaceId,
      context.member.id,
      input.id,
    ),
  }),
);

export const markAllRead = ownerProcedure.notifications.markAllRead.handler(
  async ({ context }) => ({
    count: await markAllNotificationsRead(
      context.workspaceId,
      context.member.id,
    ),
  }),
);

/** Appointment events are idempotent: retries must not duplicate their rows. */
export async function notifyWorkspaceOnce(
  workspaceId: string,
  input: NotificationInput,
): Promise<void> {
  try {
    if (
      await hasNotification(
        workspaceId,
        input.entityType,
        input.entityId,
        input.type,
      )
    ) {
      return;
    }
  } catch (error) {
    // A failed dedupe lookup must not fail the write that already committed.
    console.error(`Notification dedupe lookup failed:`, error);
  }
  await notifyWorkspace(workspaceId, input);
}
