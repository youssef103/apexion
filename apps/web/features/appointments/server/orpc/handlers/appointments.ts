import "server-only";
import { queueBookingEmail } from "../../booking/booking-emails";
import { Temporal } from "temporal-polyfill";
import {
  listCalendarBlocks,
  createCalendarBlock,
  deleteCalendarBlock,
} from "@systemcraft/db";
import { notificationKeys } from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import {
  archiveOwnerAppointmentType,
  cancelOwnerAppointment,
  createOwnerAppointmentType,
  createOwnerAppointment,
  getOwnerAppointment,
  getOwnerBookingSettings,
  getOwnerManageLink,
  listOwnerAppointmentTypes,
  listOwnerAppointments,
  updateOwnerAppointmentType,
  updateOwnerBookingSettings,
} from "../../booking/service";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { notifyWorkspaceOnce } from "@/lib/orpc/handlers/notifications";
import { ownerProcedure } from "@/lib/orpc/procedures";

function blockOutput(
  block: Awaited<ReturnType<typeof listCalendarBlocks>>[number],
) {
  return {
    id: block.id,
    title: block.title,
    start: block.startAt,
    end: block.endAt,
    createdAt: block.createdAt,
  };
}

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

export const createAppointment =
  ownerProcedure.appointments.createAppointment.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "appointments");
      return createOwnerAppointment(context.workspaceId, input);
    },
  );

export const updateType = ownerProcedure.appointments.updateType.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const { id, ...appointmentType } = input;
    return updateOwnerAppointmentType(context.workspaceId, id, appointmentType);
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

export const listBlocks = ownerProcedure.appointments.listBlocks.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const now = Temporal.Now.instant();
    const blocks = await listCalendarBlocks(
      context.workspaceId,
      now,
      now.add({ seconds: 90 * 24 * 60 * 60 }),
    );
    return { blocks: blocks.map(blockOutput) };
  },
);

export const createBlock = ownerProcedure.appointments.createBlock.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    const block = await createCalendarBlock(context.workspaceId, {
      title: input.title,
      start: Temporal.Instant.from(input.start),
      end: Temporal.Instant.from(input.end),
    });
    return blockOutput(block);
  },
);

export const deleteBlock = ownerProcedure.appointments.deleteBlock.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "appointments");
    return {
      success: await deleteCalendarBlock(context.workspaceId, input.id),
    };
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
      if (result.appointment.status === "cancelled") {
        queueBookingEmail(context.workspaceId, input.id, "cancellation");
      }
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
