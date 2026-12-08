"use client";

import {
  type OwnerAppointment,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { orpc } from "@/lib/orpc/client";

/** Appointments made before several calendars existed live on the primary calendar. */
const LEGACY_EXTERNAL_ID = "primary";

type CalendarScope = {
  calendars: WorkspaceCalendar[];
  /** The calendar the schedule is narrowed to, or null for all of them. */
  filterId: string | null;
  setFilterId: (id: string | null) => void;
  /** The calendar an appointment's event lives on, when it is known. */
  calendarOf: (appointment: OwnerAppointment) => WorkspaceCalendar | null;
  /** False when the schedule is narrowed to another calendar. */
  matches: (appointment: OwnerAppointment) => boolean;
};

const ScopeContext = createContext<CalendarScope | null>(null);

export function CalendarScopeProvider({ children }: { children: ReactNode }) {
  const { data: calendars } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const [selectedId, setFilterId] = useState<string | null>(null);
  // A calendar removed while selected falls back to showing everything.
  const filterId = calendars.some((calendar) => calendar.id === selectedId)
    ? selectedId
    : null;

  const value = useMemo<CalendarScope>(() => {
    const calendarOf = (appointment: OwnerAppointment) =>
      calendars.find(
        (calendar) =>
          calendar.externalId ===
          (appointment.calendarExternalId ?? LEGACY_EXTERNAL_ID),
      ) ??
      // Only appointments from before multiple calendars belong to the
      // default; one on a calendar that is gone is shown as unknown.
      (appointment.calendarExternalId === null
        ? (calendars.find((calendar) => calendar.isDefault) ?? null)
        : null);
    return {
      calendars,
      filterId,
      setFilterId,
      calendarOf,
      matches: (appointment) => {
        const calendar = calendarOf(appointment);
        if (!filterId) return !calendar || calendar.showInSchedule;
        return calendar?.id === filterId;
      },
    };
  }, [calendars, filterId]);

  return (
    <ScopeContext.Provider value={value}>{children}</ScopeContext.Provider>
  );
}

const EMPTY_SCOPE: CalendarScope = {
  calendars: [],
  filterId: null,
  setFilterId: () => {},
  calendarOf: () => null,
  matches: () => true,
};

/** Outside a provider (an isolated render, say) every appointment shows. */
export function useCalendarScope(): CalendarScope {
  return useContext(ScopeContext) ?? EMPTY_SCOPE;
}

export function CalendarDot({
  color,
  className,
}: {
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2.5 shrink-0 rounded-full ${className ?? ""}`}
      style={{ backgroundColor: color }}
    />
  );
}
