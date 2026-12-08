import "server-only";
import { listWorkspaceCalendars } from "@systemcraft/db";
import {
  CalendarCannotBookError,
  CalendarNotConnectedError,
  WorkspaceCalendarNotFoundError,
} from "@systemcraft/shared";
import {
  GOOGLE_CALENDAR_ID,
  GoogleCalendarConnectionInvalidError,
  googleCalendarAccessTokenForWorkspace,
} from "@/lib/google-calendar/connection";
import {
  microsoftAccessToken,
  requireConnection,
} from "@/lib/calendar-providers/access";
import {
  ProviderCredentialsInvalidError,
  icloudCredentialsSchema,
  icsCredentialsSchema,
  openCredentials,
} from "@/lib/calendar-providers/credentials";
import {
  IcloudAuthError,
  icloudBusy,
  icloudEvents,
} from "@/lib/calendar-providers/icloud";
import { IcsFeedError, icsFeedBusy } from "@/lib/calendar-providers/ics-feed";
import {
  GraphAuthError,
  graphBusy,
  graphEvents,
} from "@/lib/microsoft-calendar/graph";
import type { CalendarProvider } from "@/platform/calendar/provider";
import { googleCalendarAdapter } from "./google-calendar-adapter.ts";

/**
 * The provider calendar a new booking is created on: the appointment type's
 * own calendar when it has one that still exists and can hold events,
 * otherwise the workspace default. Null while the workspace has not set
 * calendars up (the legacy primary calendar applies).
 */
export async function defaultBookingCalendarId(
  workspaceId: string,
  typeCalendarId?: string | null,
): Promise<string | null> {
  const calendars = await listWorkspaceCalendars(workspaceId);
  const own = typeCalendarId
    ? calendars.find(
        (calendar) => calendar.id === typeCalendarId && !calendar.readOnly,
      )
    : undefined;
  return (
    own?.externalId ??
    calendars.find((calendar) => calendar.isDefault && !calendar.readOnly)
      ?.externalId ??
    null
  );
}

/** Rejects a type's calendar that isn't in the workspace or can't take bookings. */
export async function assertBookableCalendar(
  workspaceId: string,
  calendarId: string | null | undefined,
): Promise<void> {
  if (!calendarId) return;
  const calendar = (await listWorkspaceCalendars(workspaceId)).find(
    (candidate) => candidate.id === calendarId,
  );
  if (!calendar) throw new WorkspaceCalendarNotFoundError();
  if (calendar.readOnly) throw new CalendarCannotBookError();
}

/**
 * The workspace's calendar access. Events live on `eventCalendarId` (the
 * legacy Google primary calendar when omitted, which is what appointments
 * made before multiple calendars point at). Busy time is the union of every
 * calendar set to block it plus the event calendar itself, read from each
 * calendar's own provider. Any provider that can't answer fails the whole
 * lookup: an unreadable calendar must never look free.
 */
export async function calendarForWorkspace(
  workspaceId: string,
  eventCalendarId?: string | null,
): Promise<CalendarProvider> {
  try {
    const rows = await listWorkspaceCalendars(workspaceId);
    const eventRow = eventCalendarId
      ? rows.find((row) => row.externalId === eventCalendarId)
      : undefined;
    // A calendar that is gone (removed or its account disconnected) must not
    // fall through to Google: its events still live on the old provider.
    if (
      eventCalendarId &&
      !eventRow &&
      eventCalendarId !== GOOGLE_CALENDAR_ID
    ) {
      throw new CalendarNotConnectedError();
    }
    const eventProvider = eventRow?.provider ?? "google";
    const busyRows = rows.filter(
      (row) => row.blocksBusy || (eventRow && row.id === eventRow.id),
    );
    const googleBusyIds = busyRows
      .filter((row) => row.provider === "google")
      .map((row) => row.externalId);

    const needsGoogle = eventProvider === "google" || googleBusyIds.length > 0;
    const google = needsGoogle
      ? googleCalendarAdapter(
          await googleCalendarAccessTokenForWorkspace(workspaceId),
          fetch,
          {
            calendarId:
              eventCalendarId && eventProvider === "google"
                ? eventCalendarId
                : GOOGLE_CALENDAR_ID,
            busyCalendarIds:
              eventProvider === "google"
                ? [eventCalendarId ?? GOOGLE_CALENDAR_ID, ...googleBusyIds]
                : googleBusyIds,
          },
        )
      : null;

    const events = await eventClientFor(
      workspaceId,
      eventProvider,
      eventRow,
      google,
    );
    const sources = await otherBusySources(workspaceId, busyRows);
    return {
      events: guardEvents(events),
      busy: (from, to) =>
        guarded(async () => {
          const lists = await Promise.all([
            google && (googleBusyIds.length > 0 || eventProvider === "google")
              ? google.busy(from, to)
              : Promise.resolve([]),
            ...sources.map((source) => source(from, to)),
          ]);
          return lists.flat();
        }),
    };
  } catch (error) {
    if (isReconnectError(error)) throw new CalendarNotConnectedError();
    throw error;
  }
}

/** A provider that needs the owner to sign in again reads as "not connected". */
async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isReconnectError(error)) throw new CalendarNotConnectedError();
    throw error;
  }
}

function guardEvents(
  events: CalendarProvider["events"],
): CalendarProvider["events"] {
  return {
    eventIdForAppointment: (id) => events.eventIdForAppointment(id),
    createEvent: (input) => guarded(() => events.createEvent(input)),
    getEvent: (id) => guarded(() => events.getEvent(id)),
    patchEvent: (id, patch, ifMatch) =>
      guarded(() => events.patchEvent(id, patch, ifMatch)),
    deleteEvent: (id, ifMatch) =>
      guarded(() => events.deleteEvent(id, ifMatch)),
  };
}

function isReconnectError(error: unknown): boolean {
  return (
    error instanceof GoogleCalendarConnectionInvalidError ||
    error instanceof ProviderCredentialsInvalidError ||
    error instanceof GraphAuthError ||
    error instanceof IcloudAuthError ||
    error instanceof IcsFeedError
  );
}

type Rows = Awaited<ReturnType<typeof listWorkspaceCalendars>>;
type BusySource = CalendarProvider["busy"];

async function eventClientFor(
  workspaceId: string,
  provider: Rows[number]["provider"],
  row: Rows[number] | undefined,
  google: CalendarProvider | null,
): Promise<CalendarProvider["events"]> {
  if (provider === "google" || !row) {
    if (!google) throw new CalendarNotConnectedError();
    return google.events;
  }
  if (provider === "microsoft" && row.connectionId) {
    return graphEvents(
      await microsoftAccessToken(workspaceId, row.connectionId),
      row.externalId,
    );
  }
  if (provider === "icloud" && row.connectionId) {
    const record = await requireConnection(workspaceId, row.connectionId);
    const account = openCredentials(record, icloudCredentialsSchema);
    return icloudEvents(account, row.externalId);
  }
  // A calendar link is read-only and never holds events.
  throw new CalendarCannotBookError();
}

/** Busy readers for every non-Google calendar, grouped by connection. */
async function otherBusySources(
  workspaceId: string,
  rows: Rows,
): Promise<BusySource[]> {
  const byConnection = new Map<string, Rows>();
  for (const row of rows) {
    if (row.provider === "google" || !row.connectionId) continue;
    byConnection.set(row.connectionId, [
      ...(byConnection.get(row.connectionId) ?? []),
      row,
    ]);
  }
  const sources: BusySource[] = [];
  for (const [connectionId, group] of byConnection) {
    const provider = group[0]!.provider;
    if (provider === "microsoft") {
      const token = await microsoftAccessToken(workspaceId, connectionId);
      const ids = group.map((row) => row.externalId);
      sources.push((from, to) => graphBusy(token, ids, from, to));
    } else if (provider === "icloud") {
      const account = openCredentials(
        await requireConnection(workspaceId, connectionId),
        icloudCredentialsSchema,
      );
      const urls = group.map((row) => row.externalId);
      sources.push((from, to) => icloudBusy(account, urls, from, to));
    } else if (provider === "ics") {
      const { url } = openCredentials(
        await requireConnection(workspaceId, connectionId),
        icsCredentialsSchema,
      );
      sources.push((from, to) => icsFeedBusy(url, from, to));
    }
  }
  return sources;
}
