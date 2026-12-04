import * as z from "zod";

/**
 * How the dashboard sees the workspace's Google Calendar connection. It
 * distinguishes the three setup states: the deployment's Google OAuth app
 * isn't configured (`oauthConfigured`), the workspace isn't connected
 * (`connected`), or it is connected (with the calendar's details). No
 * credential material is ever included.
 */
export const calendarConnectionStatusSchema = z.object({
  oauthConfigured: z.boolean(),
  connected: z.boolean(),
  calendarId: z.string().nullable(),
  bookingId: z.string().uuid().nullish(),
  calendarSummary: z.string().nullable(),
  calendarTimezone: z.string().nullable(),
  connectedAt: z.string().nullable(),
});
export type CalendarConnectionStatus = z.infer<
  typeof calendarConnectionStatusSchema
>;

export const disconnectCalendarConnectionResultSchema = z.object({
  /** The workspace has no stored Google Calendar credentials anymore. */
  ok: z.boolean(),
  /** Whether Google accepted the best-effort revocation of the refresh token. */
  revoked: z.boolean(),
});
export type DisconnectCalendarConnectionResult = z.infer<
  typeof disconnectCalendarConnectionResultSchema
>;
