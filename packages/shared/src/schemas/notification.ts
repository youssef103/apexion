import * as z from "zod";

export const NOTIFICATION_TYPES = [
  "handoff",
  "visitor_message",
  "appointment_created",
  "appointment_cancelled",
  "source_failed",
  "conversation_closed",
  "workflow_notification",
] as const;
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const NOTIFICATION_ENTITY_TYPES = [
  "conversation",
  "appointment",
  "source",
  "workflow",
] as const;
export const notificationEntityTypeSchema = z.enum(NOTIFICATION_ENTITY_TYPES);
export type NotificationEntityType = z.infer<
  typeof notificationEntityTypeSchema
>;

/** Values are interpolated into the translated title/body, never used as copy. */
export const notificationParamValueSchema = z.union([z.string(), z.number()]);
export const notificationParamsSchema = z.record(
  z.string(),
  notificationParamValueSchema,
);

const MESSAGE_KEYS: Record<
  NotificationType,
  { titleKey: string; bodyKey: string }
> = {
  handoff: {
    titleKey: "notifications.handoff.title",
    bodyKey: "notifications.handoff.body",
  },
  visitor_message: {
    titleKey: "notifications.visitorMessage.title",
    bodyKey: "notifications.visitorMessage.body",
  },
  appointment_created: {
    titleKey: "notifications.appointmentCreated.title",
    bodyKey: "notifications.appointmentCreated.body",
  },
  appointment_cancelled: {
    titleKey: "notifications.appointmentCancelled.title",
    bodyKey: "notifications.appointmentCancelled.body",
  },
  source_failed: {
    titleKey: "notifications.sourceFailed.title",
    bodyKey: "notifications.sourceFailed.body",
  },
  conversation_closed: {
    titleKey: "notifications.conversationClosed.title",
    bodyKey: "notifications.conversationClosed.body",
  },
  workflow_notification: {
    titleKey: "notifications.workflowNotification.title",
    bodyKey: "notifications.workflowNotification.body",
  },
};

/** Every event writes the same key pair, so translations live in one place. */
export function notificationKeys(type: NotificationType): {
  titleKey: string;
  bodyKey: string;
} {
  return MESSAGE_KEYS[type];
}

export const notificationSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  recipientMemberId: z.string().uuid(),
  type: notificationTypeSchema,
  titleKey: z.string(),
  bodyKey: z.string(),
  params: notificationParamsSchema,
  entityType: notificationEntityTypeSchema,
  entityId: z.string().uuid(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Notification = z.infer<typeof notificationSchema>;

export const notificationFilterSchema = z.enum(["all", "unread", "read"]);
export type NotificationFilter = z.infer<typeof notificationFilterSchema>;

export const listNotificationsInputSchema = z.object({
  filter: notificationFilterSchema.default("all"),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().nonnegative().default(0),
});
export type ListNotificationsInput = z.infer<
  typeof listNotificationsInputSchema
>;

export const listNotificationsResultSchema = z.object({
  notifications: z.array(notificationSchema),
});
export type ListNotificationsResult = z.infer<
  typeof listNotificationsResultSchema
>;

export const notificationIdSchema = z.object({ id: z.string().uuid() });

export const unreadCountResultSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type UnreadCountResult = z.infer<typeof unreadCountResultSchema>;

export const markReadResultSchema = z.object({ success: z.boolean() });

export const markAllReadResultSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type MarkAllReadResult = z.infer<typeof markAllReadResultSchema>;
