import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { inboxContract } from "./contracts/inbox";
import { notificationsContract } from "./contracts/notifications";
import { knowledgeContract } from "./contracts/knowledge";
import { knowledgeParityContract } from "./contracts/knowledge-parity";
import { widgetContract } from "./contracts/widget";
import {
  calendarWidgetContract,
  calendarWidgetsContract,
} from "./contracts/calendar-widget";
import { workspaceCalendarsContract } from "./contracts/workspace-calendars";
import {
  bookingContract,
  appointmentsContract,
} from "./contracts/appointments";
import { crmContract } from "./contracts/crm";
import { crmOpportunitiesContract } from "./contracts/crm-opportunities";
import { featuresContract } from "./contracts/features";
import { customValuesContract } from "./contracts/custom-values";
import { reportsContract } from "./contracts/reports";
import { auditLogsContract } from "./contracts/audit-log";
import { privateIntegrationsContract } from "./contracts/private-integrations";
import { mcpContract } from "./contracts/mcp";
import { billingContract } from "./contracts/billing";
import { agencyBillingContract } from "./contracts/agency-billing";
import { usersContract } from "./contracts/users";
import { agenciesContract, platformContract } from "./contracts/agencies";
import { rolesContract } from "./contracts/roles";
import { tenantContract } from "./contracts/tenant";
import { trackingContract } from "./contracts/tracking";
import { externalApiContract } from "./contracts/external-api";
import { sitesContract } from "./contracts/sites";
import { portalContract } from "./contracts/portal";
import { channelsContract } from "./contracts/channels";
import { mailboxesContract } from "./contracts/mailboxes";
import { workflowsContract } from "./contracts/workflows";
import { textAiContract } from "./contracts/text-ai";
import { templatesContract } from "./contracts/templates";
import { mediaStorageContract } from "./contracts/media";
import { marketingContract } from "./contracts/marketing";
import { dashboardContract } from "./contracts/dashboard";
import {
  avatarErrors,
  ConversationNotFoundError,
  featureDisabledErrors,
  LastWidgetError,
  ownerErrors,
  signedInErrors,
  WidgetNotFoundError,
} from "./errors";
import { realtimeTokenSchema } from "./realtime";
import * as z from "zod";
import {
  avatarUploadSchema,
  confirmAvatarUploadSchema,
  createAvatarUploadSchema,
  createWidgetSchema,
  renameWidgetSchema,
  savedWidgetSettingsSchema,
  widgetIdSchema,
  widgetSettingsSchema,
  widgetSummarySchema,
} from "./schemas/widget";
import {
  createDemoEventSchema,
  demoEventSchema,
  sealedLiveQuerySchema,
} from "./schemas/demo";
import {
  agentConfigSchema,
  agentModelCatalogSchema,
  getAgentModelsSchema,
  listAgentModelsResultSchema,
  listAgentModelsSchema,
  testAgentConnectionResultSchema,
  testAgentConnectionSchema,
  updateAgentConfigSchema,
  disconnectOpenAIResultSchema,
} from "./schemas/agent-config";
import {
  auditionInputSchema,
  auditionSchema,
  buyPhoneNumberInputSchema,
  callIdSchema,
  callSchema,
  endWebCallSchema,
  listCallsInputSchema,
  listCallsSchema,
  listModelsInputSchema,
  listPhoneNumbersSchema,
  listVoicesInputSchema,
  modelCatalogSchema,
  phoneNumberSchema,
  updateVoiceAiConfigSchema,
  voiceAiConfigSchema,
  voiceCatalogSchema,
  webCallSessionSchema,
  webCallTurnInputSchema,
  webCallTurnResultSchema,
  startOutboundCallInputSchema,
  outboundCallResultSchema,
} from "./schemas/voice-ai";
import {
  calendarConnectionStatusSchema,
  disconnectCalendarConnectionResultSchema,
} from "./schemas/calendar-connection";
import {
  createWorkspaceSchema,
  currentOwnerSchema,
  saveWorkspaceProfileSchema,
  workspaceProfileSchema,
  workspaceSchema,
} from "./schemas/workspace";

export const ERROR_STATUS = {
  UNAUTHORIZED: 401,
  EMAIL_NOT_VERIFIED: 403,
  WORKSPACE_REQUIRED: 403,
  FORBIDDEN: 403,
  BILLING_ALREADY_SUBSCRIBED: 409,
  KNOWLEDGE_BASE_LIMIT: 409,
  AVATAR_REJECTED: 422,
  VISITOR_UNAUTHORIZED: 401,
  DOMAIN_NOT_ALLOWED: 403,
  SLOT_UNAVAILABLE: 409,
  CALENDAR_NOT_CONNECTED: 409,
  BOOKING_ACCESS_INVALID: 403,
  BOOKING_CONFLICT: 409,
  CRM_COMPANY_IN_USE: 409,
  CRM_STAGE_IN_USE: 409,
  CRM_TAG_EXISTS: 409,
  CRM_MERGE_INVALID: 409,
  CRM_IMPORT_ACTIVE: 409,
  CRM_PIPELINE_IN_USE: 409,
  FEATURE_DISABLED: 403,
  SITE_VERSION_CONFLICT: 409,
  SITE_SLUG_EXISTS: 409,
  SITE_KIND_MISMATCH: 400,
  SITE_SUBMIT_INVALID: 400,
  SITE_SUBMISSION_INVALID: 400,
  SITE_DOMAIN_EXISTS: 409,
  SITE_DOMAIN_INVALID: 400,
  SITE_DOMAIN_NOT_VERIFIED: 409,
  PORTAL_TOKEN_INVALID: 401,
  PORTAL_SESSION_INVALID: 401,
  SITE_RATE_LIMITED: 429,
  WORKFLOW_VERSION_CONFLICT: 409,
  WORKFLOW_FOLDER_IN_USE: 409,
  WORKFLOW_GRAPH_INVALID: 400,
  MEDIA_FOLDER_EXISTS: 409,
  MEDIA_FOLDER_CYCLE: 400,
  MEDIA_IMPORT_INVALID: 422,
  MEDIA_SHARE_INVALID: 404,
  MEDIA_DRIVE_NOT_CONNECTED: 409,
  MEDIA_DRIVE_API_DISABLED: 409,
  MEDIA_UPLOAD_INVALID: 422,
  CUSTOM_VALUE_EXISTS: 409,
  CUSTOM_VALUE_FOLDER_EXISTS: 409,
  BILLING_NOT_CONFIGURED: 503,
  BILLING_NO_CUSTOMER: 409,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export const contract = {
  owner: {
    getCurrent: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/owner",
          summary: "Get the signed-in owner and their workspace",
          tags: ["Owner"],
        }),
      )
      .output(currentOwnerSchema),
  },
  workspace: {
    create: oc
      .errors(signedInErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/workspace",
          summary: "Create the owner's workspace from their business name",
          description:
            "Idempotent: an owner has exactly one workspace, so calling it again returns the existing one.",
          tags: ["Workspace"],
        }),
      )
      .input(createWorkspaceSchema)
      .output(workspaceSchema),
    get: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/workspace/profile",
          summary: "Get the workspace's business profile",
          tags: ["Workspace"],
        }),
      )
      .output(workspaceProfileSchema),
    update: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/workspace/profile",
          summary: "Update the workspace's business profile",
          tags: ["Workspace"],
        }),
      )
      .input(saveWorkspaceProfileSchema)
      .output(workspaceProfileSchema),
  },
  widgets: {
    list: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/widgets",
          summary: "List the workspace's widgets",
          tags: ["Widgets"],
        }),
      )
      .output(z.array(widgetSummarySchema)),
    create: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/widgets",
          summary: "Create a new widget with default settings",
          tags: ["Widgets"],
        }),
      )
      .input(createWidgetSchema)
      .output(widgetSummarySchema),
    rename: oc
      .errors({
        ...ownerErrors,
        [WidgetNotFoundError.code]: WidgetNotFoundError,
      })
      .meta(
        openapi({
          method: "PUT",
          path: "/widgets/{widgetId}/name",
          summary: "Rename a widget",
          tags: ["Widgets"],
        }),
      )
      .input(renameWidgetSchema)
      .output(widgetSummarySchema),
    delete: oc
      .errors({
        ...ownerErrors,
        [WidgetNotFoundError.code]: WidgetNotFoundError,
        [LastWidgetError.code]: LastWidgetError,
      })
      .meta(
        openapi({
          method: "DELETE",
          path: "/widgets/{widgetId}",
          summary: "Remove a widget",
          description: "The last widget in a workspace can't be removed.",
          tags: ["Widgets"],
        }),
      )
      .input(widgetIdSchema)
      .output(z.object({ success: z.boolean() })),
  },
  widgetSettings: {
    get: oc
      .errors({
        ...ownerErrors,
        [WidgetNotFoundError.code]: WidgetNotFoundError,
      })
      .meta(
        openapi({
          method: "GET",
          path: "/widget-settings",
          summary: "Get a widget's settings",
          tags: ["Widget settings"],
        }),
      )
      .input(z.object({ widgetId: z.string().uuid().optional() }))
      .output(savedWidgetSettingsSchema),
    update: oc
      .errors({
        ...ownerErrors,
        [WidgetNotFoundError.code]: WidgetNotFoundError,
      })
      .meta(
        openapi({
          method: "PUT",
          path: "/widget-settings",
          summary: "Replace a widget's settings",
          description:
            "Takes the full settings snapshot, so the latest write always wins.",
          tags: ["Widget settings"],
        }),
      )
      .input(widgetSettingsSchema.extend(widgetIdSchema.shape))
      .output(savedWidgetSettingsSchema),
    createAvatarUpload: oc
      .errors(avatarErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/widget-settings/avatar/uploads",
          summary: "Get a presigned URL for uploading a new agent avatar",
          tags: ["Widget settings"],
        }),
      )
      .input(createAvatarUploadSchema.extend(widgetIdSchema.shape))
      .output(avatarUploadSchema),
    confirmAvatarUpload: oc
      .errors(avatarErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/widget-settings/avatar",
          summary: "Use an uploaded image as the agent avatar",
          description:
            "Checks the stored object's size and type, then replaces the previous avatar.",
          tags: ["Widget settings"],
        }),
      )
      .input(confirmAvatarUploadSchema.extend(widgetIdSchema.shape))
      .output(savedWidgetSettingsSchema),
    removeAvatar: oc
      .errors({
        ...ownerErrors,
        [WidgetNotFoundError.code]: WidgetNotFoundError,
      })
      .meta(
        openapi({
          method: "DELETE",
          path: "/widget-settings/avatar",
          summary: "Remove the agent avatar and go back to the generated one",
          tags: ["Widget settings"],
        }),
      )
      .input(widgetIdSchema)
      .output(savedWidgetSettingsSchema),
  },
  widget: widgetContract,
  calendarWidgets: calendarWidgetsContract,
  calendarWidget: calendarWidgetContract,
  workspaceCalendars: workspaceCalendarsContract,
  inbox: inboxContract,
  notifications: notificationsContract,
  dashboard: dashboardContract,
  channels: channelsContract,
  mailboxes: mailboxesContract,
  knowledge: knowledgeContract,
  knowledgeParity: knowledgeParityContract,
  booking: bookingContract,
  appointments: appointmentsContract,
  crm: {
    ...crmContract,
    ...crmOpportunitiesContract,
  },
  features: featuresContract,
  customValues: customValuesContract,
  reports: reportsContract,
  auditLogs: auditLogsContract,
  privateIntegrations: privateIntegrationsContract,
  mcp: mcpContract,
  billing: billingContract,
  agencyBilling: agencyBillingContract,
  users: usersContract,
  agency: agenciesContract,
  roles: rolesContract,
  platform: platformContract,
  tenant: tenantContract,
  externalTracking: trackingContract,
  externalApi: externalApiContract,
  ...sitesContract,
  ...workflowsContract,
  ...textAiContract,
  ...templatesContract,
  ...mediaStorageContract,
  ...marketingContract,
  ...portalContract,
  realtime: {
    getToken: oc
      .errors({
        ...ownerErrors,
        [ConversationNotFoundError.code]: ConversationNotFoundError,
      })
      .meta(
        openapi({
          method: "POST",
          path: "/realtime/token",
          summary: "Get a short-lived token to open a real-time socket",
          description:
            "Without a conversation id the token opens the workspace room; with one, that conversation's room once it's confirmed to belong to the workspace.",
          tags: ["Realtime"],
        }),
      )
      .input(z.object({ conversationId: z.string().uuid().optional() }))
      .output(realtimeTokenSchema),
  },
  demo: {
    create: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/demo-events",
          summary: "Add a demo event row",
          tags: ["Live query demo"],
        }),
      )
      .input(createDemoEventSchema)
      .output(demoEventSchema),
    sealEvents: oc
      .errors(ownerErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/demo-events/live",
          summary: "Seal the live query over the workspace's demo events",
          tags: ["Live query demo"],
        }),
      )
      .output(sealedLiveQuerySchema),
  },
  agentConfig: {
    get: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/agent-config",
          summary: "Get the workspace's AI agent configuration",
          tags: ["Agent config"],
        }),
      )
      .output(agentConfigSchema),
    update: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/agent-config",
          summary: "Save the workspace's AI agent configuration",
          tags: ["Agent config"],
        }),
      )
      .input(updateAgentConfigSchema)
      .output(agentConfigSchema),
    remove: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/agent-config",
          summary: "Remove the workspace's custom AI agent configuration",
          tags: ["Agent config"],
        }),
      )
      .output(z.object({ ok: z.boolean(), openAIRevoked: z.boolean() })),
    testConnection: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/agent-config/test",
          summary: "Test a custom AI endpoint without saving it",
          tags: ["Agent config"],
        }),
      )
      .input(testAgentConnectionSchema)
      .output(testAgentConnectionResultSchema),
    listModels: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/agent-config/models",
          summary: "List models available on an AI endpoint",
          tags: ["Agent config"],
        }),
      )
      .input(listAgentModelsSchema)
      .output(listAgentModelsResultSchema),
    getModels: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/agent-config/models",
          summary: "Read the workspace's cached model catalog",
          tags: ["Agent config"],
        }),
      )
      .input(getAgentModelsSchema)
      .output(agentModelCatalogSchema),
    disconnectOpenAI: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/agent-config/openai/disconnect",
          summary: "Disconnect the workspace's ChatGPT plan account",
          tags: ["Agent config"],
        }),
      )
      .output(disconnectOpenAIResultSchema),
  },
  voiceAi: {
    get: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/voice-ai",
          summary: "Get the workspace's Voice AI configuration",
          tags: ["Voice AI"],
        }),
      )
      .output(voiceAiConfigSchema),
    update: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "PUT",
          path: "/voice-ai",
          summary: "Save the workspace's Voice AI configuration",
          tags: ["Voice AI"],
        }),
      )
      .input(updateVoiceAiConfigSchema)
      .output(voiceAiConfigSchema),
    listVoices: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/voices",
          summary: "List voices compatible with the selected languages",
          tags: ["Voice AI"],
        }),
      )
      .input(listVoicesInputSchema)
      .output(voiceCatalogSchema),
    listModels: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/models",
          summary: "List speech and chat models for the Voice AI agent",
          tags: ["Voice AI"],
        }),
      )
      .input(listModelsInputSchema)
      .output(modelCatalogSchema),
    audition: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/audition",
          summary: "Render a short sample from a catalog voice",
          tags: ["Voice AI"],
        }),
      )
      .input(auditionInputSchema)
      .output(auditionSchema),
    listCalls: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/calls/list",
          summary: "List the workspace's Voice AI calls",
          tags: ["Voice AI"],
        }),
      )
      .input(listCallsInputSchema)
      .output(listCallsSchema),
    getCall: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/calls/get",
          summary: "Get one Voice AI call with its transcript",
          tags: ["Voice AI"],
        }),
      )
      .input(callIdSchema)
      .output(callSchema),
    listPhoneNumbers: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/voice-ai/phone-numbers",
          summary: "List the phone numbers the workspace owns",
          tags: ["Voice AI"],
        }),
      )
      .output(listPhoneNumbersSchema),
    buyPhoneNumber: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/phone-numbers",
          summary: "Buy a phone number for Voice AI calls",
          tags: ["Voice AI"],
        }),
      )
      .input(buyPhoneNumberInputSchema)
      .output(phoneNumberSchema),
    startWebCall: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/web-calls",
          summary: "Start a browser Voice AI session",
          tags: ["Voice AI"],
        }),
      )
      .output(webCallSessionSchema),
    endWebCall: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/web-calls/end",
          summary: "Finish a browser Voice AI session and save its transcript",
          tags: ["Voice AI"],
        }),
      )
      .input(endWebCallSchema)
      .output(callSchema),
    webCallTurn: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/web-calls/turn",
          summary:
            "Transcribe one browser utterance and answer it with the voice agent",
          tags: ["Voice AI"],
        }),
      )
      .input(webCallTurnInputSchema)
      .output(webCallTurnResultSchema),
    startOutboundCall: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/voice-ai/calls/outbound",
          summary: "Start a phone call from the workspace's Twilio number",
          tags: ["Voice AI"],
        }),
      )
      .input(startOutboundCallInputSchema)
      .output(outboundCallResultSchema),
  },
  calendarConnection: {
    getStatus: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "GET",
          path: "/calendar-connection",
          summary: "Get the workspace's Google Calendar connection status",
          tags: ["Appointments"],
        }),
      )
      .output(calendarConnectionStatusSchema),
    disconnect: oc
      .errors(featureDisabledErrors)
      .meta(
        openapi({
          method: "POST",
          path: "/calendar-connection/disconnect",
          summary: "Disconnect the workspace's Google Calendar",
          description:
            "Deletes the stored credentials and best-effort revokes the Google refresh token.",
          tags: ["Appointments"],
        }),
      )
      .output(disconnectCalendarConnectionResultSchema),
  },
};

export type Contract = typeof contract;
