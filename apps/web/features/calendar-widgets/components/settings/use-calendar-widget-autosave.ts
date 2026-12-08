"use client";

import type {
  CalendarWidgetSettings,
  CalendarWidgetSettingsInput,
  SavedCalendarWidget,
} from "@systemcraft/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { AutosaveStatus } from "@/components/widget-settings/use-widget-settings-autosave";
import { client, orpc } from "@/lib/orpc/client";
import { createAutosaveQueue } from "../../lib/autosave-queue";
import { serializeSettings, toSettings } from "../../lib/form";
import type { CalendarWidgetForm } from "./form";

export type CalendarWidgetAutosave = {
  status: AutosaveStatus;
  retry: () => void;
};

const TEXT_DELAY_MS = 900;
const DISCRETE_DELAY_MS = 100;

const FIELDS = [
  "mode",
  "position",
  "color",
  "provider",
  "calendarId",
  "title",
  "buttonLabel",
  "confirmationMessage",
  "features",
  "allowedDomains",
] as const satisfies readonly (keyof CalendarWidgetSettingsInput)[];

type Field = (typeof FIELDS)[number];

function delayFor(field: Field): number {
  switch (field) {
    case "title":
    case "buttonLabel":
    case "confirmationMessage":
      return TEXT_DELAY_MS;
    case "mode":
    case "position":
    case "color":
    case "provider":
    case "calendarId":
    case "features":
    case "allowedDomains":
      return DISCRETE_DELAY_MS;
    default: {
      const unhandled: never = field;
      return unhandled;
    }
  }
}

function fieldOf(name: string | undefined): Field {
  const root = name?.split(".", 1)[0];
  return FIELDS.find((field) => field === root) ?? "allowedDomains";
}

/**
 * Saves the full settings snapshot after each valid edit, with the same
 * guarantees as the chat widget's autosave: one save in flight, later edits
 * collapse into the newest snapshot, and a pending or failed edit is still sent
 * when the owner leaves the page. The queue itself lives in `autosave-queue`.
 */
export function useCalendarWidgetAutosave(
  widgetId: string,
  form: CalendarWidgetForm,
  saved: CalendarWidgetSettings,
): CalendarWidgetAutosave {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AutosaveStatus>("idle");

  const [queue] = useState(() =>
    createAutosaveQueue<CalendarWidgetSettings>({
      widgetId,
      initialSerialized: serializeSettings(saved),
      parse: () => {
        const parsed = toSettings(form.getValues());
        return parsed.success
          ? { success: true, settings: parsed.settings }
          : { success: false };
      },
      serialize: serializeSettings,
      save: async (entry) => {
        const result: SavedCalendarWidget = await client.calendarWidgets.update(
          { ...entry.settings, widgetId: entry.widgetId },
        );
        queryClient.setQueryData(
          orpc.calendarWidgets.get.queryKey({
            input: { widgetId: entry.widgetId },
          }),
          result,
        );
        queryClient.setQueryData(
          orpc.calendarWidgets.list.queryKey(),
          (current) =>
            current?.map((widget) =>
              widget.id === result.widget.id ? result.widget : widget,
            ),
        );
      },
      onStatus: setStatus,
    }),
  );

  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      queue.schedule(delayFor(fieldOf(name)));
    });
    return () => subscription.unsubscribe();
  }, [form, queue]);

  // Leaving the page shouldn't drop a debounced or failed edit.
  useEffect(() => () => queue.dispose(), [queue]);

  useEffect(() => {
    const unsaved =
      status === "pending" ||
      status === "saving" ||
      status === "failed" ||
      status === "invalid";
    if (!unsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status]);

  return { status, retry: queue.sendNow };
}
