import "server-only";
import {
  createContact,
  findOpenConversation,
  getConversationSummary,
  getDefaultMailbox,
  linkConversationToContact,
  linkMatchingConversationsToContact,
  linkVisitorConversationsToContact,
  readActiveContactFull,
  startMemberConversation,
  type ConversationSummaryRecord,
  listContactConversations as listLinkedConversations,
  listContacts,
  readContactFull,
  setConversationCrmContact,
} from "@systemcraft/db";
import {
  channelSchema,
  ContactDndBlockedError,
  ConversationConflictError,
  ConversationContactMissingError,
  ConversationNotFoundError,
  CrmContactNotFoundError,
  dndBlockingField,
  EmailConversationUnavailableError,
  type Channel,
  type ContactReplyChannels,
  type ReplyChannelOption,
  type StartEmailConversationInput,
} from "@systemcraft/shared";
import { after } from "next/server";
import { deliverSavedMessages } from "@/lib/channels/deliver";
import { findOrCreateChannelVisitor } from "@/lib/channels/inbound";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { isAttachmentKey } from "@/platform/storage/attachments";
import { findContactMatches } from "@/features/crm/contacts/lib/contact-match";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { assertAnyFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import {
  composeOutgoingEmail,
  storedEmailDetails,
} from "@/lib/orpc/handlers/outgoing-email-compose";
import { loadOutgoingMergeContext } from "@/lib/orpc/handlers/outgoing-email-merge-context";
import { toConversationSummary } from "@/features/inbox/server";
import { loadConversationDetail } from "@/features/inbox/server";
import { publishSavedChange, replyAsMember } from "@/features/inbox/server";

type ReplyActor = Parameters<typeof replyAsMember>[0];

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

/**
 * Links email, SMS and WhatsApp conversations whose address belongs to the
 * contact (and no other), so ones that arrived before the contact existed
 * show up too. Changed conversations are republished for open inboxes.
 */
async function linkMatchingConversations(
  workspaceId: string,
  contactId: string,
): Promise<void> {
  const linked = await linkMatchingConversationsToContact(
    workspaceId,
    contactId,
  );
  for (const conversationId of linked) {
    await publishSavedChange({
      workspaceId,
      conversationId,
      messageIds: [],
      stateChanged: false,
    });
  }
}

function instant(value: string | null): number {
  return value === null ? Number.NEGATIVE_INFINITY : Date.parse(value);
}

const OPEN_STATES = new Set(["ai", "waiting", "human"]);

/**
 * One option per channel the contact can be answered on: the open
 * conversation there, or (email only) a new thread from the default mailbox.
 * The default is the channel the contact wrote on most recently, even when
 * DND blocks it: the composer then explains why it can't send.
 */
async function replyChannelsFor(
  workspaceId: string,
  contactId: string,
): Promise<ContactReplyChannels> {
  // Matching conversations are linked when the contact's conversations load
  // (listContactConversations), not again here.
  const contact = await requireContact(workspaceId, contactId);
  const records = await listLinkedConversations(workspaceId, contactId);
  const mailbox = await getDefaultMailbox(workspaceId);
  const contactEmail = contact.emails[0]?.value.trim().toLowerCase() ?? null;
  const canStartEmail =
    mailbox?.status === "connected" && contactEmail !== null;

  const byChannel = new Map<
    Channel,
    {
      open: ConversationSummaryRecord | null;
      address: string | null;
      lastInboundAt: string | null;
    }
  >();
  // Newest activity first, so the first open conversation per channel wins.
  for (const record of records) {
    const channel = channelSchema.catch("widget").parse(record.visitor.channel);
    const entry = byChannel.get(channel) ?? {
      open: null,
      address: record.visitor.externalId,
      lastInboundAt: null,
    };
    if (!entry.open && OPEN_STATES.has(record.state)) {
      entry.open = record;
      // The address shown is the one the reply goes to.
      entry.address = record.visitor.externalId;
    }
    if (
      record.lastVisitorMessageAt &&
      instant(record.lastVisitorMessageAt) > instant(entry.lastInboundAt)
    ) {
      entry.lastInboundAt = record.lastVisitorMessageAt;
    }
    byChannel.set(channel, entry);
  }

  const options: ReplyChannelOption[] = [...byChannel].map(
    ([channel, entry]) => {
      const status = entry.open
        ? "open"
        : channel === "email" && canStartEmail
          ? "new"
          : "closed";
      return {
        channel,
        status,
        conversation: entry.open ? toConversationSummary(entry.open) : null,
        address:
          status === "new"
            ? contactEmail
            : channel === "widget"
              ? null
              : entry.address,
        lastInboundAt: entry.lastInboundAt,
        blockedBy: dndBlockingField(contact, channel),
      };
    },
  );
  if (!byChannel.has("email") && canStartEmail) {
    options.push({
      channel: "email",
      status: "new",
      conversation: null,
      address: contactEmail,
      lastInboundAt: null,
      blockedBy: dndBlockingField(contact, "email"),
    });
  }
  options.sort(
    (a, b) =>
      instant(b.lastInboundAt) - instant(a.lastInboundAt) ||
      instant(b.conversation?.lastMessageAt ?? null) -
        instant(a.conversation?.lastMessageAt ?? null),
  );
  const latest = options.find((option) => option.lastInboundAt !== null);
  const usable = options.find((option) => option.status !== "closed");
  return {
    options,
    defaultChannel: (latest ?? usable ?? options[0])?.channel ?? null,
  };
}

export const replyChannels = ownerProcedure.crm.replyChannels.handler(
  async ({ context, input }) => {
    assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
    return replyChannelsFor(context.workspaceId, input.contactId);
  },
);

/**
 * Starts an email thread to the contact's first address from the default
 * mailbox. If that address already has an open conversation, the message
 * goes there instead (one open conversation per address). Shared with the
 * contacts bulk email action, which calls it once per contact.
 */
export async function startEmailThread(
  context: ReplyActor,
  input: StartEmailConversationInput,
) {
  const { workspaceId } = context;
  const contact = await readActiveContactFull(workspaceId, input.contactId);
  if (!contact) throw new CrmContactNotFoundError();
  const field = dndBlockingField(contact, "email");
  if (field) {
    throw new ContactDndBlockedError({ data: { field, channel: "email" } });
  }
  const to = contact.emails[0]?.value.trim().toLowerCase();
  if (!to) {
    throw new EmailConversationUnavailableError({
      data: { reason: "no_address" },
    });
  }
  const mailbox = await getDefaultMailbox(workspaceId);
  if (!mailbox || mailbox.status !== "connected") {
    throw new EmailConversationUnavailableError({
      data: { reason: "no_mailbox" },
    });
  }
  for (const attachment of input.attachments ?? []) {
    if (!isAttachmentKey(workspaceId, attachment.key)) {
      throw new Error("Attachment does not belong to this workspace");
    }
  }
  const composed = composeOutgoingEmail(
    {
      subject: input.subject,
      body: input.body,
      bodyHtml: input.bodyHtml,
      cc: input.cc,
      bcc: input.bcc,
      fromName: input.fromName,
    },
    await loadOutgoingMergeContext(workspaceId, contact.id),
    to,
  );
  const subject = composed.subject?.trim() || input.subject;
  const body = composed.body || input.body;
  const email = storedEmailDetails(composed);
  if (!body.trim() && !input.attachments?.length) {
    throw new Error("The email has nothing to send.");
  }
  const visitor = await findOrCreateChannelVisitor(workspaceId, "email", to);
  const started = await startMemberConversation(workspaceId, visitor.id, {
    contactId: contact.id,
    mailboxId: mailbox.id,
    subject,
    message: {
      author: "member",
      body,
      memberId: context.membershipId,
      ...(context.membershipId
        ? {}
        : { actorUserId: context.user.id, actorName: context.member.name }),
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      ...(email ? { email } : {}),
    },
  });
  if (!started) {
    const open = await findOpenConversation(workspaceId, visitor.id);
    if (!open) throw new ConversationNotFoundError();
    await linkConversationToContact(workspaceId, open.id, contact.id);
    return replyAsMember(context, open.id, {
      body,
      attachments: input.attachments,
      email,
    });
  }
  const detail = await loadConversationDetail(
    workspaceId,
    started.conversationId,
  );
  await publishSavedChange({
    workspaceId,
    conversationId: started.conversationId,
    messageIds: started.messageIds,
    stateChanged: true,
    summary: detail,
  });
  after(deliverSavedMessages(workspaceId, started.messageIds));
  return detail;
}

export const startEmailConversation =
  ownerProcedure.crm.startEmailConversation.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "inbox");
      return startEmailThread(context, input);
    },
  );

export const listContactConversations =
  ownerProcedure.crm.listContactConversations.handler(
    async ({ context, input }) => {
      assertAnyFeature(context.workspaceFeatures, CONTACT_FEATURES);
      await requireContact(context.workspaceId, input.contactId);
      await linkMatchingConversations(context.workspaceId, input.contactId);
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
