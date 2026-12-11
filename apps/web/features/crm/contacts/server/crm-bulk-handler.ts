import "server-only";
import {
  enqueueWorkflowJob,
  getChannelAccount,
  getDefaultMailbox,
  getPublishedWorkflow,
  listContactConversations as listLinkedConversations,
  readActiveContactFull,
  type CrmContactRecord,
} from "@systemcraft/db";
import * as crmDb from "@systemcraft/db";
import {
  isLocationFeatureEnabled,
  messagingProviderFeatures,
  type CrmBulkItem,
  type CrmBulkMessageChannel,
  type CrmBulkReason,
  type CrmBulkResult,
} from "@systemcraft/shared";
import { after } from "next/server";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";
import { requestWorkflow } from "@/lib/functions/client";
import { replyAsMember } from "@/features/inbox/server";
import { translateRelated } from "@/features/crm/shared/server";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import {
  bulkMessageGate,
  summarizeBulkResults,
  type BulkChannelState,
} from "../lib/bulk-message";
import { resolveOutgoingEmail } from "@/lib/orpc/handlers/outgoing-email-merge";
import { loadOutgoingMergeContext } from "@/lib/orpc/handlers/outgoing-email-merge-context";
import { startEmailThread } from "./crm-conversations-handler";

const OPEN_STATES = new Set(["ai", "waiting", "human"]);

function result(results: CrmBulkItem[]): CrmBulkResult {
  return { ...summarizeBulkResults(results), results };
}

function item(
  contactId: string,
  status: CrmBulkItem["status"],
  reason: CrmBulkReason | null = null,
): CrmBulkItem {
  return { contactId, status, reason };
}

async function channelStateFor(
  workspaceId: string,
  features: Parameters<typeof isLocationFeatureEnabled>[0],
  channel: CrmBulkMessageChannel,
): Promise<BulkChannelState> {
  if (!isLocationFeatureEnabled(features, messagingProviderFeatures[channel])) {
    return "off";
  }
  if (channel === "email") {
    const mailbox = await getDefaultMailbox(workspaceId);
    return mailbox?.status === "connected" ? "ready" : "notConnected";
  }
  const account = await getChannelAccount(workspaceId, channel);
  return account?.enabled ? "ready" : "notConnected";
}

async function openConversation(
  workspaceId: string,
  contactId: string,
  channel: CrmBulkMessageChannel,
): Promise<{ id: string; address: string } | null> {
  if (channel === "email") return null;
  const records = await listLinkedConversations(workspaceId, contactId);
  const open = records.find(
    (record) =>
      OPEN_STATES.has(record.state) && record.visitor.channel === channel,
  );
  return open ? { id: open.id, address: open.visitor.externalId ?? "" } : null;
}

type GateEntry = {
  contactId: string;
  contact: CrmContactRecord | null;
  conversationId: string | null;
  gate: ReturnType<typeof bulkMessageGate>;
};

async function gateContacts(
  workspaceId: string,
  features: Parameters<typeof isLocationFeatureEnabled>[0],
  channel: CrmBulkMessageChannel,
  contactIds: readonly string[],
): Promise<GateEntry[]> {
  const channelState = await channelStateFor(workspaceId, features, channel);
  const entries: GateEntry[] = [];
  for (const contactId of contactIds) {
    const contact =
      channelState === "ready"
        ? await readActiveContactFull(workspaceId, contactId)
        : null;
    const open =
      contact && channelState === "ready"
        ? await openConversation(workspaceId, contactId, channel)
        : null;
    const gate = bulkMessageGate({
      channel,
      channelState,
      contact,
      openConversationAddress: open ? open.address : null,
    });
    entries.push({
      contactId,
      contact,
      conversationId: open?.id ?? null,
      gate,
    });
  }
  return entries;
}

export const previewBulkMessage = ownerProcedure.crm.previewBulkMessage.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    assertFeature(context.workspaceFeatures, "inbox");
    const entries = await gateContacts(
      context.workspaceId,
      context.workspaceFeatures,
      input.channel,
      input.contactIds,
    );
    return {
      results: entries.map((entry) => ({
        contactId: entry.contactId,
        status: entry.gate.status,
        reason: entry.gate.status === "skipped" ? entry.gate.reason : null,
      })),
    };
  },
);

export const sendBulkMessage = ownerProcedure.crm.sendBulkMessage.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    assertFeature(context.workspaceFeatures, "inbox");
    const entries = await gateContacts(
      context.workspaceId,
      context.workspaceFeatures,
      input.channel,
      input.contactIds,
    );
    const results: CrmBulkItem[] = [];
    for (const entry of entries) {
      if (entry.gate.status === "skipped") {
        results.push(item(entry.contactId, "skipped", entry.gate.reason));
        continue;
      }
      try {
        if (input.channel === "email") {
          await startEmailThread(context, {
            contactId: entry.contactId,
            subject: input.subject ?? "",
            body: input.body,
            ...(input.bodyHtml ? { bodyHtml: input.bodyHtml } : {}),
            ...(input.fromName ? { fromName: input.fromName } : {}),
          });
        } else if (entry.conversationId) {
          // Only a body with merge fields needs the contact's data read.
          const body = input.body.includes("{{")
            ? resolveOutgoingEmail(
                { body: input.body },
                await loadOutgoingMergeContext(
                  context.workspaceId,
                  entry.contactId,
                ),
              ).body
            : input.body;
          await replyAsMember(context, entry.conversationId, { body });
        } else {
          results.push(item(entry.contactId, "skipped", "noOpenConversation"));
          continue;
        }
        results.push(item(entry.contactId, "done"));
      } catch (error) {
        console.error("bulk message failed", error);
        results.push(item(entry.contactId, "failed", "unavailable"));
      }
    }
    return result(results);
  },
);

export const enrollContactsInWorkflow =
  ownerProcedure.crm.enrollContactsInWorkflow.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "contacts");
      assertFeature(context.workspaceFeatures, "workflows");
      const { workspaceId } = context;
      const workflow = await getPublishedWorkflow(
        workspaceId,
        input.workflowId,
      );
      const document = workflow?.document as {
        nodes?: Array<{ type?: string; kind?: string }>;
      } | null;
      const triggerKind = document?.nodes?.find(
        (node) => node.type === "trigger" && typeof node.kind === "string",
      )?.kind;
      if (!workflow || !triggerKind) {
        return result(
          input.contactIds.map((id) =>
            item(id, "skipped", "workflowNotPublished"),
          ),
        );
      }
      const results: CrmBulkItem[] = [];
      let queued = false;
      for (const contactId of input.contactIds) {
        const contact = await readActiveContactFull(workspaceId, contactId);
        if (!contact) {
          results.push(item(contactId, "skipped", "notFound"));
          continue;
        }
        try {
          const data = { objectId: input.requestId, manual: true };
          const job = await enqueueWorkflowJob({
            workspaceId,
            workflowId: workflow.id,
            enrollmentId: null,
            runId: null,
            kind: "enroll",
            payload: {
              workflowId: workflow.id,
              publishedVersion: workflow.publishedVersion,
              triggerKind,
              contactKey: contact.id,
              contact: { name: contact.name },
              data,
            } as Parameters<typeof enqueueWorkflowJob>[0]["payload"],
            idempotencyKey: `${workflow.id}:${triggerKind}:${contact.id}:manual:${input.requestId}`,
          });
          if (!job.duplicate) queued = true;
          results.push(item(contactId, "done"));
        } catch (error) {
          console.error("bulk workflow enrollment failed", error);
          results.push(item(contactId, "failed", "unavailable"));
        }
      }
      if (queued) after(requestWorkflow(workspaceId));
      return result(results);
    },
  );

export const setContactsCompany = ownerProcedure.crm.setContactsCompany.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { workspaceId } = context;
    const results: CrmBulkItem[] = [];
    for (const contactId of input.contactIds) {
      const contact = await readActiveContactFull(workspaceId, contactId);
      if (!contact) {
        results.push(item(contactId, "skipped", "notFound"));
        continue;
      }
      try {
        const updated = await crmDb.updateContact(
          workspaceId,
          contactId,
          { companyId: input.companyId },
          { actorId: context.membershipId, actorName: context.member.name },
        );
        if (!updated) {
          results.push(item(contactId, "skipped", "notFound"));
          continue;
        }
        await dispatchWorkflowTriggers({
          workspaceId,
          triggerKind: "contactChanged",
          contactKey: updated.id,
          contact: { name: updated.name },
        });
        results.push(item(contactId, "done"));
      } catch (error) {
        const translated = translateRelated(error);
        // An unknown company is the same for every contact: stop the batch.
        if (translated !== error) throw translated;
        console.error("bulk company change failed", error);
        results.push(item(contactId, "failed", "unavailable"));
      }
    }
    return result(results);
  },
);

export const createOpportunitiesForContacts =
  ownerProcedure.crm.createOpportunitiesForContacts.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "contacts");
      assertFeature(context.workspaceFeatures, "pipeline");
      const { workspaceId } = context;
      const results: CrmBulkItem[] = [];
      for (const contactId of input.contactIds) {
        const contact = await readActiveContactFull(workspaceId, contactId);
        if (!contact) {
          results.push(item(contactId, "skipped", "notFound"));
          continue;
        }
        try {
          const created = await crmDb.createOpportunity(
            workspaceId,
            {
              title: contact.name.slice(0, 140),
              stageId: input.stageId,
              status: "open",
              companyId: contact.companyId,
              primaryContactId: contact.id,
              contactIds: [contact.id],
              ownerId: context.membershipId,
            },
            { actorId: context.membershipId, actorName: context.member.name },
          );
          await dispatchWorkflowTriggers({
            workspaceId,
            triggerKind: "opportunityCreated",
            contactKey: created.id,
            data: { status: created.status },
          });
          results.push(item(contactId, "done"));
        } catch (error) {
          const translated = translateRelated(error);
          // An unknown stage fails every contact the same way: stop the batch.
          if (translated !== error) throw translated;
          console.error("bulk opportunity create failed", error);
          results.push(item(contactId, "failed", "unavailable"));
        }
      }
      return result(results);
    },
  );
