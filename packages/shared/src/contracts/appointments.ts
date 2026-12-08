import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  appointmentErrors,
  appointmentTypeErrors,
  bookingErrors,
  bookingVisitorErrors,
  AppointmentNotFoundError,
  FeatureDisabledError,
  SiteRateLimitedError,
  ownerCancelAppointmentErrors,
  ownerErrors,
  selfServiceAvailabilityErrors,
  selfServiceErrors,
  selfServiceRescheduleErrors,
} from "../errors";
import {
  appointmentSchema,
  appointmentTypeSchema,
  bookingAvailabilityInputSchema,
  bookingAvailabilitySchema,
  bookingResultSchema,
  bookingSettingsSchema,
  calendarBlockRecordSchema,
  calendarBlockSchema,
  createBookingSchema,
  saveAppointmentTypeSchema,
  meetingTypeSchema,
  ownerCreateAppointmentSchema,
  ownerAppointmentSchema,
  selfServiceCancelSchema,
  selfServiceLookupSchema,
  selfServiceRescheduleSchema,
} from "../schemas/appointments";

export {
  appointmentSchema,
  type Appointment,
  appointmentTypeSchema,
  type AppointmentType,
  bookingAvailabilityInputSchema,
  bookingAvailabilitySchema,
  type BookingAvailability,
  bookingSettingsSchema,
  type BookingSettings,
  bookingResultSchema,
  type BookingResult,
  createBookingSchema,
  type CreateBookingInput,
  saveAppointmentTypeSchema,
  type SaveAppointmentTypeInput,
  meetingTypeSchema,
  calendarBlockRecordSchema,
  calendarBlockSchema,
  type CalendarBlock,
  type CalendarBlockRecord,
  ownerCreateAppointmentSchema,
  type OwnerCreateAppointmentInput,
} from "../schemas/appointments";

const typeIdInput = z.object({ id: z.string().uuid() });
const appointmentIdInput = z.object({ id: z.string().uuid() });
const publicCalendarInput = z.object({
  calendarId: z.string().uuid(),
});
const rateLimited = {
  [SiteRateLimitedError.code]: SiteRateLimitedError,
};
const publicBookingErrors = {
  ...bookingErrors,
  [AppointmentNotFoundError.code]: AppointmentNotFoundError,
  [FeatureDisabledError.code]: FeatureDisabledError,
  ...rateLimited,
};

/** What a visitor may see of an appointment type: only the bookable shape. */
export const bookableTypeSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  durationMinutes: z.number().int(),
  meetingType: meetingTypeSchema,
  location: z.string().nullable(),
});
export type BookableType = z.infer<typeof bookableTypeSchema>;

export const appointmentTypeListSchema = z.object({
  types: z.array(appointmentTypeSchema),
});
export type AppointmentTypeList = z.infer<typeof appointmentTypeListSchema>;

export const bookableTypeListSchema = z.object({
  types: z.array(bookableTypeSchema),
});
export type BookableTypeList = z.infer<typeof bookableTypeListSchema>;

export const appointmentListSchema = z.object({
  appointments: z.array(ownerAppointmentSchema),
});
export type AppointmentList = z.infer<typeof appointmentListSchema>;

/**
 * The owner's cancel result. `remoteEventRemoved` says whether Google
 * confirmed the Calendar event is gone: `true` after a confirmed remote
 * delete or when the event was already absent, `false` when the
 * cancellation completed locally while the calendar was disconnected (the
 * event may remain on Google), `null` when the appointment was already
 * cancelled and nothing is known about its event.
 */
export const ownerCancelAppointmentResultSchema = z.object({
  appointment: ownerAppointmentSchema,
  remoteEventRemoved: z.boolean().nullable(),
});
export type OwnerCancelAppointmentResult = z.infer<
  typeof ownerCancelAppointmentResultSchema
>;

/**
 * Owner (dashboard) operations. Workspace identity comes from the
 * `ownerProcedure` context; never from these inputs. Implemented by the
 * owner handlers in `apps/web/lib/orpc/handlers/appointments.ts`.
 */
export const appointmentsContract = {
  listTypes: oc
    .errors(appointmentTypeErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments/types",
        summary:
          "List the workspace's appointment types, archived ones included",
        tags: ["Appointments"],
      }),
    )
    .output(appointmentTypeListSchema),
  createType: oc
    .errors(appointmentTypeErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/appointments/types",
        summary: "Create an appointment type",
        tags: ["Appointments"],
      }),
    )
    .input(saveAppointmentTypeSchema)
    .output(appointmentTypeSchema),
  createAppointment: oc
    .errors({ ...appointmentErrors, ...bookingErrors })
    .meta(
      openapi({
        method: "POST",
        path: "/appointments",
        summary: "Create an appointment as the owner",
        tags: ["Appointments"],
      }),
    )
    .input(ownerCreateAppointmentSchema)
    .output(bookingResultSchema),
  updateType: oc
    .errors(appointmentTypeErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/appointments/types/{id}",
        summary: "Edit an appointment type",
        description:
          "Existing appointments keep the title and duration they were booked with.",
        tags: ["Appointments"],
      }),
    )
    .input(typeIdInput.extend(saveAppointmentTypeSchema.shape))
    .output(appointmentTypeSchema),
  archiveType: oc
    .errors(appointmentTypeErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/appointments/types/{id}/archive",
        summary: "Archive an appointment type",
        description:
          "Archived types stop being bookable; existing appointments are untouched.",
        tags: ["Appointments"],
      }),
    )
    .input(typeIdInput)
    .output(appointmentTypeSchema),
  getSettings: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments/settings",
        summary: "Get the workspace's booking settings",
        tags: ["Appointments"],
      }),
    )
    .output(bookingSettingsSchema),
  updateSettings: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/appointments/settings",
        summary: "Replace the workspace's booking settings",
        description:
          "Takes the full settings snapshot, so the latest write always wins.",
        tags: ["Appointments"],
      }),
    )
    .input(bookingSettingsSchema)
    .output(bookingSettingsSchema),
  listAppointments: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments",
        summary: "List the workspace's appointments",
        description:
          "`upcoming` lists appointments from now on, earliest first; `past` lists finished ones, newest first.",
        tags: ["Appointments"],
      }),
    )
    .input(z.object({ range: z.enum(["upcoming", "past"]).optional() }))
    .output(appointmentListSchema),
  getAppointment: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments/{id}",
        summary: "Get one appointment",
        tags: ["Appointments"],
      }),
    )
    .input(appointmentIdInput)
    .output(ownerAppointmentSchema),
  cancelAppointment: oc
    .errors(ownerCancelAppointmentErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/appointments/{id}/cancel",
        summary: "Cancel an appointment as the owner",
        description:
          "Also completes a cancellation that stalled while Google Calendar was disconnected; `remoteEventRemoved` then reports the event may remain on Google.",
        tags: ["Appointments"],
      }),
    )
    .input(appointmentIdInput)
    .output(ownerCancelAppointmentResultSchema),
  getManageLink: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments/{id}/manage-link",
        summary: "Regenerate the visitor's self-service manage link",
        description:
          "Recreates the never-stored manage link from the appointment's stable ids and creation time. Returns a dead link for cancelled appointments.",
        tags: ["Appointments"],
      }),
    )
    .input(appointmentIdInput)
    .output(z.object({ url: z.string().url() })),
  listBlocks: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/appointments/blocks",
        summary: "List blocked-off calendar times",
        tags: ["Appointments"],
      }),
    )
    .input(z.object({}))
    .output(z.object({ blocks: z.array(calendarBlockRecordSchema) })),
  createBlock: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/appointments/blocks",
        summary: "Block off calendar time",
        tags: ["Appointments"],
      }),
    )
    .input(calendarBlockSchema)
    .output(calendarBlockRecordSchema),
  deleteBlock: oc
    .errors(appointmentErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/appointments/blocks/{id}",
        summary: "Delete blocked-off calendar time",
        tags: ["Appointments"],
      }),
    )
    .input(appointmentIdInput)
    .output(z.object({ success: z.boolean() })),
};

/**
 * Visitor (widget) operations. Workspace and visitor identity come from the
 * `visitorProcedure` context; self-service operations authorize with the
 * booking's token instead.
 *
 * Handoff: register `booking: bookingContract` in
 * `packages/shared/src/contract.ts` and its handlers in
 * `apps/web/lib/orpc/router.ts` once the handlers exist (Tasks 3 and 5).
 */
export const bookingContract = {
  listTypes: oc
    .errors(bookingVisitorErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/booking/types",
        summary: "List the appointment types the visitor can book",
        tags: ["Booking"],
      }),
    )
    .output(bookableTypeListSchema),
  getAvailability: oc
    .errors(bookingVisitorErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/booking/availability",
        summary: "Get bookable slot starts for an appointment type",
        description:
          "Slots follow the shared weekly schedule and respect the booking window and minimum notice.",
        tags: ["Booking"],
      }),
    )
    .input(bookingAvailabilityInputSchema)
    .output(bookingAvailabilitySchema),
  book: oc
    .errors(bookingErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/booking/appointments",
        summary: "Book an appointment",
        description:
          "Reserves the slot, creates the Calendar event, and returns the booking with its self-service token, shown once.",
        tags: ["Booking"],
      }),
    )
    .input(createBookingSchema)
    .output(bookingResultSchema),
  publicListTypes: oc
    .errors(publicBookingErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/public-booking/{calendarId}/types",
        summary: "List appointment types for a public calendar",
        tags: ["Booking"],
      }),
    )
    .input(publicCalendarInput)
    .output(bookableTypeListSchema),
  publicGetAvailability: oc
    .errors(publicBookingErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public-booking/{calendarId}/availability",
        summary: "Get availability for a public calendar",
        tags: ["Booking"],
      }),
    )
    .input(publicCalendarInput.extend(bookingAvailabilityInputSchema.shape))
    .output(bookingAvailabilitySchema),
  publicBook: oc
    .errors(publicBookingErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/public-booking/{calendarId}/appointments",
        summary: "Book through a public calendar",
        tags: ["Booking"],
      }),
    )
    .input(
      publicCalendarInput.extend({
        ...createBookingSchema.shape,
        bookingKey: z.uuidv4(),
      }),
    )
    .output(bookingResultSchema),
  lookup: oc
    .errors({ ...selfServiceErrors, ...rateLimited })
    .meta(
      openapi({
        method: "POST",
        path: "/booking/self-service/lookup",
        summary: "Read an appointment through its self-service token",
        tags: ["Booking"],
      }),
    )
    .input(selfServiceLookupSchema)
    .output(appointmentSchema),
  selfServiceAvailability: oc
    .errors({ ...selfServiceAvailabilityErrors, ...rateLimited })
    .meta(
      openapi({
        method: "POST",
        path: "/booking/self-service/availability",
        summary: "Get bookable slots for the appointment's type",
        description:
          "For the self-service reschedule picker: the /booking page has no visitor session, so it offers slots through the token alone. Fails when the booked type no longer exists.",
        tags: ["Booking"],
      }),
    )
    .input(selfServiceLookupSchema)
    .output(bookingAvailabilitySchema),
  reschedule: oc
    .errors({ ...selfServiceRescheduleErrors, ...rateLimited })
    .meta(
      openapi({
        method: "POST",
        path: "/booking/self-service/reschedule",
        summary: "Move an appointment to another slot",
        tags: ["Booking"],
      }),
    )
    .input(selfServiceRescheduleSchema)
    .output(appointmentSchema),
  cancel: oc
    .errors({ ...selfServiceErrors, ...rateLimited })
    .meta(
      openapi({
        method: "POST",
        path: "/booking/self-service/cancel",
        summary: "Cancel an appointment through its self-service token",
        tags: ["Booking"],
      }),
    )
    .input(selfServiceCancelSchema)
    .output(appointmentSchema),
};
