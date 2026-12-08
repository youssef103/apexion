"use client";

import {
  SlotUnavailableError,
  type BookableTypeList,
  type BookingAvailability,
  type BookingAvailabilityInput,
  type BookingResult,
  type CreateBookingInput,
} from "@systemcraft/shared";
import { useMemo, useRef } from "react";
import { client } from "@/lib/orpc/client";

export type CalendarBookingApi = {
  listTypes: () => Promise<BookableTypeList>;
  getAvailability: (
    input: BookingAvailabilityInput,
  ) => Promise<BookingAvailability>;
  book: (input: CreateBookingInput) => Promise<BookingResult>;
};

export const calendarEmbedKeys = {
  types: (widgetId: string) => ["calendar-widget", widgetId, "types"] as const,
  availability: (widgetId: string, typeId: string) =>
    ["calendar-widget", widgetId, "availability", typeId] as const,
};

function readStoredKey(storageKey: string): string | null {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    // Third-party iframes can have storage blocked; the in-memory key still dedupes retries.
    return null;
  }
}

function writeStoredKey(storageKey: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(storageKey);
    else sessionStorage.setItem(storageKey, value);
  } catch {
    // In-memory state is the fallback.
  }
}

/**
 * The public procedures keyed by widget id. A booking keeps one idempotency
 * key until it succeeds or the slot is gone, so a retry after a dropped
 * response can't book twice.
 */
export function useCalendarBookingApi(widgetId: string): CalendarBookingApi {
  const pendingKey = useRef<string | null>(null);
  return useMemo<CalendarBookingApi>(
    () => ({
      listTypes: () => client.calendarWidget.listTypes({ widgetId }),
      getAvailability: (input) =>
        client.calendarWidget.getAvailability({ widgetId, ...input }),
      book: async (input) => {
        const storageKey = `calendar-widget-booking:${widgetId}`;
        const bookingKey =
          readStoredKey(storageKey) ??
          pendingKey.current ??
          crypto.randomUUID();
        writeStoredKey(storageKey, bookingKey);
        pendingKey.current = bookingKey;
        const clearKey = () => {
          pendingKey.current = null;
          writeStoredKey(storageKey, null);
        };
        try {
          const booked = await client.calendarWidget.book({
            widgetId,
            bookingKey,
            ...input,
          });
          clearKey();
          return booked;
        } catch (error) {
          if (error instanceof SlotUnavailableError) clearKey();
          throw error;
        }
      },
    }),
    [widgetId],
  );
}
