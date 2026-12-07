import "server-only";
import * as crmDb from "@systemcraft/db";
import {
  CrmContactNotFoundError,
  CrmCustomFieldNotFoundError,
  type CrmCustomField,
} from "@systemcraft/shared";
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
  if (error instanceof crmDb.CustomFieldNotFoundError) {
    return new CrmCustomFieldNotFoundError();
  }
  return error;
}

/** The list record carries a values count the shared schema doesn't declare. */
function toCrmCustomField(
  field: crmDb.CrmCustomFieldRecord & { valuesCount: number },
): CrmCustomField {
  return {
    id: field.id,
    name: field.name,
    slug: field.slug,
    type: field.type,
    options: field.options,
    archivedAt: field.archivedAt,
    createdAt: field.createdAt,
    updatedAt: field.updatedAt,
  };
}

export const listCustomFields = ownerProcedure.crm.listCustomFields.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return {
      customFields: (await crmDb.listCustomFields(context.workspaceId)).map(
        toCrmCustomField,
      ),
    };
  },
);

export const createCustomField = ownerProcedure.crm.createCustomField.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return crmDb.createCustomField(context.workspaceId, input);
  },
);

export const updateCustomField = ownerProcedure.crm.updateCustomField.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...update } = input;
    const field = await crmDb.updateCustomField(
      context.workspaceId,
      id,
      update,
    );
    if (!field) throw new CrmCustomFieldNotFoundError();
    return field;
  },
);

export const archiveCustomField = ownerProcedure.crm.archiveCustomField.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const field = await crmDb.archiveCustomField(
      context.workspaceId,
      input.id,
      true,
    );
    if (!field) throw new CrmCustomFieldNotFoundError();
    return field;
  },
);

export const deleteCustomField = ownerProcedure.crm.deleteCustomField.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted field still succeeds.
    await crmDb.deleteCustomField(context.workspaceId, input.id);
    return { success: true as const };
  },
);

export const setContactCustomValues =
  ownerProcedure.crm.setContactCustomValues.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "contacts");
      try {
        await crmDb.setContactCustomValues(
          context.workspaceId,
          input.id,
          input.values,
        );
      } catch (error) {
        throw translateRelated(error);
      }
      const contact = await crmDb.readContactFull(
        context.workspaceId,
        input.id,
      );
      if (!contact) throw new CrmContactNotFoundError();
      return contact;
    },
  );
