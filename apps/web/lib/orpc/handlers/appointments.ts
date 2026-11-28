import "server-only";
import { notificationKeys } from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/lib/workflows/dispatch";
import {
  archiveOwnerAppointmentType,
  cancelOwnerAppointment,
  createOwnerAppointmentType,
  getOwnerAppointment,
  getOwnerBookingSettings,
  getOwnerManageLink,
  listOwnerAppointmentTypes,
  listOwnerAppointments,
  updateOwnerAppointmentType,
  updateOwnerBookingSettings,
} from "@/lib/booking/service";
import { assertFeature } from "../feature-guard";
import { notifyWorkspaceOnce } from "./notifications";
import { ownerProcedure } from "../procedures";

export const listTypes = ownerProcedure.appointments.listTypes.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return listOwnerAppointmentTypes(context.workspaceId);
  },
);

export const createType = ownerProcedure.appointments.createType.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return createOwnerAppointmentType(context.workspaceId, input);
  },
);

export const updateType = ownerProcedure.appointments.updateType.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return updateOwnerAppointmentType(context.workspaceId, input.id, {
      title: input.title,
      durationMinutes: input.durationMinutes,
      meetingType: input.meetingType,
      location: input.location,
    });
  },
);

export const archiveType = ownerProcedure.appointments.archiveType.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return archiveOwnerAppointmentType(context.workspaceId, input.id);
  },
);

export const getSettings = ownerProcedure.appointments.getSettings.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return getOwnerBookingSettings(context.workspaceId);
  },
);

export const updateSettings =
  ownerProcedure.appointments.updateSettings.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      return updateOwnerBookingSettings(context.workspaceId, input);
    },
  );

export const listAppointments =
  ownerProcedure.appointments.listAppointments.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      return listOwnerAppointments(
        context.workspaceId,
        input.range ?? "upcoming",
      );
    },
  );

export const getAppointment =
  ownerProcedure.appointments.getAppointment.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      return getOwnerAppointment(context.workspaceId, input.id);
    },
  );

export const getManageLink = ownerProcedure.appointments.getManageLink.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return getOwnerManageLink(context.workspaceId, input.id);
  },
);

export const cancelAppointment =
  ownerProcedure.appointments.cancelAppointment.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      const result = await cancelOwnerAppointment(
        context.workspaceId,
        input.id,
      );
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "appointmentStatus",
        contactKey: result.appointment.id,
        data: { appointmentId: result.appointment.id, status: "cancelled" },
      });
      await notifyWorkspaceOnce(context.workspaceId, {
        type: "appointment_cancelled",
        ...notificationKeys("appointment_cancelled"),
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
