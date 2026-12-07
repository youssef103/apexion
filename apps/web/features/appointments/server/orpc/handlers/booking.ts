import "server-only";
import {
  bookAppointment,
  cancelAppointment,
  getBookingAvailability,
  getSelfServiceAvailability,
  listBookableTypes,
  lookupAppointment,
  rescheduleAppointment,
} from "../../booking/service";
import {
  getWorkspaceFeatures,
  getWorkspaceIdForCalendarId,
} from "@systemcraft/db";
import {
  AppointmentNotFoundError,
  notificationKeys,
} from "@systemcraft/shared";
import { verifySelfServiceToken } from "../../booking/self-service-token";
import {
  BOOKING_PUBLIC_LIMITS,
  enforcePublicWriteLimit,
} from "@/platform/security/public-write-limit";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { notifyWorkspaceOnce } from "@/lib/orpc/handlers/notifications";
import { base, visitorProcedure } from "@/lib/orpc/procedures";

// New bookings require the appointments feature on. Self-service operations
// (lookup, reschedule, cancel) authorize with the booking's token alone and
// stay available: flags never strand an existing appointment.

export const listTypes = visitorProcedure.booking.listTypes.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return listBookableTypes(context.workspaceId);
  },
);

export const getAvailability = visitorProcedure.booking.getAvailability.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return getBookingAvailability(context.workspaceId, input);
  },
);

export const book = visitorProcedure.booking.book.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const result = await bookAppointment(
      context.workspaceId,
      context.visitor.id,
      input,
    );
    await notifyWorkspaceOnce(context.workspaceId, {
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
    return result;
  },
);

async function publicWorkspace(calendarId: string): Promise<string> {
  const workspaceId = await getWorkspaceIdForCalendarId(calendarId);
  if (!workspaceId) throw new AppointmentNotFoundError();
  assertFeature(await getWorkspaceFeatures(workspaceId), "appointments");
  return workspaceId;
}

export const publicListTypes = base.booking.publicListTypes.handler(
  async ({ input }) =>
    listBookableTypes(await publicWorkspace(input.calendarId)),
);

export const publicGetAvailability = base.booking.publicGetAvailability.handler(
  async ({ input }) => {
    const workspaceId = await publicWorkspace(input.calendarId);
    return getBookingAvailability(workspaceId, input);
  },
);

export const publicBook = base.booking.publicBook.handler(
  async ({ context, input }) => {
    await enforcePublicWriteLimit(
      context.headers,
      "booking.book",
      BOOKING_PUBLIC_LIMITS.book,
    );
    const { calendarId, bookingKey, ...booking } = input;
    const workspaceId = await publicWorkspace(calendarId);
    const result = await bookAppointment(
      workspaceId,
      null,
      booking,
      {},
      bookingKey,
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
    return result;
  },
);

// Self-service operations authorize with the booking's token alone; there is
// no visitor session to check.
async function limitSelfService(headers: Headers): Promise<void> {
  await enforcePublicWriteLimit(
    headers,
    "booking.selfService",
    BOOKING_PUBLIC_LIMITS.selfService,
  );
}

export const lookup = base.booking.lookup.handler(
  async ({ context, input }) => {
    await limitSelfService(context.headers);
    return lookupAppointment(input.token);
  },
);

export const selfServiceAvailability =
  base.booking.selfServiceAvailability.handler(async ({ context, input }) => {
    await limitSelfService(context.headers);
    return getSelfServiceAvailability(input.token);
  });

export const reschedule = base.booking.reschedule.handler(
  async ({ context, input }) => {
    await limitSelfService(context.headers);
    return rescheduleAppointment(input);
  },
);

export const cancel = base.booking.cancel.handler(
  async ({ context, input }) => {
    await limitSelfService(context.headers);
    const claims = await verifySelfServiceToken(input.token);
    const result = await cancelAppointment(input);
    if (claims) {
      await notifyWorkspaceOnce(claims.workspaceId, {
        type: "appointment_cancelled",
        ...notificationKeys("appointment_cancelled"),
        params: {
          appointmentId: result.id,
          typeTitle: result.typeTitle,
          start: result.start,
        },
        entityType: "appointment",
        entityId: result.id,
      });
    }
    return result;
  },
);
