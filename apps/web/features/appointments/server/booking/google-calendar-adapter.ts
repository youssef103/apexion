import {
  CalendarProviderError,
  type CalendarEvent,
  type CalendarEventInput,
  type CalendarEventPatch,
  type CalendarProvider,
} from "@/platform/calendar/provider";
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  fetchGoogleFreeBusy,
  getGoogleCalendarEvent,
  updateGoogleCalendarEvent,
  type GoogleCalendarEvent,
  type GoogleCalendarEventInput,
  type GoogleCalendarEventPatch,
  type GoogleCalendarFetch,
} from "@/lib/google-calendar/client";
import { GOOGLE_CALENDAR_ID } from "@/lib/google-calendar/constants";

/** Google requires a base32hex id; UUID hex digits are valid and stable. */
export function googleEventIdForAppointment(appointmentId: string): string {
  return appointmentId.replaceAll("-", "");
}

/** Stable across retries so Google resolves the same Meet conference. */
export function conferenceRequestIdForAppointment(
  appointmentId: string,
): string {
  return appointmentId.replaceAll("-", "");
}

function toGoogleEvent(event: CalendarEventInput): GoogleCalendarEventInput {
  const { title, meetingRequestId, ...rest } = event;
  return {
    ...rest,
    summary: title,
    ...(meetingRequestId !== undefined
      ? { conferenceRequestId: meetingRequestId }
      : {}),
  };
}

function toGoogleEventPatch(
  event: CalendarEventPatch,
): GoogleCalendarEventPatch {
  const { title, meetingRequestId, ...rest } = event;
  return {
    ...rest,
    ...(title !== undefined ? { summary: title } : {}),
    ...(meetingRequestId !== undefined
      ? { conferenceRequestId: meetingRequestId }
      : {}),
  };
}

function fromGoogleEvent(event: GoogleCalendarEvent): CalendarEvent {
  return {
    id: event.id,
    revision: event.etag,
    start: event.start,
    end: event.end,
    conferenceUrl: event.meetLink,
    meetingRequestId: event.conferenceRequestId,
    conferenceStatus: event.conferenceStatus,
  };
}

export type GoogleCalendarAdapterOptions = {
  /** Where events are created, read, moved and deleted. Defaults to primary. */
  calendarId?: string;
  /** Calendars whose busy time counts. Defaults to the event calendar. */
  busyCalendarIds?: readonly string[];
};

export function googleCalendarAdapter(
  accessToken: string,
  fetchImpl: GoogleCalendarFetch = fetch,
  options: GoogleCalendarAdapterOptions = {},
): CalendarProvider {
  const eventCalendarId = options.calendarId ?? GOOGLE_CALENDAR_ID;
  const busyCalendarIds = options.busyCalendarIds?.length
    ? [...new Set(options.busyCalendarIds)]
    : [eventCalendarId];
  const events: CalendarProvider["events"] = {
    eventIdForAppointment: googleEventIdForAppointment,
    createEvent: async (event) =>
      fromGoogleEvent(
        await createGoogleCalendarEvent({
          accessToken,
          calendarId: eventCalendarId,
          event: toGoogleEvent(event),
          fetchImpl,
        }),
      ),
    getEvent: async (eventId) =>
      fromGoogleEvent(
        await getGoogleCalendarEvent({
          accessToken,
          calendarId: eventCalendarId,
          eventId,
          fetchImpl,
        }),
      ),
    patchEvent: async (eventId, event, ifMatch) =>
      fromGoogleEvent(
        await updateGoogleCalendarEvent({
          accessToken,
          calendarId: eventCalendarId,
          eventId,
          event: toGoogleEventPatch(event),
          ifMatch,
          fetchImpl,
        }),
      ),
    deleteEvent: (eventId, ifMatch) =>
      deleteGoogleCalendarEvent({
        accessToken,
        calendarId: eventCalendarId,
        eventId,
        ifMatch,
        fetchImpl,
      }),
  };

  return {
    events,
    async busy(from, to) {
      try {
        // Fail closed: one unreadable calendar makes the whole window unavailable.
        const perCalendar = await Promise.all(
          busyCalendarIds.map((calendarId) =>
            fetchGoogleFreeBusy({
              accessToken,
              calendarId,
              timeMin: from,
              timeMax: to,
              fetchImpl,
            }),
          ),
        );
        return perCalendar.flat();
      } catch (error) {
        if (error instanceof CalendarProviderError) {
          throw new CalendarProviderError("unavailable", error.message);
        }
        throw error;
      }
    },
  };
}
