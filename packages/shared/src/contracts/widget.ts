import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import {
  DomainNotAllowedError,
  FeatureDisabledError,
  NoConversationError,
  visitorErrors,
  WidgetNotFoundError,
} from "../errors";
import {
  attachmentInputSchema,
  attachmentUploadSchema,
  createAttachmentUploadSchema,
} from "../schemas/channels";
import {
  conversationSchema,
  MESSAGE_MAX_LENGTH,
  messageSchema,
  visitorContactSchema,
} from "../schemas/conversation";
import { leadCapturedPayloadSchema } from "../schemas/workflows";
import { leadCaptureSettingsSchema } from "../schemas/widget";
import { workspaceFeaturesSchema } from "../schemas/features";
import { WIDGET_POSITIONS, widgetColorSchema } from "../schemas/widget";
import { realtimeTokenSchema } from "../realtime";

export const VISITOR_TOKEN_STORAGE_PREFIX = "systemcraft:visitor:";

export const publicWidgetConfigSchema = z.object({
  workspaceId: z.string(),
  /** The public id of this widget, used for the session and token. */
  widgetId: z.string(),
  /** The workspace's flags; the widget degrades per its defined effects. */
  features: workspaceFeaturesSchema,
  agentEnabled: z.boolean(),
  agentName: z.string(),
  agentAvatarUrl: z.string().nullable(),
  color: widgetColorSchema,
  position: z.enum(WIDGET_POSITIONS),
  greeting: z.string(),
  suggestedQuestions: z.array(z.string()),
  leadCapture: leadCaptureSettingsSchema,
});
export type PublicWidgetConfig = z.infer<typeof publicWidgetConfigSchema>;

export const widgetStartInputSchema = z.object({
  widgetId: z.string().uuid(),
  /** The embedding page's hostname, as reported by the embed script. */
  host: z.string().min(1).max(253),
  /** The token saved in the iframe's storage from an earlier visit. */
  token: z.string().max(4096).nullable(),
  details: z.object({
    timezone: z.string().max(100).nullable(),
    language: z.string().max(35).nullable(),
    page: z.string().max(2048).nullable(),
    referrer: z.string().max(2048).nullable(),
  }),
});
export type WidgetStartInput = z.infer<typeof widgetStartInputSchema>;

export const widgetSessionSchema = z.object({
  token: z.string(),
  visitorId: z.string(),
});
export type WidgetSession = z.infer<typeof widgetSessionSchema>;

export const widgetThreadSchema = z.object({
  /** The visitor's latest conversation, open or closed. */
  conversation: conversationSchema.nullable(),
  /** Messages across the visitor's conversations, oldest first. */
  messages: z.array(messageSchema),
});
export type WidgetThread = z.infer<typeof widgetThreadSchema>;

export const widgetContract = {
  getConfig: oc
    .errors({ [WidgetNotFoundError.code]: WidgetNotFoundError })
    .meta(
      openapi({
        method: "GET",
        path: "/widget/{widgetId}/config",
        summary: "Get the public settings for a widget",
        tags: ["Widget"],
      }),
    )
    .input(z.object({ widgetId: z.string().uuid() }))
    .output(publicWidgetConfigSchema),
  start: oc
    .errors({
      [WidgetNotFoundError.code]: WidgetNotFoundError,
      [DomainNotAllowedError.code]: DomainNotAllowedError,
      [FeatureDisabledError.code]: FeatureDisabledError,
    })
    .meta(
      openapi({
        method: "POST",
        path: "/widget/{widgetId}/sessions",
        summary: "Start or resume a visitor session",
        description:
          "Checks the host against the widget's allowed domains. Returns the saved visitor's refreshed token when the given one is still valid, otherwise a new visitor.",
        tags: ["Widget"],
      }),
    )
    .input(widgetStartInputSchema)
    .output(widgetSessionSchema),
  getThread: oc
    .errors(visitorErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/widget/thread",
        summary: "Get the visitor's conversation and messages",
        tags: ["Widget"],
      }),
    )
    .output(widgetThreadSchema),
  sendMessage: oc
    .errors(visitorErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/widget/messages",
        summary: "Send a visitor message",
        description:
          "Starts a new conversation, with the greeting as its first message, when the visitor has no open one.",
        tags: ["Widget"],
      }),
    )
    .input(
      z
        .object({
          body: z.string().trim().max(MESSAGE_MAX_LENGTH).default(""),
          attachments: z.array(attachmentInputSchema).max(5).optional(),
          contact: visitorContactSchema.optional(),
        })
        .refine(
          (value) =>
            value.body.length > 0 || (value.attachments?.length ?? 0) > 0,
          { message: "Write a message or attach a file." },
        ),
    )
    .output(widgetThreadSchema),
  submitLead: oc
    .errors({
      ...visitorErrors,
      [NoConversationError.code]: NoConversationError,
    })
    .meta(
      openapi({
        method: "POST",
        path: "/widget/lead",
        summary:
          "Save the visitor's lead details from the optional widget card",
        description:
          "Available only when lead capture is enabled for this widget. Saves the details on the visitor's open conversation and dispatches the leadCaptured workflow trigger.",
        tags: ["Widget"],
      }),
    )
    .input(leadCapturedPayloadSchema)
    .output(widgetThreadSchema),
  requestHuman: oc
    .errors(visitorErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/widget/handoff",
        summary: "Ask for a real person",
        description:
          "Moves the visitor's conversation from the agent to waiting, with the reason visitor_requested.",
        tags: ["Widget"],
      }),
    )
    .output(widgetThreadSchema),
  createAttachmentUpload: oc
    .errors(visitorErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/widget/attachments/uploads",
        summary: "Get a presigned URL for a visitor attachment upload",
        tags: ["Widget"],
      }),
    )
    .input(createAttachmentUploadSchema)
    .output(attachmentUploadSchema),
  getAttachmentUrl: oc
    .errors(visitorErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/widget/attachments/url",
        summary:
          "Get a short-lived URL for an attachment in the visitor's conversation",
        description:
          "Only attachments in one of the visitor's own conversations can be resolved.",
        tags: ["Widget"],
      }),
    )
    .input(z.object({ key: z.string().min(1) }))
    .output(z.object({ url: z.string() })),
  getRealtimeToken: oc
    .errors({
      ...visitorErrors,
      [NoConversationError.code]: NoConversationError,
    })
    .meta(
      openapi({
        method: "POST",
        path: "/widget/realtime-token",
        summary: "Get a short-lived token for the visitor's conversation room",
        description:
          "Opens the room of the given conversation once it's confirmed to be the visitor's own; without one, the visitor's latest conversation.",
        tags: ["Widget"],
      }),
    )
    .input(
      z.object({ conversationId: z.string().uuid().optional() }).optional(),
    )
    .output(realtimeTokenSchema),
};
