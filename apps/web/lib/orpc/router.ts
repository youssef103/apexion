import "server-only";
import { createWorkspaceWithOwner, getWorkspace } from "@systemcraft/db";
import { WorkspaceRequiredError } from "@systemcraft/shared";
import { resolveAvatarUrl } from "@/lib/avatar";
import {
  confirmAvatarUpload,
  createAvatarUpload,
  removeAvatar,
} from "./handlers/agent-avatar";
import * as inbox from "./handlers/inbox";
import * as notifications from "./handlers/notifications";
import * as dashboard from "./handlers/dashboard";
import * as channels from "./handlers/channels";
import * as knowledge from "./handlers/knowledge";
import * as knowledgeParity from "./handlers/knowledge-parity";
import * as demo from "./handlers/demo";
import { agentConfig } from "@/features/agent-config/server";
import * as voiceAi from "./handlers/voice-ai";
import * as calendarConnection from "./handlers/calendar-connection";
import {
  appointments,
  booking,
  workspaceCalendars,
} from "@/features/appointments/server";
import {
  calendarWidget,
  calendarWidgets,
} from "@/features/calendar-widgets/server";
import { crm } from "@/features/crm/shared/server";
import {
  crmBulk,
  crmConversations,
  crmNotes,
  crmTags,
} from "@/features/crm/contacts/server";
import { crmOpportunities } from "@/features/crm/opportunities/server";
import { crmCustomFields } from "@/features/crm/custom-fields/server";
import { crmTasks } from "@/features/crm/tasks/server";
import { crmAudit } from "@/features/crm/audit/server";
import { crmSmartLists } from "@/features/crm/smart-lists/server";
import { crmImports } from "@/features/crm/import/server";
import * as features from "./handlers/features";
import * as customValues from "./handlers/custom-values";
import * as reports from "./handlers/reports";
import * as auditLogs from "./handlers/audit-log";
import * as privateIntegrations from "./handlers/private-integrations";
import * as mcp from "./handlers/mcp";
import * as billing from "./handlers/billing";
import * as agencyBilling from "./handlers/agency-billing";
import * as sites from "./handlers/sites";
import * as textAi from "./handlers/text-ai";
import * as templates from "./handlers/templates";
import * as siteDomains from "./handlers/site-domains";
import * as siteTemplates from "./handlers/sites-templates";
import * as siteAi from "./handlers/sites-ai";
import * as portal from "./handlers/portal";
import { workflows } from "@/features/workflows/server";
import { mailboxes } from "@/features/mailboxes/server";
import * as media from "./handlers/media";
import * as widgets from "./handlers/widgets";
import { getToken as getTokenFromHandler } from "./handlers/realtime";
import {
  createAttachmentUpload as createWidgetAttachmentUpload,
  getAttachmentUrl,
  getConfig,
  getRealtimeToken,
  getThread,
  requestHuman,
  sendMessage,
  submitLead,
  start,
} from "./handlers/widget";
import { getSettings, updateSettings } from "./handlers/widget-settings";
import * as workspace from "./handlers/workspace";
import * as users from "./handlers/users";
import * as agencies from "./handlers/agencies";
import * as roles from "./handlers/roles";
import * as platform from "./handlers/platform";
import * as tenant from "./handlers/tenant";
import * as tracking from "./handlers/tracking";
import * as externalApi from "./handlers/external-api";
import {
  base,
  ownerProcedure,
  requireCapability,
  resolveCurrentAgency,
  verifiedProcedure,
} from "./procedures";
import { gateWrites, gateWritesDeep } from "./capability-gates";
import { marketing } from "./handlers/marketing";

const getCurrentOwner = ownerProcedure.owner.getCurrent.handler(
  async ({ context }) => {
    const workspace = await getWorkspace(context.workspaceId);
    if (!workspace) {
      throw new WorkspaceRequiredError();
    }
    const agency = await resolveCurrentAgency(
      context.user.id,
      context.headers,
      context.tenantSession,
    );
    return {
      owner: {
        id: context.user.id,
        name: context.member.name,
        email: context.user.email,
        avatarUrl: resolveAvatarUrl(context.member),
      },
      workspace,
      role: context.member.role,
      capabilities: [...context.capabilities],
      isSuperadmin: context.isSuperadmin,
      agency: agency ? { id: agency.id, name: agency.name } : null,
      impersonating: context.impersonating,
    };
  },
);

/** The Worker claims stay unchanged; the token is simply gated on capability. */
const getToken = requireCapability(getTokenFromHandler, "conversations.manage");

const createWorkspace = verifiedProcedure.workspace.create.handler(
  async ({ context, input }) => {
    const { workspace } = await createWorkspaceWithOwner({
      userId: context.user.id,
      workspaceName: input.name,
      ownerName: context.user.name,
      avatarUrl: context.user.image,
    });
    return workspace;
  },
);

export const router = base.router({
  owner: { getCurrent: getCurrentOwner },
  workspace: {
    create: createWorkspace,
    get: workspace.get,
    update: requireCapability(workspace.update, "settings.manage"),
  },
  widgets: gateWrites(
    {
      list: widgets.list,
      create: widgets.create,
      rename: widgets.rename,
      delete: widgets.remove,
    },
    "settings.manage",
  ),
  widgetSettings: gateWrites(
    {
      get: getSettings,
      update: updateSettings,
      createAvatarUpload,
      confirmAvatarUpload,
      removeAvatar,
    },
    "settings.manage",
  ),
  widget: {
    getConfig,
    getAttachmentUrl,
    createAttachmentUpload: createWidgetAttachmentUpload,
    start,
    getThread,
    sendMessage,
    submitLead,
    requestHuman,
    getRealtimeToken,
  },
  calendarWidgets: gateWrites(
    {
      list: calendarWidgets.list,
      create: calendarWidgets.create,
      get: calendarWidgets.get,
      update: calendarWidgets.update,
      rename: calendarWidgets.rename,
      delete: calendarWidgets.remove,
    },
    "settings.manage",
  ),
  calendarWidget: {
    getConfig: calendarWidget.getConfig,
    listTypes: calendarWidget.listTypes,
    getAvailability: calendarWidget.getAvailability,
    book: calendarWidget.book,
  },
  channels: gateWrites(
    {
      list: channels.list,
      connect: channels.connect,
      setEnabled: channels.setEnabled,
      disconnect: channels.disconnect,
      createAttachmentUpload: channels.createAttachmentUpload,
    },
    "integrations.manage",
  ),
  mailboxes: gateWrites(
    {
      list: mailboxes.list,
      getSignatures: mailboxes.getSignatures,
      saveSignatures: mailboxes.saveSignatures,
      connectImap: mailboxes.connectImap,
      connectSmtp: mailboxes.connectSmtp,
      connectResend: mailboxes.connectResend,
      folders: mailboxes.folders,
      update: mailboxes.update,
      setDefault: mailboxes.setDefault,
      disconnect: mailboxes.disconnect,
      remove: mailboxes.remove,
      campaignPlan: mailboxes.campaignPlan,
      campaignProgress: mailboxes.campaignProgress,
    },
    "integrations.manage",
    // Reads the classifier doesn't know by name. Folder lists stay gated:
    // they show a mailbox's own labels.
    ["campaignPlan", "campaignProgress"],
  ),
  inbox: gateWrites(
    {
      list: inbox.list,
      get: inbox.get,
      reply: inbox.reply,
      comment: inbox.comment,
      takeOver: inbox.takeOver,
      handBack: inbox.handBack,
      close: inbox.close,
      markRead: inbox.markRead,
    },
    "conversations.manage",
  ),
  notifications: gateWrites(
    {
      list: requireCapability(notifications.list, "conversations.manage"),
      unreadCount: requireCapability(
        notifications.unreadCount,
        "conversations.manage",
      ),
      markRead: notifications.markRead,
      markAllRead: notifications.markAllRead,
    },
    "conversations.manage",
  ),
  dashboard: {
    getLayout: dashboard.getLayout,
    updateLayout: requireCapability(dashboard.updateLayout, "settings.manage"),
    getPersonalLayouts: dashboard.getPersonalLayouts,
    updatePersonalLayouts: dashboard.updatePersonalLayouts,
    getWidgetActivity: dashboard.getWidgetActivity,
    createReport: dashboard.createReport,
    getReport: dashboard.getReport,
    getAdMetrics: dashboard.getAdMetrics,
  },
  knowledge: gateWrites(
    {
      get: knowledge.get,
      updateSettings: knowledge.updateSettings,
      getSource: knowledge.getSource,
      createUpload: knowledge.createUpload,
      createText: knowledge.createText,
      createLink: knowledge.createLink,
      refreshLink: knowledge.refreshLink,
      updateText: knowledge.updateText,
      deleteSource: knowledge.deleteSource,
      abandonUpload: knowledge.abandonUpload,
      listChunks: knowledge.listChunks,
    },
    "settings.manage",
  ),
  knowledgeParity: gateWrites(knowledgeParity, "settings.manage"),
  realtime: { getToken },
  demo: {
    create: demo.create,
    sealEvents: demo.sealEvents,
  },
  agentConfig: gateWrites(
    {
      get: agentConfig.get,
      update: agentConfig.update,
      remove: agentConfig.remove,
      testConnection: agentConfig.testConnection,
      listModels: agentConfig.listModels,
      getModels: agentConfig.getModels,
      disconnectOpenAI: agentConfig.disconnectOpenAI,
    },
    "settings.manage",
  ),
  voiceAi: gateWrites(
    {
      get: voiceAi.get,
      update: voiceAi.update,
      listVoices: voiceAi.listVoices,
      listModels: voiceAi.listModels,
      audition: voiceAi.audition,
      listCalls: voiceAi.listCalls,
      getCall: voiceAi.getCall,
      listPhoneNumbers: voiceAi.listPhoneNumbers,
      buyPhoneNumber: voiceAi.buyPhoneNumber,
      startWebCall: voiceAi.startWebCall,
      endWebCall: voiceAi.endWebCall,
      webCallTurn: voiceAi.webCallTurn,
      startOutboundCall: voiceAi.startOutboundCall,
    },
    "settings.manage",
  ),
  calendarConnection: gateWrites(
    {
      getStatus: calendarConnection.getStatus,
      disconnect: calendarConnection.disconnect,
    },
    "settings.manage",
  ),
  booking: {
    listTypes: booking.listTypes,
    getAvailability: booking.getAvailability,
    book: booking.book,
    publicListTypes: booking.publicListTypes,
    publicGetAvailability: booking.publicGetAvailability,
    publicBook: booking.publicBook,
    lookup: booking.lookup,
    selfServiceAvailability: booking.selfServiceAvailability,
    reschedule: booking.reschedule,
    cancel: booking.cancel,
  },
  workspaceCalendars: gateWrites(
    {
      list: workspaceCalendars.list,
      discover: workspaceCalendars.discover,
      connections: workspaceCalendars.connections,
      connectIcs: workspaceCalendars.connectIcs,
      connectIcloud: workspaceCalendars.connectIcloud,
      disconnectConnection: workspaceCalendars.disconnectConnection,
      add: workspaceCalendars.add,
      update: workspaceCalendars.update,
      remove: workspaceCalendars.remove,
    },
    "settings.manage",
  ),
  appointments: gateWrites(
    {
      listTypes: appointments.listTypes,
      createType: appointments.createType,
      createAppointment: appointments.createAppointment,
      updateType: appointments.updateType,
      archiveType: appointments.archiveType,
      getSettings: appointments.getSettings,
      updateSettings: appointments.updateSettings,
      listAppointments: appointments.listAppointments,
      getAppointment: appointments.getAppointment,
      cancelAppointment: appointments.cancelAppointment,
      getManageLink: appointments.getManageLink,
      listBlocks: appointments.listBlocks,
      createBlock: appointments.createBlock,
      deleteBlock: appointments.deleteBlock,
    },
    "settings.manage",
  ),
  crm: gateWrites(
    {
      getSettings: crm.getSettings,
      updateSettings: crm.updateSettings,
      listCompanies: crm.listCompanies,
      createCompany: crm.createCompany,
      updateCompany: crm.updateCompany,
      deleteCompany: crm.deleteCompany,
      listContacts: crm.listContacts,
      getContact: crmConversations.getContact,
      createContact: crm.createContact,
      updateContact: crm.updateContact,
      setContactDnd: crm.setContactDnd,
      deleteContact: crm.deleteContact,
      restoreContact: crm.restoreContact,
      listContactConversations: crmConversations.listContactConversations,
      getLinkedConversation: crmConversations.getLinkedConversation,
      linkConversation: crmConversations.linkConversation,
      replyChannels: crmConversations.replyChannels,
      startEmailConversation: crmConversations.startEmailConversation,
      unlinkConversation: crmConversations.unlinkConversation,
      createContactFromConversation:
        crmConversations.createContactFromConversation,
      mergeContacts: crm.mergeContacts,
      previewBulkMessage: crmBulk.previewBulkMessage,
      sendBulkMessage: crmBulk.sendBulkMessage,
      enrollContactsInWorkflow: crmBulk.enrollContactsInWorkflow,
      setContactsCompany: crmBulk.setContactsCompany,
      createOpportunitiesForContacts: crmBulk.createOpportunitiesForContacts,
      createContactImageUpload: crm.createContactImageUpload,
      confirmContactImageUpload: crm.confirmContactImageUpload,
      listOpportunities: crm.listOpportunities,
      listDashboardOpportunities: crm.listDashboardOpportunities,
      createOpportunity: crm.createOpportunity,
      updateOpportunity: crm.updateOpportunity,
      deleteOpportunity: crm.deleteOpportunity,
      listPipelines: crmOpportunities.listPipelines,
      createPipeline: crmOpportunities.createPipeline,
      updatePipeline: crmOpportunities.updatePipeline,
      deletePipeline: crmOpportunities.deletePipeline,
      reorderPipelines: crmOpportunities.reorderPipelines,
      listOpportunitySmartLists: crmOpportunities.listOpportunitySmartLists,
      createOpportunitySmartList: crmOpportunities.createOpportunitySmartList,
      updateOpportunitySmartList: crmOpportunities.updateOpportunitySmartList,
      deleteOpportunitySmartList: crmOpportunities.deleteOpportunitySmartList,
      listPipelinePermissions: crmOpportunities.listPipelinePermissions,
      updatePipelinePermissions: crmOpportunities.updatePipelinePermissions,
      listBulkJobs: crmOpportunities.listBulkJobs,
      getBulkJob: crmOpportunities.getBulkJob,
      createBulkJob: crmOpportunities.createBulkJob,
      getForecast: crmOpportunities.getForecast,
      updateRiskSettings: crmOpportunities.updateRiskSettings,
      listTags: crmTags.listTags,
      createTag: crmTags.createTag,
      updateTag: crmTags.updateTag,
      deleteTag: crmTags.deleteTag,
      setContactTags: crmTags.setContactTags,
      listCustomFields: crmCustomFields.listCustomFields,
      createCustomField: crmCustomFields.createCustomField,
      updateCustomField: crmCustomFields.updateCustomField,
      archiveCustomField: crmCustomFields.archiveCustomField,
      deleteCustomField: crmCustomFields.deleteCustomField,
      setContactCustomValues: crmCustomFields.setContactCustomValues,
      listTasks: crmTasks.listTasks,
      getTask: crmTasks.getTask,
      createTask: crmTasks.createTask,
      updateTask: crmTasks.updateTask,
      setTaskDone: crmTasks.setTaskDone,
      setTaskColumn: crmTasks.setTaskColumn,
      deleteTask: crmTasks.deleteTask,
      listTaskBoards: crmTasks.listTaskBoards,
      createTaskBoard: crmTasks.createTaskBoard,
      renameTaskBoard: crmTasks.renameTaskBoard,
      deleteTaskBoard: crmTasks.deleteTaskBoard,
      createTaskColumn: crmTasks.createTaskColumn,
      renameTaskColumn: crmTasks.renameTaskColumn,
      deleteTaskColumn: crmTasks.deleteTaskColumn,
      reorderTaskColumns: crmTasks.reorderTaskColumns,
      listTaskActivities: crmTasks.listTaskActivities,
      createTaskComment: crmTasks.createTaskComment,
      sendTaskMessage: crmTasks.sendTaskMessage,
      listContactNotes: crmNotes.listContactNotes,
      createNote: crmNotes.createNote,
      updateNote: crmNotes.updateNote,
      deleteNote: crmNotes.deleteNote,
      listAuditEvents: crmAudit.listAuditEvents,
      listSmartLists: crmSmartLists.listSmartLists,
      createSmartList: crmSmartLists.createSmartList,
      updateSmartList: crmSmartLists.updateSmartList,
      duplicateSmartList: crmSmartLists.duplicateSmartList,
      reorderSmartLists: crmSmartLists.reorderSmartLists,
      deleteSmartList: crmSmartLists.deleteSmartList,
      listImportRuns: crmImports.listImportRuns,
      getImportRun: crmImports.getImportRun,
      startImportRun: crmImports.startImportRun,
      completeImportRun: crmImports.completeImportRun,
    },
    "settings.manage",
  ),
  features: gateWrites(
    {
      get: features.get,
      update: features.update,
      updateSocialIntegration: features.updateSocialIntegration,
      getPolicy: features.getPolicy,
      updatePolicy: features.updatePolicy,
      updatePolicyBatch: features.updatePolicyBatch,
      previewPolicyChanges: features.previewPolicyChanges,
      changePolicy: features.changePolicy,
    },
    "features.manage",
  ),
  customValues: gateWrites(
    {
      list: customValues.list,
      create: customValues.create,
      update: customValues.update,
      delete: customValues.remove,
      createFolder: customValues.createFolder,
      renameFolder: customValues.renameFolder,
      deleteFolder: customValues.deleteFolder,
    },
    "settings.manage",
  ),
  reports: gateWrites(
    {
      list: reports.list,
      get: reports.get,
      create: reports.create,
      update: reports.update,
      delete: reports.remove,
      duplicate: reports.duplicate,
      data: requireCapability(reports.data, "reports.view"),
    },
    "settings.manage",
    ["data"],
  ),
  auditLogs: gateWrites(
    {
      list: auditLogs.list,
      getSettings: auditLogs.getSettings,
      updateSettings: auditLogs.updateSettings,
    },
    "settings.manage",
  ),
  billing: gateWrites(
    {
      getStatus: billing.getStatus,
      createCheckout: billing.createCheckout,
      createPortal: billing.createPortal,
    },
    "billing.manage",
  ),
  agencyBilling,
  externalApi: {
    profile: externalApi.profile,
    features: externalApi.features,
  },
  externalTracking: gateWrites(
    {
      get: tracking.get,
      update: tracking.update,
    },
    "settings.manage",
  ),
  privateIntegrations: gateWrites(
    {
      scopes: privateIntegrations.scopes,
      list: privateIntegrations.list,
      create: privateIntegrations.create,
      revoke: privateIntegrations.revoke,
    },
    "integrations.manage",
  ),
  mcp: gateWrites(
    {
      scopes: mcp.scopes,
      list: mcp.list,
      create: mcp.create,
      revoke: mcp.revoke,
    },
    "integrations.manage",
  ),
  users: gateWrites(
    {
      list: users.list,
      invite: users.invite,
      updateRole: users.updateRole,
      remove: users.remove,
      acceptInvitation: users.acceptInvitation,
      updateProfile: users.updateProfile,
    },
    "users.manage",
    ["acceptInvitation", "updateProfile"],
  ),
  agency: gateWrites(
    {
      list: agencies.list,
      get: agencies.get,
      listWorkspaces: agencies.listWorkspaces,
      createWorkspace: agencies.createWorkspace,
      select: agencies.select,
      listMembers: agencies.listMembers,
      inviteMember: agencies.inviteMember,
      updateMemberRole: agencies.updateMemberRole,
      removeMember: agencies.removeMember,
    },
    "agency.manage",
    ["createWorkspace"],
  ),
  roles,
  platform: gateWrites(platform, "platform.manage"),
  tenant,
  textAi: { improve: textAi.improve },
  templates: { list: templates.list, get: templates.get },
  sites: gateWrites(
    {
      list: sites.list,
      get: sites.get,
      create: sites.create,
      update: sites.update,
      remove: sites.remove,
      duplicate: sites.duplicate,
      move: sites.move,
      publish: sites.publish,
      versions: sites.versions,
      rotateSubmitToken: sites.rotateSubmitToken,
      listFolders: sites.listFolders,
      createFolder: sites.createFolder,
      deleteFolder: sites.deleteFolder,
      listSubmissions: sites.listSubmissions,
      getSubmission: sites.getSubmission,
      analytics: sites.analytics,
      recordPageView: sites.recordPageView,
      submit: sites.submit,
      domainList: siteDomains.domainList,
      domainCreate: siteDomains.domainCreate,
      domainVerify: siteDomains.domainVerify,
      domainRemove: siteDomains.domainRemove,
      listTemplates: siteTemplates.listTemplates,
      createTemplate: siteTemplates.createTemplate,
      removeTemplate: siteTemplates.removeTemplate,
      getAiUsage: siteAi.getAiUsage,
      aiGenerateSection: siteAi.aiGenerateSection,
      aiRewrite: siteAi.aiRewrite,
      aiSeo: siteAi.aiSeo,
      aiTranslate: siteAi.aiTranslate,
    },
    "settings.manage",
    ["submit", "recordPageView"],
  ),
  workflows: gateWrites(
    {
      transitionAppointment: workflows.transitionAppointment,
      presence: workflows.presence,
      presenceLeft: workflows.presenceLeft,
      globalSettingsGet: workflows.globalSettingsGet,
      globalSettingsUpdate: workflows.globalSettingsUpdate,
      overview: workflows.overview,
      list: workflows.list,
      get: workflows.get,
      create: workflows.create,
      update: workflows.update,
      remove: workflows.remove,
      publish: workflows.publish,
      unpublish: workflows.unpublish,
      approve: workflows.approve,
      submitForReview: workflows.submitForReview,
      restoreFromTrash: workflows.restoreFromTrash,
      versions: workflows.versions,
      history: workflows.history,
      restore: workflows.restore,
      listFolders: workflows.listFolders,
      createFolder: workflows.createFolder,
      deleteFolder: workflows.deleteFolder,
      templates: workflows.templates,
      createFromTemplate: workflows.createFromTemplate,
      aiDraft: workflows.aiDraft,
      aiEdit: workflows.aiEdit,
      sendTestEmail: workflows.sendTestEmail,
      test: workflows.test,
      testStep: workflows.testStep,
      enrollments: workflows.enrollments,
      runStatus: workflows.runStatus,
      stepStats: workflows.stepStats,
      logs: workflows.logs,
      runFailure: workflows.runFailure,
      retryRun: workflows.retryRun,
      stopRun: workflows.stopRun,
    },
    "settings.manage",
    [
      "transitionAppointment",
      "runFailure",
      "create",
      "createFromTemplate",
      "update",
      "remove",
    ],
  ),
  portal: gateWrites(
    {
      invites: portal.invites,
      createInvite: portal.createInvite,
      revokeInvite: portal.revokeInvite,
      files: portal.files,
      createFileUpload: portal.createFileUpload,
      confirmFileUpload: portal.confirmFileUpload,
      deleteFile: portal.deleteFile,
      updateSettings: portal.updateSettings,
      me: portal.me,
      overview: portal.overview,
      clientFiles: portal.clientFiles,
      clientAppointments: portal.clientAppointments,
      claim: portal.claim,
    },
    "settings.manage",
    ["me", "overview", "clientFiles", "clientAppointments", "claim"],
  ),
  media: gateWrites(
    {
      listFolders: media.listFolders,
      folderPath: media.folderPath,
      createFolder: media.createFolder,
      renameFolder: media.renameFolder,
      moveFolder: media.moveFolder,
      trashFolder: media.trashFolder,
      list: media.list,
      get: media.get,
      createUpload: media.createUpload,
      confirmUpload: media.confirmUpload,
      update: media.update,
      replace: media.replace,
      moveFile: media.moveFile,
      getLink: media.getLink,
      revokeLink: media.revokeLink,
      downloadUrl: media.downloadUrl,
      importUrl: media.importUrl,
      trashFile: media.trashFile,
      restoreItem: media.restoreItem,
      deleteTrashItem: media.deleteTrashItem,
      trashList: media.trashList,
      emptyTrash: media.emptyTrash,
      bulkMove: media.bulkMove,
      bulkTrash: media.bulkTrash,
      storageUsage: media.storageUsage,
      driveStatus: media.driveStatus,
      driveList: media.driveList,
      driveImport: media.driveImport,
      driveDisconnect: media.driveDisconnect,
    },
    "settings.manage",
  ),
  mediaPublic: { get: media.publicGet },
  marketing: gateWritesDeep(marketing, "settings.manage"),
});
