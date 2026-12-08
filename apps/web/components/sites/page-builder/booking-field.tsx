"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId } from "react";
import {
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { Link } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";

/** Picks which booking widget the block shows inline on the published page. */
export function BookingWidgetField({
  value,
  onChange,
}: {
  value: string;
  onChange: (widgetId: string) => void;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const widgets = useQuery(orpc.calendarWidgets.list.queryOptions());
  const items = (widgets.data ?? []).map((widget) => ({
    value: widget.id,
    label: widget.name,
  }));

  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor={`${id}-widget`}>
          {t("builder.booking.widget")}
        </FieldLabel>
        <Select
          items={items}
          value={value}
          onValueChange={(next) => onChange(next ?? "")}
        >
          <SelectTrigger id={`${id}-widget`}>
            <SelectValue placeholder={t("builder.booking.choose")} />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {widgets.isSuccess && items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("builder.booking.none")}{" "}
          <Link
            href="/dashboard/appointments/widgets"
            className="underline underline-offset-2"
          >
            {t("builder.booking.create")}
          </Link>
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t("builder.booking.domainHint")}
      </p>
    </div>
  );
}
