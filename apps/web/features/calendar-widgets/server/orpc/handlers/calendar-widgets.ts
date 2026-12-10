import "server-only";
import {
  createCalendarWidget,
  deleteCalendarWidget,
  getCalendarConnectionMeta,
  getCalendarWidget,
  listCalendarWidgets,
  renameCalendarWidget,
  updateCalendarWidget,
  type CalendarWidgetRecord,
} from "@systemcraft/db";
import {
  CalendarWidgetNotFoundError,
  type SavedCalendarWidget,
} from "@systemcraft/shared";
import { assertBookableCalendar } from "@/features/appointments/server";
import { assertLocationFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import {
  toCalendarWidgetSummary,
  toCalendarWidgetUpdate,
  toSavedCalendarWidget,
} from "../../settings";

async function toSaved(
  workspaceId: string,
  record: CalendarWidgetRecord | null,
): Promise<SavedCalendarWidget> {
  if (!record) throw new CalendarWidgetNotFoundError();
  return toSavedCalendarWidget(
    record,
    await getCalendarConnectionMeta(workspaceId),
  );
}

export const list = ownerProcedure.calendarWidgets.list.handler(
  async ({ context }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    return (await listCalendarWidgets(context.workspaceId)).map(
      toCalendarWidgetSummary,
    );
  },
);

export const create = ownerProcedure.calendarWidgets.create.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    return toCalendarWidgetSummary(
      await createCalendarWidget(context.workspaceId, input.name),
    );
  },
);

export const get = ownerProcedure.calendarWidgets.get.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    return toSaved(
      context.workspaceId,
      await getCalendarWidget(context.workspaceId, input.widgetId),
    );
  },
);

export const update = ownerProcedure.calendarWidgets.update.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    const { widgetId, ...settings } = input;
    // Only a calendar of this workspace that can hold bookings is accepted.
    await assertBookableCalendar(context.workspaceId, settings.calendarId);
    return toSaved(
      context.workspaceId,
      await updateCalendarWidget(
        context.workspaceId,
        widgetId,
        toCalendarWidgetUpdate(settings),
      ),
    );
  },
);

export const rename = ownerProcedure.calendarWidgets.rename.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    const widget = await renameCalendarWidget(
      context.workspaceId,
      input.widgetId,
      input.name,
    );
    if (!widget) throw new CalendarWidgetNotFoundError();
    return toCalendarWidgetSummary(widget);
  },
);

export const remove = ownerProcedure.calendarWidgets.delete.handler(
  async ({ context, input }) => {
    assertLocationFeature(context.workspaceFeatures, "bookingWidgets");
    const deleted = await deleteCalendarWidget(
      context.workspaceId,
      input.widgetId,
    );
    if (!deleted) throw new CalendarWidgetNotFoundError();
    return { success: true };
  },
);
