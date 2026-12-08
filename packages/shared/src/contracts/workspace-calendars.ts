import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  CalendarCannotBookError,
  CalendarHasAppointmentsError,
  CalendarConnectionFailedError,
  CalendarNotConnectedError,
  WorkspaceCalendarNotFoundError,
  ownerErrors,
} from "../errors";
import {
  addWorkspaceCalendarsSchema,
  availableCalendarSchema,
  calendarConnectionSchema,
  calendarConnectionsSchema,
  connectIcloudSchema,
  connectIcsSchema,
  disconnectCalendarConnectionSchema,
  discoverCalendarsSchema,
  removeWorkspaceCalendarSchema,
  updateWorkspaceCalendarSchema,
  workspaceCalendarSchema,
} from "../schemas/workspace-calendar";

const calendarErrors = {
  ...ownerErrors,
  [CalendarNotConnectedError.code]: CalendarNotConnectedError,
  [CalendarCannotBookError.code]: CalendarCannotBookError,
  [CalendarHasAppointmentsError.code]: CalendarHasAppointmentsError,
  [CalendarConnectionFailedError.code]: CalendarConnectionFailedError,
  [WorkspaceCalendarNotFoundError.code]: WorkspaceCalendarNotFoundError,
};

/** Console: which calendars the workspace uses and what each one does. */
export const workspaceCalendarsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/workspace-calendars",
        summary: "List the calendars the workspace uses",
        tags: ["Calendars"],
      }),
    )
    .output(z.array(workspaceCalendarSchema)),
  discover: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/workspace-calendars/available",
        summary: "List the calendars the connected account offers",
        tags: ["Calendars"],
      }),
    )
    .input(discoverCalendarsSchema)
    .output(z.array(availableCalendarSchema)),
  connections: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/workspace-calendars/connections",
        summary: "List connected Outlook, iCloud and calendar-link accounts",
        tags: ["Calendars"],
      }),
    )
    .output(calendarConnectionsSchema),
  connectIcs: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/workspace-calendars/connections/ics",
        summary: "Connect a calendar from a public link",
        tags: ["Calendars"],
      }),
    )
    .input(connectIcsSchema)
    .output(calendarConnectionSchema),
  connectIcloud: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/workspace-calendars/connections/icloud",
        summary: "Connect Apple iCloud Calendar",
        tags: ["Calendars"],
      }),
    )
    .input(connectIcloudSchema)
    .output(calendarConnectionSchema),
  disconnectConnection: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/workspace-calendars/connections/{connectionId}",
        summary: "Disconnect an account and forget its calendars",
        tags: ["Calendars"],
      }),
    )
    .input(disconnectCalendarConnectionSchema)
    .output(z.object({ ok: z.literal(true) })),
  add: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/workspace-calendars",
        summary: "Add calendars from the connected account",
        tags: ["Calendars"],
      }),
    )
    .input(addWorkspaceCalendarsSchema)
    .output(z.array(workspaceCalendarSchema)),
  update: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "PATCH",
        path: "/workspace-calendars/{calendarId}",
        summary: "Change what a calendar does",
        tags: ["Calendars"],
      }),
    )
    .input(updateWorkspaceCalendarSchema)
    .output(workspaceCalendarSchema),
  remove: oc
    .errors(calendarErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/workspace-calendars/{calendarId}",
        summary: "Stop using a calendar",
        tags: ["Calendars"],
      }),
    )
    .input(removeWorkspaceCalendarSchema)
    .output(z.object({ ok: z.literal(true) })),
};
