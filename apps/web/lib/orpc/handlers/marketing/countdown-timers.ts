import "server-only";
import {
  createCountdownTimer,
  deleteCountdownTimer,
  listCountdownTimers,
  updateCountdownTimer,
} from "@systemcraft/db";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { countdownSettingsProblem } from "@/lib/marketing/countdown/settings";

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
    const problem = countdownSettingsProblem(input.settings);
    if (problem) throw new Error(problem);
    return createCountdownTimer(context.workspaceId, input);
  },
);

export const update = ownerProcedure.marketing.countdownTimers.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    if (patch.settings !== undefined) {
      const problem = countdownSettingsProblem(patch.settings);
      if (problem) throw new Error(problem);
    }
    const updated = await updateCountdownTimer(context.workspaceId, id, patch);
    if (!updated) throw new Error("This countdown timer doesn't exist.");
    return updated;
  },
);

export const remove = ownerProcedure.marketing.countdownTimers.remove.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    if (!(await deleteCountdownTimer(context.workspaceId, input.id))) {
      throw new Error("This countdown timer doesn't exist.");
    }
    return { success: true };
  },
);
