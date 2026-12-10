import "server-only";
import {
  getPublicCalendarWidget,
  markCalendarWidgetInstalled,
  getWorkspaceFeatures,
  type CalendarWidgetRecord,
} from "@systemcraft/db";
import {
  CalendarWidgetNotFoundError,
  normalizeCalendarWidgetFeatures,
  normalizeDomain,
  notificationKeys,
} from "@systemcraft/shared";
import {
  bookAppointment,
  getBookingAvailability,
  listBookableTypes,
} from "@/features/appointments/server";
import {
  BOOKING_PUBLIC_LIMITS,
  enforcePublicWriteLimit,
} from "@/platform/security/public-write-limit";
import { assertLocationFeature } from "@/lib/orpc/feature-guard";
import { notifyWorkspaceOnce } from "@/lib/orpc/handlers/notifications";
import { base } from "@/lib/orpc/procedures";
import {
  applyWidgetFeatures,
  applyWidgetResultFeatures,
  toPublicCalendarWidgetConfig,
} from "../../settings";

// The workspace comes from the widget record only; the embed is unauthenticated.
async function publicWidget(widgetId: string): Promise<CalendarWidgetRecord> {
  const widget = await getPublicCalendarWidget(widgetId);
  if (!widget) throw new CalendarWidgetNotFoundError();
  assertLocationFeature(
    await getWorkspaceFeatures(widget.workspaceId),
    "bookingWidgets",
  );
  return widget;
}

export const getConfig = base.calendarWidget.getConfig.handler(
  async ({ context, input }) => {
    const widget = await publicWidget(input.widgetId);
    if (
      widget.snippetInstalledAt === null &&
      input.embedHost &&
      widget.allowedDomains.includes(normalizeDomain(input.embedHost))
    ) {
      await enforcePublicWriteLimit(
        context.headers,
        "calendarWidget.read",
        BOOKING_PUBLIC_LIMITS.read,
      );
      await markCalendarWidgetInstalled(widget.id);
    }
    return toPublicCalendarWidgetConfig(widget);
  },
);

export const listTypes = base.calendarWidget.listTypes.handler(
  async ({ context, input }) => {
    await enforcePublicWriteLimit(
      context.headers,
      "calendarWidget.read",
      BOOKING_PUBLIC_LIMITS.read,
    );
    return listBookableTypes((await publicWidget(input.widgetId)).workspaceId);
  },
);

export const getAvailability = base.calendarWidget.getAvailability.handler(
  async ({ context, input }) => {
    // Availability fans out to the calendar provider: limit it per client.
    await enforcePublicWriteLimit(
      context.headers,
      "calendarWidget.read",
      BOOKING_PUBLIC_LIMITS.read,
    );
    const { widgetId, ...availability } = input;
    const widget = await publicWidget(widgetId);
    return getBookingAvailability(widget.workspaceId, availability, {
      calendarId: widget.calendarId,
    });
  },
);

export const book = base.calendarWidget.book.handler(
  async ({ context, input }) => {
    await enforcePublicWriteLimit(
      context.headers,
      "booking.book",
      BOOKING_PUBLIC_LIMITS.book,
    );
    const { widgetId, bookingKey, ...booking } = input;
    const widget = await publicWidget(widgetId);
    const workspaceId = widget.workspaceId;
    const features = normalizeCalendarWidgetFeatures(widget.features);
    const result = await bookAppointment(
      workspaceId,
      null,
      applyWidgetFeatures(booking, features),
      {},
      bookingKey,
      { calendarId: widget.calendarId },
    );
    await notifyWorkspaceOnce(workspaceId, {
      type: "appointment_created",
      ...notificationKeys("appointment_created"),
      params: {
        appointmentId: result.appointment.id,
        typeTitle: result.appointment.typeTitle,
        start: result.appointment.start,
      },
      entityType: "appointment",
      entityId: result.appointment.id,
    });
    return applyWidgetResultFeatures(result, features);
  },
);
