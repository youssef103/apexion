import "server-only";
import {
  bookAppointment,
  cancelAppointment,
  getBookingAvailability,
  getSelfServiceAvailability,
  listBookableTypes,
  lookupAppointment,
  rescheduleAppointment,
} from "@/lib/booking/service";
import { notificationKeys } from "@systemcraft/shared";
import { verifySelfServiceToken } from "@/lib/booking/self-service-token";
import { assertFeature } from "../feature-guard";
import { notifyWorkspaceOnce } from "./notifications";
import { base, visitorProcedure } from "../procedures";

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

// Self-service operations authorize with the booking's token alone; there is
// no visitor session to check.
export const lookup = base.booking.lookup.handler(async ({ input }) =>
  lookupAppointment(input.token),
);

export const selfServiceAvailability =
  base.booking.selfServiceAvailability.handler(async ({ input }) =>
    getSelfServiceAvailability(input.token),
  );

export const reschedule = base.booking.reschedule.handler(async ({ input }) =>
  rescheduleAppointment(input),
);

export const cancel = base.booking.cancel.handler(async ({ input }) => {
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
});
