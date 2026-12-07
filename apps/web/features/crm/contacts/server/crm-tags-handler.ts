import "server-only";
import * as crmDb from "@systemcraft/db";
import {
  CrmContactNotFoundError,
  CrmTagExistsError,
  CrmTagNotFoundError,
} from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

/**
 * The db layer validates related ids inside the write's own transaction and
 * throws its own not-found errors; this translation maps them onto the
 * shared oRPC errors.
 */
function translateRelated(error: unknown): unknown {
  if (error instanceof crmDb.ContactNotFoundError) {
    return new CrmContactNotFoundError();
  }
  return error;
}

export const listTags = ownerProcedure.crm.listTags.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return { tags: await crmDb.listTags(context.workspaceId) };
  },
);

export const createTag = ownerProcedure.crm.createTag.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    try {
      return await crmDb.createTag(context.workspaceId, input);
    } catch (error) {
      if (error instanceof crmDb.TagExistsError) {
        throw new CrmTagExistsError();
      }
      throw error;
    }
  },
);

export const updateTag = ownerProcedure.crm.updateTag.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...update } = input;
    try {
      const tag = await crmDb.renameTag(
        context.workspaceId,
        id,
        update.name,
        update.color,
      );
      if (!tag) throw new CrmTagNotFoundError();
      return tag;
    } catch (error) {
      if (error instanceof crmDb.TagExistsError) {
        throw new CrmTagExistsError();
      }
      throw error;
    }
  },
);

export const deleteTag = ownerProcedure.crm.deleteTag.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted tag still succeeds.
    await crmDb.deleteTag(context.workspaceId, input.id);
    return { success: true as const };
  },
);

export const setContactTags = ownerProcedure.crm.setContactTags.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Unknown tag ids are dropped, not errors: stale dashboards stay safe.
    const knownIds = new Set(
      (await crmDb.listTags(context.workspaceId)).map((tag) => tag.id),
    );
    const tagIds = input.tagIds.filter((tagId) => knownIds.has(tagId));
    try {
      await crmDb.setContactTags(context.workspaceId, input.id, tagIds);
    } catch (error) {
      throw translateRelated(error);
    }
    const contact = await crmDb.readContactFull(context.workspaceId, input.id);
    if (!contact) throw new CrmContactNotFoundError();
    const tags = await crmDb.listTags(context.workspaceId);
    const added = tagIds
      .map((id) => tags.find((tag) => tag.id === id)?.name)
      .filter((name): name is string => Boolean(name));
    await dispatchWorkflowTriggers({
      workspaceId: context.workspaceId,
      triggerKind: "contactTag",
      contactKey: `${input.id}:${added.join(",")}`,
      contact: { name: contact.name, tags: added },
      data: { tags: added },
    });
    return contact;
  },
);
