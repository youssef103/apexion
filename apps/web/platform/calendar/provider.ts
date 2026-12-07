export type CalendarConferenceStatus =
  "none" | "pending" | "success" | "failure";

export type CalendarEvent = {
  id: string;
  /** Opaque revision token used for conditional writes. */
  revision: string;
  start: string | null;
  end: string | null;
  /** Conferencing URL supplied by the calendar provider. */
  conferenceUrl: string | null;
  meetingRequestId: string | null;
  conferenceStatus: CalendarConferenceStatus;
};

export type CalendarEventInput = {
  /** Stable id for idempotent creation when supported by the provider. */
  id?: string | null;
  title: string;
  description?: string | null;
  location?: string | null;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
  attendees?: Array<{ email: string; displayName?: string }>;
  meetingRequestId?: string | null;
};

export type CalendarEventPatch = Partial<CalendarEventInput>;

export type CalendarProviderErrorKind =
  | "already_exists"
  | "not_found"
  | "version_conflict"
  | "unavailable"
  | "provider_error";

export class CalendarProviderError extends Error {
  readonly kind: CalendarProviderErrorKind;

  constructor(kind: CalendarProviderErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "CalendarProviderError";
  }
}

export type CalendarBusyInterval = { start: string; end: string };

export type AppointmentEventClient = {
  eventIdForAppointment(appointmentId: string): string;
  createEvent(event: CalendarEventInput): Promise<CalendarEvent>;
  getEvent(eventId: string): Promise<CalendarEvent>;
  patchEvent(
    eventId: string,
    patch: CalendarEventPatch,
    ifMatch?: string,
  ): Promise<CalendarEvent>;
  deleteEvent(
    eventId: string,
    ifMatch?: string,
  ): Promise<"deleted" | "notFound">;
};

export type CalendarProvider = {
  events: AppointmentEventClient;
  busy(from: string, to: string): Promise<CalendarBusyInterval[]>;
};
