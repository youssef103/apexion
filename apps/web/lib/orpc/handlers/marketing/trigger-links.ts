import "server-only";
import {
  createTriggerLink,
  deleteTriggerLink,
  getTriggerLinkAnalytics,
  incrementTriggerLinkClicks,
  listTriggerLinks,
  updateTriggerLink,
} from "@systemcraft/db";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "triggerLinks";

export const list = ownerProcedure.marketing.triggerLinks.list.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listTriggerLinks(context.workspaceId, input);
  },
);

export const create = ownerProcedure.marketing.triggerLinks.create.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return createTriggerLink(context.workspaceId, input);
  },
);

export const update = ownerProcedure.marketing.triggerLinks.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    const updated = await updateTriggerLink(context.workspaceId, id, patch);
    if (!updated) throw new Error("This trigger link doesn't exist.");
    return updated;
  },
);

export const remove = ownerProcedure.marketing.triggerLinks.remove.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    if (!(await deleteTriggerLink(context.workspaceId, input.id))) {
      throw new Error("This trigger link doesn't exist.");
    }
    return { success: true };
  },
);

export const track = ownerProcedure.marketing.triggerLinks.track.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const link = await incrementTriggerLinkClicks(
      context.workspaceId,
      input.id,
    );
    if (!link) throw new Error("This trigger link doesn't exist.");
    await dispatchWorkflowTriggers({
      workspaceId: context.workspaceId,
      triggerKind: "triggerLinkClicked",
      // Each recorded click is a distinct event; the random key keeps two
      // clicks on the same link from being deduplicated as one enrollment.
      contactKey: `${link.id}:${crypto.randomUUID()}`,
      data: { linkId: link.id, name: link.name, url: link.url },
    });
    return link;
  },
);

export const analytics = ownerProcedure.marketing.triggerLinks.analytics.handler(
  ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return getTriggerLinkAnalytics(context.workspaceId);
  },
);
