"use client";

import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@systemcraft/design-system/components";
import { AddCalendarDialog } from "./add-calendar-dialog";
import { CalendarDot, useCalendarScope } from "./calendar-scope";

/**
 * Narrows the schedule to one calendar, and adds another. The calendar chips
 * only appear once there are two or more to choose between.
 */
export function CalendarSwitcher() {
  const t = useTranslations("appointments");
  const { calendars, filterId, setFilterId } = useCalendarScope();
  const [adding, setAdding] = useState(false);

  const chip =
    "h-9 max-w-full rounded-full px-3.5 aria-pressed:border-foreground/50 aria-pressed:bg-muted";

  return (
    <div
      role="group"
      aria-label={t("calendars.switcherLabel")}
      className="flex flex-wrap items-center gap-2"
    >
      {calendars.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          aria-pressed={filterId === null}
          className={chip}
          onClick={() => setFilterId(null)}
        >
          {t("calendars.all")}
          <span className="text-muted-foreground tabular-nums">
            {calendars.length}
          </span>
        </Button>
      ) : null}
      {calendars.map((calendar) => (
        <Button
          key={calendar.id}
          type="button"
          variant="outline"
          aria-pressed={filterId === calendar.id}
          className={chip}
          onClick={() => setFilterId(calendar.id)}
        >
          <CalendarDot color={calendar.color} />
          <span className="truncate">{calendar.name}</span>
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => setAdding(true)}
        className="h-9 rounded-full border-dashed px-3.5 text-muted-foreground"
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        {t("calendars.add")}
      </Button>
      {adding ? <AddCalendarDialog onOpenChange={setAdding} /> : null}
    </div>
  );
}
