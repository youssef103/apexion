import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import {
  listNotificationsInputSchema,
  listNotificationsResultSchema,
  markAllReadResultSchema,
  markReadResultSchema,
  notificationIdSchema,
  unreadCountResultSchema,
} from "../schemas/notification";

/**
 * In-app notification center. In v1 rows are append-only; only per-member read
 * state changes. Workspace and recipient always come from ownerProcedure.
 */
export const notificationsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/notifications",
        summary: "List the member's notifications, newest first",
        tags: ["Notifications"],
      }),
    )
    .input(listNotificationsInputSchema)
    .output(listNotificationsResultSchema),
  unreadCount: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/notifications/unread-count",
        summary: "Count the member's unread notifications",
        tags: ["Notifications"],
      }),
    )
    .output(unreadCountResultSchema),
  markRead: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/notifications/{id}/read",
        summary: "Mark one of the member's notifications as read",
        tags: ["Notifications"],
      }),
    )
    .input(notificationIdSchema)
    .output(markReadResultSchema),
  markAllRead: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/notifications/read-all",
        summary: "Mark all of the member's notifications as read",
        tags: ["Notifications"],
      }),
    )
    .output(markAllReadResultSchema),
};
