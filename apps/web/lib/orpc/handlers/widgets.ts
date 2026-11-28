import "server-only";
import {
  createWidget,
  deleteWidget,
  listWidgets,
  renameWidget,
} from "@systemcraft/db";
import { LastWidgetError, WidgetNotFoundError } from "@systemcraft/shared";
import { ownerProcedure } from "../procedures";

export const list = ownerProcedure.widgets.list.handler(({ context }) =>
  listWidgets(context.workspaceId).then((widgets) =>
    widgets.map((widget) => ({ id: widget.id, name: widget.name })),
  ),
);

export const create = ownerProcedure.widgets.create.handler(
  ({ context, input }) => createWidget(context.workspaceId, input.name),
);

export const rename = ownerProcedure.widgets.rename.handler(
  async ({ context, input }) => {
    const widget = await renameWidget(
      context.workspaceId,
      input.widgetId,
      input.name,
    );
    if (!widget) throw new WidgetNotFoundError();
    return { id: widget.id, name: widget.name };
  },
);

export const remove = ownerProcedure.widgets.delete.handler(
  async ({ context, input }) => {
    const deleted = await deleteWidget(context.workspaceId, input.widgetId);
    if (!deleted) {
      const widgets = await listWidgets(context.workspaceId);
      if (widgets.length < 2) throw new LastWidgetError();
      throw new WidgetNotFoundError();
    }
    return { success: true };
  },
);
