import "server-only";
import { CalendarNotConnectedError } from "@systemcraft/shared";
import {
  GoogleCalendarConnectionInvalidError,
  googleCalendarAccessTokenForWorkspace,
} from "@/lib/google-calendar/connection";
import type { CalendarProvider } from "@/platform/calendar/provider";
import { googleCalendarAdapter } from "./google-calendar-adapter.ts";

export async function calendarForWorkspace(
  workspaceId: string,
): Promise<CalendarProvider> {
  try {
    const accessToken =
      await googleCalendarAccessTokenForWorkspace(workspaceId);
    return googleCalendarAdapter(accessToken);
  } catch (error) {
    if (error instanceof GoogleCalendarConnectionInvalidError) {
      throw new CalendarNotConnectedError();
    }
    throw error;
  }
}
