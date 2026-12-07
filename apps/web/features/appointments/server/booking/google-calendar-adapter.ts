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

export function googleCalendarAdapter(
  accessToken: string,
  fetchImpl: GoogleCalendarFetch = fetch,
): CalendarProvider {
  const events: CalendarProvider["events"] = {
    eventIdForAppointment: googleEventIdForAppointment,
    createEvent: async (event) =>
      fromGoogleEvent(
        await createGoogleCalendarEvent({
          accessToken,
          calendarId: GOOGLE_CALENDAR_ID,
          event: toGoogleEvent(event),
          fetchImpl,
        }),
      ),
    getEvent: async (eventId) =>
      fromGoogleEvent(
        await getGoogleCalendarEvent({
          accessToken,
          calendarId: GOOGLE_CALENDAR_ID,
          eventId,
          fetchImpl,
        }),
      ),
    patchEvent: async (eventId, event, ifMatch) =>
      fromGoogleEvent(
        await updateGoogleCalendarEvent({
          accessToken,
          calendarId: GOOGLE_CALENDAR_ID,
          eventId,
          event: toGoogleEventPatch(event),
          ifMatch,
          fetchImpl,
        }),
      ),
    deleteEvent: (eventId, ifMatch) =>
      deleteGoogleCalendarEvent({
        accessToken,
        calendarId: GOOGLE_CALENDAR_ID,
        eventId,
        ifMatch,
        fetchImpl,
      }),
  };

  return {
    events,
    async busy(from, to) {
      try {
        return await fetchGoogleFreeBusy({
          accessToken,
          calendarId: GOOGLE_CALENDAR_ID,
          timeMin: from,
          timeMax: to,
          fetchImpl,
        });
      } catch (error) {
        if (error instanceof CalendarProviderError) {
          throw new CalendarProviderError("unavailable", error.message);
        }
        throw error;
      }
    },
  };
}
