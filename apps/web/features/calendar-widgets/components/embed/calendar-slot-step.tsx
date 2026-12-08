"use client";

import type { BookingAvailability } from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/components";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { SlotPicker } from "@/features/appointments/booking";
import { bookingIssue } from "./booking-issue";
import {
  CalendarErrorState,
  CalendarSlotsLoadingState,
  CalendarUnavailableState,
} from "./calendar-embed-states";
import {
  type CalendarBookingApi,
  calendarEmbedKeys,
} from "./use-calendar-booking-api";

export function CalendarSlotStep({
  api,
  widgetId,
  typeId,
  override,
  value,
  notice,
  onSelect,
  onContinue,
}: {
  api: CalendarBookingApi;
  widgetId: string;
  typeId: string;
  /** Availability carried in from a taken-slot error; replaces the fetch. */
  override: BookingAvailability | null;
  value: string | null;
  notice: string | null;
  onSelect: (start: string) => void;
  onContinue: () => void;
}) {
  const t = useTranslations("calendarEmbed");
  const query = useQuery({
    queryKey: calendarEmbedKeys.availability(widgetId, typeId),
    queryFn: () => api.getAvailability({ typeId }),
    enabled: override === null,
  });
  const data = override ?? query.data ?? null;

  if (data === null) {
    if (query.isError) {
      return bookingIssue(query.error) === "unavailable" ? (
        <CalendarUnavailableState />
      ) : (
        <CalendarErrorState onRetry={() => void query.refetch()} />
      );
    }
    return <CalendarSlotsLoadingState />;
  }

  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p
          role="status"
          className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {notice}
        </p>
      ) : null}
      <SlotPicker
        key={`${typeId}:${data.slots.length}:${data.slots[0] ?? ""}`}
        availability={data}
        value={value}
        onSelect={onSelect}
        accent
      />
      <Button
        size="lg"
        disabled={!value}
        onClick={onContinue}
        className="w-full bg-(--widget-accent) text-(--widget-accent-foreground) hover:bg-(--widget-accent)/90 focus-visible:ring-(--widget-accent)/50"
      >
        {value ? t("slot.continue") : t("slot.pickTime")}
      </Button>
    </div>
  );
}
