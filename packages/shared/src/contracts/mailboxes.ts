import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { mailboxErrors, ownerErrors } from "../errors";
import {
  connectImapMailboxSchema,
  connectResendMailboxSchema,
  connectSmtpMailboxSchema,
  mailboxCampaignPlanSchema,
  mailboxCampaignProgressSchema,
  mailboxFolderSchema,
  mailboxIdSchema,
  mailboxListSchema,
  mailboxSchema,
  mailboxSignaturesSchema,
  updateMailboxSchema,
} from "../schemas/mailboxes";

const tags = ["Mailboxes"];

/** Owner procedures for connected mailboxes (Settings → Email). */
export const mailboxesContract = {
  getSignatures: oc
    .errors(mailboxErrors)
    .meta(openapi({ method: "GET", path: "/mailbox-signatures", summary: "Get email signatures", tags }))
    .output(mailboxSignaturesSchema),
  saveSignatures: oc
    .errors(mailboxErrors)
    .meta(openapi({ method: "PUT", path: "/mailbox-signatures", summary: "Save email signatures and their default", tags }))
    .input(mailboxSignaturesSchema)
    .output(mailboxSignaturesSchema),
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mailboxes",
        summary: "List the workspace's connected mailboxes",
        tags,
      }),
    )
    .output(mailboxListSchema),
  connectImap: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mailboxes/imap",
        summary: "Connect a mailbox over IMAP and SMTP",
        description:
          "Both servers are checked with the given login before anything is saved. The password is encrypted at rest.",
        tags,
      }),
    )
    .input(connectImapMailboxSchema)
    .output(mailboxSchema),
  connectSmtp: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mailboxes/smtp",
        summary: "Connect a send-only SMTP service",
        tags,
      }),
    )
    .input(connectSmtpMailboxSchema)
    .output(mailboxSchema),
  connectResend: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mailboxes/resend",
        summary: "Connect a Resend sending domain",
        tags,
      }),
    )
    .input(connectResendMailboxSchema)
    .output(mailboxSchema),
  folders: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mailboxes/{mailboxId}/folders",
        summary: "List the folders or labels the Inbox can read from",
        tags,
      }),
    )
    .input(mailboxIdSchema)
    .output(z.array(mailboxFolderSchema)),
  update: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "PATCH",
        path: "/mailboxes/{mailboxId}",
        summary: "Change a mailbox's folder, agent replies or sending budget",
        tags,
      }),
    )
    .input(updateMailboxSchema)
    .output(mailboxSchema),
  setDefault: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/mailboxes/{mailboxId}/default",
        summary: "Make a mailbox the workspace default sender",
        tags,
      }),
    )
    .input(mailboxIdSchema)
    .output(mailboxSchema),
  disconnect: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/mailboxes/{mailboxId}",
        summary: "Disconnect a mailbox",
        description:
          "Revokes access and forgets the credentials. The mailbox's conversations stay in the Inbox, read-only.",
        tags,
      }),
    )
    .input(mailboxIdSchema)
    .output(mailboxSchema),
  remove: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/mailboxes/{mailboxId}/configuration",
        summary: "Remove a disconnected mailbox from settings",
        tags,
      }),
    )
    .input(mailboxIdSchema)
    .output(z.object({ success: z.literal(true) })),
  campaignPlan: oc
    .errors(mailboxErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mailboxes/{mailboxId}/campaign-plan",
        summary: "How a campaign would be paced through this mailbox",
        tags,
      }),
    )
    .input(
      z.object({
        mailboxId: z.uuid(),
        recipients: z.number().int().min(0).max(100_000),
      }),
    )
    .output(mailboxCampaignPlanSchema),
  campaignProgress: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/mailboxes/campaigns/{campaignId}/progress",
        summary: "How far a campaign sent through a mailbox has got",
        tags,
      }),
    )
    .input(z.object({ campaignId: z.uuid() }))
    .output(mailboxCampaignProgressSchema),
};
