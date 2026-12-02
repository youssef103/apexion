import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { channelErrors, ownerErrors } from "../errors";
import {
  attachmentUploadSchema,
  channelAccountSchema,
  channelCredentialsSchema,
  channelSchema,
  createAttachmentUploadSchema,
} from "../schemas/channels";

export const channelsContract = {
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/channels",
        summary: "List the workspace's connected messaging channels",
        tags: ["Channels"],
      }),
    )
    .output(z.object({ accounts: z.array(channelAccountSchema) })),
  connect: oc
    .errors(channelErrors)
    .meta(
      openapi({
        method: "PUT",
        path: "/channels/{channel}",
        summary: "Connect or replace a messaging channel account",
        description:
          "Credentials are encrypted at rest. Telegram's webhook is registered here; Meta channels show the webhook URL to configure in their app settings.",
        tags: ["Channels"],
      }),
    )
    .input(channelCredentialsSchema)
    .output(channelAccountSchema),
  setEnabled: oc
    .errors(channelErrors)
    .meta(
      openapi({
        method: "PATCH",
        path: "/channels/{channel}/enabled",
        summary: "Turn a connected channel on or off",
        description:
          "A disabled channel ignores inbound updates and sends no replies, but keeps its credentials and webhook registration.",
        tags: ["Channels"],
      }),
    )
    .input(z.object({ channel: channelSchema, enabled: z.boolean() }))
    .output(channelAccountSchema),
  disconnect: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/channels/{channel}",
        summary: "Disconnect a messaging channel",
        tags: ["Channels"],
      }),
    )
    .input(z.object({ channel: channelSchema }))
    .output(z.object({ ok: z.boolean() })),
  createAttachmentUpload: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/channels/attachments/uploads",
        summary: "Get a presigned URL for an outbound conversation attachment",
        tags: ["Channels"],
      }),
    )
    .input(createAttachmentUploadSchema)
    .output(attachmentUploadSchema),
};
