import { createNotifications, type NotificationInput } from "@systemcraft/db";
import { errorMessage } from "./log";
import { publishWorkspaceEvent } from "./realtime";

/** Postgres first, then the workspace room; a publish failure only logs. */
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
      JSON.stringify({
        level: "error",
        event: "notification.create",
        type: input.type,
        workspaceId,
        message: errorMessage(error),
      }),
    );
  }
}
