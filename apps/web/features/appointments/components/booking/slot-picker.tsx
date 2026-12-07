"use client";

import { useTranslations } from "next-intl";

import type { BookingAvailability } from "@systemcraft/shared";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The slot picker shared by the widget's booking panel and the /booking
 * page: one day selector over the days the availability returned, and the
 * slot list for the selected day. Slot times are labeled in the schedule's
 * time zone, which the label under the selector makes explicit.
 */

/** `YYYY-MM-DD` of an instant in a time zone (en-CA formats exactly like this). */
function dayKey(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}

/** "Mon, Nov 16" in a time zone. */
function dayLabel(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: timezone,
  }).format(new Date(instant));
}

/** "14:00" in a time zone. */
function clockLabel(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).format(new Date(instant));
}

export function SlotPicker({
  availability,
  value,
  onSelect,
  accent = false,
}: {
  availability: BookingAvailability;
  /** The chosen slot start, or `null`. */
  value: string | null;
  onSelect: (start: string) => void;
  /** Selected states follow the widget's `--widget-accent` variables instead of the default tokens. */
  accent?: boolean;
}) {
  const tA11y = useTranslations("a11y");
  const { timezone, slots } = availability;
  const days = useMemo(() => {
    const keys = [...new Set(slots.map((slot) => dayKey(slot, timezone)))];
    return keys.map((key) => ({
      key,
      label: dayLabel(
        slots.find((slot) => dayKey(slot, timezone) === key) ?? slots[0]!,
        timezone,
      ),
    }));
  }, [slots, timezone]);

  // "Which day is open" resets with the availability by remounting: parents
  // key this component on the availability they pass in.
  const selectedKey = value ? dayKey(value, timezone) : null;
  const [activeKey, setActiveKey] = useState<string | null>(
    selectedKey ?? days[0]?.key ?? null,
  );

  const daySlots = slots.filter((slot) => dayKey(slot, timezone) === activeKey);
  const selectedClasses = accent
    ? "bg-(--widget-accent) text-(--widget-accent-foreground)"
    : "bg-primary text-primary-foreground";
  const selectedRing = accent ? "ring-(--widget-accent)/50" : "ring-ring/50";

  return (
    <div className="flex flex-col gap-2">
      {days.length > 1 ? (
        <div
          role="group"
          aria-label={tA11y("pickADay")}
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          {days.map((day) => {
            const active = day.key === activeKey;
            return (
              <button
                key={day.key}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveKey(day.key)}
                className={cn(
                  "shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[color,transform] outline-none focus-visible:ring-2 active:scale-[0.97]",
                  selectedRing,
                  active
                    ? cn("border-transparent", selectedClasses)
                    : "hover:bg-muted",
                )}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {daySlots.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">
          No open times these days.
        </p>
      ) : (
        <ul
          aria-label={tA11y("pickATime")}
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-4"
        >
          {daySlots.map((slot) => {
            const active = slot === value;
            return (
              <li key={slot}>
                <button
                  type="button"
                  aria-pressed={active}
                  aria-label={`${dayLabel(slot, timezone)}, ${clockLabel(slot, timezone)}`}
                  onClick={() => onSelect(slot)}
                  className={cn(
                    "w-full rounded-lg border py-1.5 text-xs font-medium tabular-nums transition-[color,transform] outline-none focus-visible:ring-2 active:scale-[0.97]",
                    selectedRing,
                    active
                      ? cn("border-transparent", selectedClasses)
                      : "hover:bg-muted",
                  )}
                >
                  {clockLabel(slot, timezone)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-1 text-xs text-muted-foreground">
        Times are shown in {timezone}.
      </p>
    </div>
  );
}
