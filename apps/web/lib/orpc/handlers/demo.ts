import "server-only";
import { createDemoEvent } from "@systemcraft/db";
import { ownerProcedure } from "../procedures";
import { demoEventsQuery, realtime } from "@/lib/realtime/live-queries";

export const create = ownerProcedure.demo.create.handler(
  async ({ context, input }) => {
    const record = await createDemoEvent({
      workspaceId: context.workspaceId,
      label: input.label,
    });
    return {
      id: record.id,
      label: record.label,
      createdAt: record.createdAt,
    };
  },
);

export const sealEvents = ownerProcedure.demo.sealEvents.handler(
  async ({ context }) => {
    const sealed = await realtime.seal({
      query: demoEventsQuery(context.workspaceId),
    });
    return {
      capability: sealed.capability,
      queryFingerprint: sealed.queryFingerprint,
      expiresAt: sealed.expiresAt,
    };
  },
);
