"use client";

import {
  SlotUnavailableError,
  type BookingResult,
  type CreateBookingInput,
} from "@systemcraft/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  WidgetBookingConfirmation,
  WidgetBookingPanel,
  type WidgetBookingApi,
} from "@/components/widget/widget-booking";
import { client } from "@/lib/orpc/client";

export function PublicCalendarBooking({ calendarId }: { calendarId: string }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <PublicCalendarBookingContent calendarId={calendarId} />
    </QueryClientProvider>
  );
}

function PublicCalendarBookingContent({ calendarId }: { calendarId: string }) {
  const t = useTranslations("widget");
  const router = useRouter();
  const pendingKey = useRef<string | null>(null);
  const [result, setResult] = useState<BookingResult | null>(null);
  const api = useMemo<WidgetBookingApi>(
    () => ({
      listTypes: () => client.booking.publicListTypes({ calendarId }),
      getAvailability: (input) =>
        client.booking.publicGetAvailability({ calendarId, ...input }),
      book: async (input: CreateBookingInput) => {
        const storageKey = `public-booking:${calendarId}`;
        let bookingKey = pendingKey.current ?? crypto.randomUUID();
        try {
          bookingKey = sessionStorage.getItem(storageKey) ?? bookingKey;
          sessionStorage.setItem(storageKey, bookingKey);
        } catch {
          // Private browsing can restrict storage; retries still work in this page.
        }
        pendingKey.current = bookingKey;
        const clearKey = () => {
          pendingKey.current = null;
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            // In-memory state was already cleared.
          }
        };
        try {
          const booked = await client.booking.publicBook({
            calendarId,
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
    [calendarId],
  );

  return (
    <main className="light flex min-h-svh items-center justify-center bg-muted/30 p-4 text-foreground">
      <div className="w-full max-w-[460px] rounded-2xl border bg-background p-5 shadow-sheet sm:p-6">
        <div className="mb-4 flex flex-col gap-1">
          <h1 className="text-lg font-semibold">{t("booking.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("booking.chooseAppointment")}
          </p>
        </div>
        {result?.token ? (
          <WidgetBookingConfirmation
            appointment={result.appointment}
            token={result.token}
          />
        ) : (
          <div className="relative min-h-[430px] overflow-hidden rounded-xl border">
            <WidgetBookingPanel
              api={api}
              onClose={() => router.back()}
              onBooked={setResult}
              className="relative inset-auto min-h-[430px]"
            />
          </div>
        )}
      </div>
    </main>
  );
}
