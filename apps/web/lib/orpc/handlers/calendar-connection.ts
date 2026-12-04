import "server-only";
import {
  disconnectGoogleCalendar,
  googleCalendarConnectionStatus,
} from "@/lib/google-calendar/connection";
import { assertFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";

export const getStatus = ownerProcedure.calendarConnection.getStatus.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const { oauthConfigured, connection } =
      await googleCalendarConnectionStatus(context.workspaceId);
    return {
      oauthConfigured,
      connected: connection !== null,
      calendarId: connection?.calendarId ?? null,
      bookingId: connection?.bookingId ?? null,
      calendarSummary: connection?.calendarSummary ?? null,
      calendarTimezone: connection?.calendarTimezone ?? null,
      connectedAt: connection?.connectedAt ?? null,
    };
  },
);

export const disconnect = ownerProcedure.calendarConnection.disconnect.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return disconnectGoogleCalendar(context.workspaceId);
  },
);
