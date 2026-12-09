import * as z from "zod";
import { bookingSettingsSchema } from "./appointments.ts";

/** Where a calendar comes from. Only Google has its own connection table. */
export const WORKSPACE_CALENDAR_PROVIDERS = [
  "google",
  "microsoft",
  "icloud",
  "ics",
] as const;
export const workspaceCalendarProviderSchema = z.enum(
  WORKSPACE_CALENDAR_PROVIDERS,
);
export type WorkspaceCalendarProvider = z.infer<
  typeof workspaceCalendarProviderSchema
>;

/** Providers that keep their account as a stored connection. */
export const CONNECTION_CALENDAR_PROVIDERS = [
  "microsoft",
  "icloud",
  "ics",
] as const;
export const connectionProviderSchema = z.enum(CONNECTION_CALENDAR_PROVIDERS);
export type ConnectionProvider = z.infer<typeof connectionProviderSchema>;

/** A connected account the dashboard may list: never any credential. */
export const calendarConnectionSchema = z.object({
  id: z.uuid(),
  provider: connectionProviderSchema,
  label: z.string(),
  needsReconnect: z.boolean(),
  connectedAt: z.string(),
});
export type CalendarProviderConnection = z.infer<
  typeof calendarConnectionSchema
>;

export const calendarConnectionsSchema = z.object({
  /** Microsoft sign-in is set up on this deployment. */
  microsoftConfigured: z.boolean(),
  items: z.array(calendarConnectionSchema),
});

export const CALENDAR_LINK_MAX = 2000;
export const connectIcsSchema = z.object({
  /** Public https (or webcal) address of an .ics feed. */
  url: z.string().trim().min(8).max(CALENDAR_LINK_MAX),
  name: z.string().trim().min(1).max(80).optional(),
});

export const connectIcloudSchema = z.object({
  appleId: z.email().max(254),
  /** An app-specific password made at appleid.apple.com, never the Apple ID password. */
  appPassword: z.string().trim().min(8).max(64),
});

export const disconnectCalendarConnectionSchema = z.object({
  connectionId: z.uuid(),
});

export const discoverCalendarsSchema = z.object({
  provider: workspaceCalendarProviderSchema.optional(),
  /** A connected account of Outlook, iCloud or a link; Google needs none. */
  connectionId: z.uuid().optional(),
});

export const WORKSPACE_CALENDAR_NAME_MAX = 80;
export const WORKSPACE_CALENDAR_MAX = 20;

/** A palette the schedule can color-code with; stored as the hex value. */
export const WORKSPACE_CALENDAR_COLORS = [
  "#4f8df7",
  "#2fb5a8",
  "#e0a832",
  "#a77be0",
  "#e0707a",
  "#6fb35a",
] as const;

const colorSchema = z.enum(WORKSPACE_CALENDAR_COLORS);
const nameSchema = z.string().trim().min(1).max(WORKSPACE_CALENDAR_NAME_MAX);

export const workspaceCalendarSchema = z.object({
  id: z.uuid(),
  provider: workspaceCalendarProviderSchema,
  externalId: z.string(),
  name: z.string(),
  color: z.string(),
  timezone: z.string().nullable(),
  /** Read-only calendars show busy time but can't hold bookings. */
  readOnly: z.boolean(),
  /** Appointments from this calendar appear in the Appointments schedule. */
  showInSchedule: z.boolean(),
  /** Times this calendar is busy are not offered to visitors. */
  blocksBusy: z.boolean(),
  /** Own booking hours, window and notice; null uses the shared schedule. */
  bookingSettings: bookingSettingsSchema.nullable(),
  /** The connected account this calendar belongs to; null for Google. */
  connectionId: z.uuid().nullable(),
  /** Mailbox that sends booking emails; null uses the workspace's default mailbox. */
  mailboxId: z.uuid().nullable(),
  /** New bookings are created here unless an appointment type says otherwise. */
  isDefault: z.boolean(),
});
export type WorkspaceCalendar = z.infer<typeof workspaceCalendarSchema>;

/** Stored calendar hours when they are valid; anything else means the shared schedule. */
export function parseCalendarBookingSettings(raw: unknown) {
  const parsed = bookingSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** A calendar the connected account offers, before it is added. */
export const availableCalendarSchema = z.object({
  provider: workspaceCalendarProviderSchema,
  connectionId: z.uuid().nullable(),
  externalId: z.string(),
  name: z.string(),
  timezone: z.string().nullable(),
  /** Events can't be created on read-only calendars, so they can't take bookings. */
  readOnly: z.boolean(),
  added: z.boolean(),
});
export type AvailableCalendar = z.infer<typeof availableCalendarSchema>;

export const addWorkspaceCalendarsSchema = z.object({
  provider: workspaceCalendarProviderSchema,
  connectionId: z.uuid().optional(),
  calendars: z
    .array(z.object({ externalId: z.string().min(1).max(320) }))
    .min(1)
    .max(WORKSPACE_CALENDAR_MAX),
  showInSchedule: z.boolean(),
  blocksBusy: z.boolean(),
  makeDefault: z.boolean(),
});

export const updateWorkspaceCalendarSchema = z.object({
  calendarId: z.uuid(),
  name: nameSchema.optional(),
  color: colorSchema.optional(),
  showInSchedule: z.boolean().optional(),
  blocksBusy: z.boolean().optional(),
  /** Own booking hours; null goes back to the shared schedule. */
  bookingSettings: bookingSettingsSchema.nullable().optional(),
  /** Only `true` is meaningful: another calendar loses the flag. */
  isDefault: z.literal(true).optional(),
  /** Mailbox for booking emails; null goes back to the workspace default. */
  mailboxId: z.uuid().nullable().optional(),
});

export const removeWorkspaceCalendarSchema = z.object({
  calendarId: z.uuid(),
});
