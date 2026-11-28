import "server-only";
import {
  getConversationSummary,
  listContactConversations as listLinkedConversations,
  readContactFull,
  setConversationCrmContact,
} from "@systemcraft/db";
import {
  ConversationNotFoundError,
  CrmContactNotFoundError,
} from "@systemcraft/shared";
import { assertAnyFeature } from "../feature-guard";
import { ownerProcedure } from "../procedures";
import { toConversationSummary } from "./conversation-mappers";
import { loadConversationDetail } from "./inbox";
import { publishSavedChange } from "./realtime";

const CONTACT_FEATURES = ["contacts", "inbox"] as const;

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
