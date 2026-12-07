import "server-only";
import {
  createContact,
  getConversationSummary,
  linkVisitorConversationsToContact,
  listContactConversations as listLinkedConversations,
  listContacts,
  readContactFull,
  setConversationCrmContact,
} from "@systemcraft/db";
import {
  ConversationConflictError,
  ConversationContactMissingError,
  ConversationNotFoundError,
  CrmContactNotFoundError,
} from "@systemcraft/shared";
import { findContactMatches } from "@/features/crm/contacts/lib/contact-match";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { assertAnyFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { toConversationSummary } from "@/features/inbox/server";
import { loadConversationDetail } from "@/features/inbox/server";
import { publishSavedChange } from "@/features/inbox/server";

const CONTACT_FEATURES = ["contacts", "inbox"] as const;
const CONTACT_SOURCE = "Chat widget";

async function requireContact(workspaceId: string, contactId: string) {
  const contact = await readContactFull(workspaceId, contactId);
  if (!contact) throw new CrmContactNotFoundError();
  return contact;
}

async function requireConversation(
  workspaceId: string,
  conversationId: string,
) {
  const record = await getConversationSummary(workspaceId, conversationId);
  if (!record) throw new ConversationNotFoundError();
  return record;
}

export const getContact = ownerProcedure.crm.getContact.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
    return requireContact(context.workspaceId, input.id);
  },
);

export const listContactConversations =
  ownerProcedure.crm.listContactConversations.handler(
    async ({ context, input }) => {
      assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
      await requireContact(context.workspaceId, input.contactId);
      const records = await listLinkedConversations(
        context.workspaceId,
        input.contactId,
      );
      return { conversations: records.map(toConversationSummary) };
    },
  );

export const getLinkedConversation =
  ownerProcedure.crm.getLinkedConversation.handler(
    async ({ context, input }) => {
      assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
      await requireContact(context.workspaceId, input.contactId);
      const record = await getConversationSummary(
        context.workspaceId,
        input.conversationId,
      );
      if (!record || record.crmContactId !== input.contactId) {
        throw new ConversationNotFoundError();
      }
      return loadConversationDetail(context.workspaceId, input.conversationId);
    },
  );

export const linkConversation = ownerProcedure.crm.linkConversation.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
    await requireContact(context.workspaceId, input.contactId);
    await requireConversation(context.workspaceId, input.conversationId);
    const changed = await setConversationCrmContact(
      context.workspaceId,
      input.conversationId,
      input.contactId,
    );
    if (!changed) throw new ConversationNotFoundError();
    await publishSavedChange({
      workspaceId: context.workspaceId,
      conversationId: input.conversationId,
      messageIds: [],
      stateChanged: false,
    });
    return loadConversationDetail(context.workspaceId, input.conversationId);
  },
);

export const unlinkConversation = ownerProcedure.crm.unlinkConversation.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
    await requireContact(context.workspaceId, input.contactId);
    const record = await getConversationSummary(
      context.workspaceId,
      input.conversationId,
    );
    if (!record || record.crmContactId !== input.contactId) {
      throw new ConversationNotFoundError();
    }
    const changed = await setConversationCrmContact(
      context.workspaceId,
      input.conversationId,
      null,
    );
    if (!changed) throw new ConversationNotFoundError();
    await publishSavedChange({
      workspaceId: context.workspaceId,
      conversationId: input.conversationId,
      messageIds: [],
      stateChanged: false,
    });
    return { success: true as const };
  },
);

export const createContactFromConversation =
  ownerProcedure.crm.createContactFromConversation.handler(
    async ({ context, input }) => {
      assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
      const conversation = await requireConversation(
        context.workspaceId,
        input.conversationId,
      );
      if (conversation.crmContactId) {
        throw new ConversationConflictError({
          data: { state: conversation.state },
        });
      }
      const details = {
        name: conversation.contactName,
        email: conversation.contactEmail,
        phone: conversation.contactPhone,
      };
      if (!details.name) throw new ConversationContactMissingError();

      if (!input.force) {
        const matches = findContactMatches(
          await listContacts(context.workspaceId),
          details,
        );
        if (matches.length > 0) return { created: null, matches };
      }

      const created = await createContact(
        context.workspaceId,
        {
          companyId: null,
          name: details.name,
          emails: details.email ? [{ value: details.email }] : [],
          phones: details.phone ? [{ value: details.phone }] : [],
          source: CONTACT_SOURCE,
        },
        { actorId: context.membershipId, actorName: context.member.name },
      );
      const linkedIds = await linkVisitorConversationsToContact(
        context.workspaceId,
        conversation.visitor.id,
        created.id,
      );
      for (const linkedId of linkedIds) {
        await publishSavedChange({
          workspaceId: context.workspaceId,
          conversationId: linkedId,
          messageIds: [],
          stateChanged: false,
        });
      }
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "contactCreated",
        contactKey: created.id,
        contact: { name: created.name },
      });
      return { created, matches: [] };
    },
  );
