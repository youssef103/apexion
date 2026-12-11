import "server-only";
import { Temporal } from "temporal-polyfill";
import * as crmDb from "@systemcraft/db";
import {
  ConversationNotFoundError,
  CrmCompanyInUseError,
  CrmCompanyNotFoundError,
  CrmContactNotFoundError,
  CrmCustomFieldNotFoundError,
  CrmMergeInvalidError,
  CrmOpportunityNotFoundError,
  CrmStageInUseError,
  CrmStageNotFoundError,
  CrmTagNotFoundError,
  crmOpportunityQuerySchema,
  type CrmCustomField,
} from "@systemcraft/shared";
import type {
  CrmOpportunityRecord,
  CrmStageInput,
  CrmTagRecord,
} from "@systemcraft/db";
import {
  AGENT_AVATAR_MAX_BYTES,
  AvatarRejectedError,
} from "@systemcraft/shared";
import {
  crmFilter,
  crmSearch,
  crmSort,
  filterCompanies,
  filterContacts,
  paginate,
  sortCompanies,
  sortContacts,
  type CrmFieldKind,
  type CrmFieldResolver,
} from "@/features/crm/shared/lib/contact-filter";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import {
  deleteProfileImage,
  headProfileImage,
  isContactImageKey,
  isContactImageMimeType,
  presignContactImageUpload,
  profileImageUrl,
} from "@/platform/storage/contact-image";
import { assertAnyFeature, assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const IMAGE_TOO_LARGE_MESSAGE = `Use an image under ${AGENT_AVATAR_MAX_BYTES / (1024 * 1024)} MB.`;
const IMAGE_WRONG_TYPE_MESSAGE = "Use a PNG, JPEG, WebP or GIF image.";
const IMAGE_MISSING_MESSAGE = "The upload didn't finish. Try again.";

/**
 * The db layer validates every related id against the caller's workspace
 * inside the write's own transaction and throws its own not-found errors;
 * this translation maps them onto the shared oRPC errors.
 */
export function translateRelated(error: unknown): unknown {
  if (error instanceof crmDb.CompanyNotFoundError) {
    return new CrmCompanyNotFoundError();
  }
  if (error instanceof crmDb.ContactNotFoundError) {
    return new CrmContactNotFoundError();
  }
  if (error instanceof crmDb.StageNotFoundError) {
    return new CrmStageNotFoundError();
  }
  if (error instanceof crmDb.ConversationNotFoundError) {
    return new ConversationNotFoundError();
  }
  if (error instanceof crmDb.TagNotFoundError) {
    return new CrmTagNotFoundError();
  }
  if (error instanceof crmDb.CustomFieldNotFoundError) {
    return new CrmCustomFieldNotFoundError();
  }
  return error;
}

/**
 * The shared save's calendar day (`YYYY-MM-DD`) as the db layer's instant,
 * anchored at midnight UTC so the stored value stays a real day.
 */
function asInstant(date: string | null): Temporal.Instant | null {
  return date === null ? null : Temporal.Instant.from(`${date}T00:00:00Z`);
}

/** Opportunities sitting in the stages the incoming list removes. */
async function countRemovedStageOpportunities(
  workspaceId: string,
  stages: readonly CrmStageInput[],
): Promise<number> {
  const settings = await crmDb.getCrmSettings(workspaceId);
  const incomingIds = new Set(
    stages.flatMap((stage) => (stage.id === undefined ? [] : [stage.id])),
  );
  const removedIds = settings.stages
    .map((stage) => stage.id)
    .filter((id) => !incomingIds.has(id));
  const opportunities = await crmDb.listOpportunities(workspaceId);
  return opportunities.filter((opportunity) =>
    removedIds.includes(opportunity.stageId),
  ).length;
}

function countCompanyUse(
  companyId: string,
  contacts: readonly { companyId: string | null }[],
  opportunities: readonly { companyId: string | null }[],
): { contactCount: number; opportunityCount: number } {
  return {
    contactCount: contacts.filter(
      (contact) =>
        contact.companyId !== null && contact.companyId === companyId,
    ).length,
    opportunityCount: opportunities.filter(
      (opportunity) => opportunity.companyId === companyId,
    ).length,
  };
}

export const getSettings = ownerProcedure.crm.getSettings.handler(
  async ({ context }) => {
    // Settings serve every CRM area; any one of them keeps the gear usable.
    assertAnyFeature(context.workspaceFeatures, [
      "pipeline",
      "contacts",
      "companies",
    ]);
    return crmDb.getCrmSettings(context.workspaceId);
  },
);

export const updateSettings = ownerProcedure.crm.updateSettings.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, [
      "pipeline",
      "contacts",
      "companies",
    ]);
    try {
      return await crmDb.updateCrmSettings(context.workspaceId, input);
    } catch (error) {
      if (
        error instanceof crmDb.StageInUseError &&
        input.stages !== undefined
      ) {
        // The write rolled back, so the counts below are of the pre-save rows.
        throw new CrmStageInUseError({
          data: {
            opportunityCount: await countRemovedStageOpportunities(
              context.workspaceId,
              input.stages,
            ),
          },
        });
      }
      throw translateRelated(error);
    }
  },
);

export const listCompanies = ownerProcedure.crm.listCompanies.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "companies");
    const companies = await crmDb.listCompanies(context.workspaceId);
    const { rows, total, pageCount } = paginate(
      sortCompanies(filterCompanies(companies, input), input.sort),
      input.page,
      input.pageSize,
    );
    return {
      companies: rows,
      total,
      pageCount: Math.max(1, pageCount),
    };
  },
);

export const createCompany = ownerProcedure.crm.createCompany.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "companies");
    return crmDb.createCompany(context.workspaceId, input, {
      actorId: context.membershipId,
      actorName: context.member.name,
    });
  },
);

export const updateCompany = ownerProcedure.crm.updateCompany.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "companies");
    const { id, ...update } = input;
    const company = await crmDb.updateCompany(context.workspaceId, id, update, {
      actorId: context.membershipId,
      actorName: context.member.name,
    });
    if (!company) throw new CrmCompanyNotFoundError();
    return company;
  },
);

export const deleteCompany = ownerProcedure.crm.deleteCompany.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "companies");
    try {
      const deleted = await crmDb.deleteCompany(context.workspaceId, input.id, {
        actorId: context.membershipId,
        actorName: context.member.name,
      });
      if (!deleted) throw new CrmCompanyNotFoundError();
    } catch (error) {
      if (error instanceof crmDb.CompanyInUseError) {
        const [contacts, opportunities] = await Promise.all([
          crmDb.listContacts(context.workspaceId),
          crmDb.listOpportunities(context.workspaceId),
        ]);
        throw new CrmCompanyInUseError({
          data: countCompanyUse(input.id, contacts, opportunities),
        });
      }
      throw error;
    }
    return { success: true as const };
  },
);

export const listContacts = ownerProcedure.crm.listContacts.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const [contacts, customFields] = await Promise.all([
      crmDb.listContacts(context.workspaceId),
      crmDb.listCustomFields(context.workspaceId),
    ]);
    const filtered = filterContacts(contacts, input, customFields);
    const sorted = sortContacts(filtered, input.sort, customFields);
    const { rows, total, pageCount } = paginate(
      sorted,
      input.page,
      input.pageSize,
    );
    return {
      contacts: rows,
      total,
      pageCount: Math.max(1, pageCount),
    };
  },
);

/** A saved contact image key must be one this upload flow created for the workspace. */
function assertContactImageKey(
  workspaceId: string,
  key: string | null | undefined,
): void {
  if (
    key !== null &&
    key !== undefined &&
    !isContactImageKey(workspaceId, key)
  ) {
    throw new AvatarRejectedError();
  }
}

export const createContact = ownerProcedure.crm.createContact.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    assertContactImageKey(context.workspaceId, input.avatarKey);
    try {
      const created = await crmDb.createContact(
        context.workspaceId,
        {
          ...input,
          companyId: input.companyId ?? null,
          dateOfBirth:
            input.dateOfBirth === undefined
              ? undefined
              : asInstant(input.dateOfBirth),
          ownerId: context.membershipId,
        },
        {
          actorId: context.membershipId,
          actorName: context.member.name,
        },
      );
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "contactCreated",
        contactKey: created.id,
        contact: { name: created.name },
      });
      return created;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const updateContact = ownerProcedure.crm.updateContact.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    assertContactImageKey(context.workspaceId, input.avatarKey);
    const { id, ...update } = input;
    try {
      const contact = await crmDb.updateContact(
        context.workspaceId,
        id,
        {
          ...update,
          dateOfBirth:
            update.dateOfBirth === undefined
              ? undefined
              : asInstant(update.dateOfBirth),
        },
        {
          actorId: context.membershipId,
          actorName: context.member.name,
        },
      );
      if (!contact) throw new CrmContactNotFoundError();
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "contactChanged",
        contactKey: contact.id,
        contact: { name: contact.name },
      });
      return contact;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

/** Flips DND switches only, so a reply box can lift DND without a full contact save. */
export const setContactDnd = ownerProcedure.crm.setContactDnd.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...switches } = input;
    const contact = await crmDb.updateContact(
      context.workspaceId,
      id,
      switches,
      {
        actorId: context.membershipId,
        actorName: context.member.name,
      },
    );
    if (!contact) throw new CrmContactNotFoundError();
    await dispatchWorkflowTriggers({
      workspaceId: context.workspaceId,
      triggerKind: "contactChanged",
      contactKey: contact.id,
      contact: { name: contact.name },
    });
    return contact;
  },
);

export const deleteContact = ownerProcedure.crm.deleteContact.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const deleted = await crmDb.deleteContact(context.workspaceId, input.id, {
      actorId: context.membershipId,
      actorName: context.member.name,
    });
    if (!deleted) throw new CrmContactNotFoundError();
    return { success: true as const };
  },
);

export const restoreContact = ownerProcedure.crm.restoreContact.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const restored = await crmDb.restoreContact(context.workspaceId, input.id, {
      actorId: context.membershipId,
      actorName: context.member.name,
    });
    if (!restored) throw new CrmContactNotFoundError();
    return restored;
  },
);

export const mergeContacts = ownerProcedure.crm.mergeContacts.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, [
      "pipeline",
      "contacts",
      "companies",
    ]);
    try {
      return await crmDb.mergeContacts(
        context.workspaceId,
        input.survivorId,
        input.loserId,
        input.picks,
        context.membershipId,
        context.member.name,
      );
    } catch (error) {
      if (error instanceof crmDb.MergeContactsError) {
        throw new CrmMergeInvalidError();
      }
      throw translateRelated(error);
    }
  },
);

export const createContactImageUpload =
  ownerProcedure.crm.createContactImageUpload.handler(({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    if (!isContactImageMimeType(input.contentType)) {
      throw new AvatarRejectedError({ message: IMAGE_WRONG_TYPE_MESSAGE });
    }
    if (input.size > AGENT_AVATAR_MAX_BYTES) {
      throw new AvatarRejectedError({ message: IMAGE_TOO_LARGE_MESSAGE });
    }
    return presignContactImageUpload(
      context.workspaceId,
      input.contentType,
      input.size,
    );
  });

export const confirmContactImageUpload =
  ownerProcedure.crm.confirmContactImageUpload.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "contacts");
      const { key } = input;
      if (!isContactImageKey(context.workspaceId, key)) {
        throw new AvatarRejectedError();
      }

      const object = await headProfileImage(key);
      if (!object) {
        throw new AvatarRejectedError({ message: IMAGE_MISSING_MESSAGE });
      }
      if (object.size > AGENT_AVATAR_MAX_BYTES) {
        await deleteProfileImage(key);
        throw new AvatarRejectedError({ message: IMAGE_TOO_LARGE_MESSAGE });
      }
      if (!isContactImageMimeType(object.contentType)) {
        await deleteProfileImage(key);
        throw new AvatarRejectedError({ message: IMAGE_WRONG_TYPE_MESSAGE });
      }

      return { key, url: profileImageUrl(key) };
    },
  );

const OPPORTUNITY_FIELD_KINDS = new Map<string, CrmFieldKind>([
  ["title", "text"],
  ["companyName", "text"],
  ["primaryContactName", "text"],
  ["primaryEmail", "text"],
  ["primaryPhone", "text"],
  ["businessName", "text"],
  ["stageName", "select"],
  ["stagePosition", "number"],
  ["status", "select"],
  ["source", "text"],
  ["lostReason", "text"],
  ["probability", "number"],
  ["amount", "number"],
  ["expectedCloseDate", "date"],
  ["tags", "tag"],
  ["createdAt", "date"],
]);

const CUSTOM_FIELD_PREFIX = "custom:";

function opportunityResolver(
  customFields: readonly CrmCustomField[],
  tags: readonly CrmTagRecord[],
): CrmFieldResolver<CrmOpportunityRecord> {
  const customKinds = new Map(
    customFields.map((field) => [
      `${CUSTOM_FIELD_PREFIX}${field.id}`,
      field.type,
    ]),
  );
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));
  return {
    kind(fieldId) {
      if (fieldId.startsWith(CUSTOM_FIELD_PREFIX)) {
        return customKinds.get(fieldId);
      }
      return OPPORTUNITY_FIELD_KINDS.get(fieldId);
    },
    values(record, fieldId) {
      switch (fieldId) {
        case "title":
          return [record.title];
        case "companyName":
          return record.companyName ? [record.companyName] : [];
        case "primaryContactName":
          return record.primaryContactName ? [record.primaryContactName] : [];
        case "primaryEmail":
          return record.primaryEmail ? [record.primaryEmail] : [];
        case "primaryPhone":
          return record.primaryPhone ? [record.primaryPhone] : [];
        case "businessName":
          return record.businessName ? [record.businessName] : [];
        case "stageName":
          return [record.stageName];
        case "stagePosition":
          return [String(record.stagePosition)];
        case "status":
          return [record.status];
        case "source":
          return record.source ? [record.source] : [];
        case "lostReason":
          return record.lostReason ? [record.lostReason] : [];
        case "probability":
          return record.probability === null
            ? []
            : [String(record.probability)];
        case "amount":
          return record.amount === null ? [] : [String(record.amount)];
        case "expectedCloseDate":
          return record.expectedCloseDate ? [record.expectedCloseDate] : [];
        case "createdAt":
          return [record.createdAt];
        case "tags":
          return record.tagIds.flatMap((tagId) => {
            const name = tagNames.get(tagId);
            return name === undefined ? [tagId] : [name, tagId];
          });
        default:
          if (fieldId.startsWith(CUSTOM_FIELD_PREFIX)) {
            const customFieldId = fieldId.slice(CUSTOM_FIELD_PREFIX.length);
            return record.customValues.flatMap((entry) =>
              entry.fieldId === customFieldId && entry.value !== null
                ? [entry.value]
                : [],
            );
          }
          return [];
      }
    },
  };
}

const opportunitySearchHaystack = (
  record: CrmOpportunityRecord,
): readonly string[] => [
  record.title,
  record.companyName ?? "",
  record.businessName ?? "",
  record.primaryEmail ?? "",
  record.primaryPhone ?? "",
  record.primaryContactName ?? "",
];

export const listOpportunities = ownerProcedure.crm.listOpportunities.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    const query =
      input ?? crmOpportunityQuerySchema.parse({ filters: { groups: [] } });
    const [all, customFields, tags] = await Promise.all([
      crmDb.listOpportunities(context.workspaceId),
      crmDb.listCustomFields(context.workspaceId),
      crmDb.listTags(context.workspaceId),
    ]);
    const scoped = query.pipelineId
      ? all.filter((opportunity) => opportunity.pipelineId === query.pipelineId)
      : all;
    const createdSince = query.createdSince && Date.parse(query.createdSince);
    const recent =
      typeof createdSince === "number"
        ? scoped.filter(
            (opportunity) => Date.parse(opportunity.createdAt) >= createdSince,
          )
        : scoped;
    const resolver = opportunityResolver(customFields, tags);
    const filtered = crmFilter(
      crmSearch(recent, query.search, opportunitySearchHaystack),
      query.filters,
      resolver,
    );
    const sorted = crmSort(filtered, query.sort, resolver);
    const { rows, total, pageCount } = paginate(
      sorted,
      query.page,
      query.pageSize,
    );
    return { opportunities: rows, total, pageCount: Math.max(1, pageCount) };
  },
);

export const listDashboardOpportunities =
  ownerProcedure.crm.listDashboardOpportunities.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "pipeline");
      return crmDb.listDashboardOpportunities(
        context.workspaceId,
        Temporal.Instant.fromEpochMilliseconds(Date.parse(input.createdSince)),
        Temporal.Instant.fromEpochMilliseconds(Date.parse(input.createdBefore)),
      );
    },
  );

export const createOpportunity = ownerProcedure.crm.createOpportunity.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    try {
      const created = await crmDb.createOpportunity(
        context.workspaceId,
        {
          ...input,
          ownerId: context.membershipId,
        },
        {
          actorId: context.membershipId,
          actorName: context.member.name,
        },
      );
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "opportunityCreated",
        contactKey: created.id,
        data: { status: created.status },
      });
      return created;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const updateOpportunity = ownerProcedure.crm.updateOpportunity.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    const { id, ...update } = input;
    try {
      const opportunity = await crmDb.updateOpportunity(
        context.workspaceId,
        id,
        update,
        {
          actorId: context.membershipId,
          actorName: context.member.name,
        },
      );
      if (!opportunity) throw new CrmOpportunityNotFoundError();
      // A status change is also a change: a workflow on "opportunity changed"
      // must still run when the same edit touched other fields.
      const otherFieldsChanged = Object.entries(update).some(
        ([key, value]) => key !== "status" && value !== undefined,
      );
      const triggerKinds = [
        ...(update.status !== undefined
          ? (["opportunityStatus"] as const)
          : []),
        ...(update.status === undefined || otherFieldsChanged
          ? (["opportunityChanged"] as const)
          : []),
      ];
      for (const triggerKind of triggerKinds) {
        await dispatchWorkflowTriggers({
          workspaceId: context.workspaceId,
          triggerKind,
          contactKey: opportunity.id,
          data: { status: opportunity.status },
        });
      }
      return opportunity;
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const deleteOpportunity = ownerProcedure.crm.deleteOpportunity.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "pipeline");
    const deleted = await crmDb.deleteOpportunity(
      context.workspaceId,
      input.id,
      {
        actorId: context.membershipId,
        actorName: context.member.name,
      },
    );
    if (!deleted) throw new CrmOpportunityNotFoundError();
    return { success: true as const };
  },
);
