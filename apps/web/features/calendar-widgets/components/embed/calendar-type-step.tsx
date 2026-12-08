"use client";

import type { BookableType } from "@systemcraft/shared";
import { ChevronRightIcon, MapPinIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export function CalendarTypeStep({
  types,
  onSelect,
}: {
  types: readonly BookableType[];
  onSelect: (type: BookableType) => void;
}) {
  const t = useTranslations("calendarEmbed");
  return (
    <ul className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      {types.map((type) => {
        const MeetingIcon =
          type.meetingType === "in-place" ? MapPinIcon : VideoIcon;
        return (
          <li key={type.id} className="border-b last:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(type)}
              className="group/type flex min-h-12 w-full items-center gap-3 px-3.5 py-3 text-start transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-(--widget-accent)/50 focus-visible:ring-inset"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium break-words">
                  {type.title}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span>
                    {t("type.minutes", { count: type.durationMinutes })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MeetingIcon className="size-3" aria-hidden />
                    {type.meetingType === "in-place"
                      ? t("type.inPerson")
                      : t("type.videoCall")}
                  </span>
                </span>
              </span>
              <ChevronRightIcon
                className="size-4 shrink-0 text-(--widget-accent) transition-transform group-hover/type:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover/type:-translate-x-0.5"
                aria-hidden
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
