import "server-only";
import {
  createCountdownTimer,
  deleteCountdownTimer,
  listCountdownTimers,
  updateCountdownTimer,
} from "@systemcraft/db";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "countdownTimers";

export const list = ownerProcedure.marketing.countdownTimers.list.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listCountdownTimers(context.workspaceId, input);
  },
);

export const create = ownerProcedure.marketing.countdownTimers.create.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return createCountdownTimer(context.workspaceId, input);
  },
);

export const update = ownerProcedure.marketing.countdownTimers.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    const updated = await updateCountdownTimer(context.workspaceId, id, patch);
    if (!updated) throw new Error("This countdown timer doesn't exist.");
    return updated;
  },
);

export const remove = ownerProcedure.marketing.countdownTimers.remove.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    if (!deleteCountdownTimer(context.workspaceId, input.id)) {
      throw new Error("This countdown timer doesn't exist.");
    }
    return { success: true };
  },
);
