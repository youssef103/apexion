"use client";

import type { CalendarWidgetSummary } from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  IconButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { useRouter } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { CALENDAR_WIDGETS_ROUTE, calendarWidgetRoute } from "../../lib/routes";
import { DeleteWidgetDialog, WidgetNameDialog } from "./widget-dialogs";

/** Switches between calendar widgets, and renames or deletes the one being edited. */
export function WidgetSwitcher({ widget }: { widget: CalendarWidgetSummary }) {
  const t = useTranslations("calendarWidgets");
  const router = useRouter();
  const { data: widgets } = useSuspenseQuery(
    orpc.calendarWidgets.list.queryOptions(),
  );
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const options = widgets.some((item) => item.id === widget.id)
    ? widgets
    : [widget, ...widgets];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={widget.id}
        onValueChange={(id) => {
          if (typeof id === "string" && id !== widget.id) {
            router.push(calendarWidgetRoute(id));
          }
        }}
      >
        <SelectTrigger
          aria-label={t("settings.selectorLabel")}
          className="w-56 max-w-full"
        >
          <SelectValue>
            {(value) =>
              options.find((item) => item.id === value)?.name ?? widget.name
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <IconButton
        label={t("list.rename", { name: widget.name })}
        variant="outline"
        onClick={() => setDialog("rename")}
      >
        <PencilIcon aria-hidden />
      </IconButton>
      <IconButton
        label={t("list.delete", { name: widget.name })}
        variant="outline"
        onClick={() => setDialog("delete")}
      >
        <Trash2Icon aria-hidden />
      </IconButton>

      {dialog === "rename" ? (
        <WidgetNameDialog
          kind="rename"
          widget={widget}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "delete" ? (
        <DeleteWidgetDialog
          widget={widget}
          onClose={() => setDialog(null)}
          onDeleted={() => router.replace(CALENDAR_WIDGETS_ROUTE)}
        />
      ) : null}
    </div>
  );
}
