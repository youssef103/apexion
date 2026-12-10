import { error } from "@orpc/contract";
import * as z from "zod";
import { conversationStateSchema } from "./schemas/conversation.ts";
import { bookingAvailabilitySchema } from "./schemas/appointments.ts";
import { featureFlagSchema, locationFeatureSchema } from "./schemas/features.ts";
import { MAILBOX_CONNECTION_FAILURES } from "./schemas/mailboxes.ts";

export const UnauthorizedError = error("UNAUTHORIZED", {
  message: "Sign in to continue.",
});
export const EmailNotVerifiedError = error("EMAIL_NOT_VERIFIED", {
  message: "Verify your email to continue.",
});
export const WorkspaceRequiredError = error("WORKSPACE_REQUIRED", {
  message: "Name your business to continue.",
});
export const ForbiddenError = error("FORBIDDEN", {
  message: "You don't have permission to do that.",
});
export const BillingAlreadySubscribedError = error(
  "BILLING_ALREADY_SUBSCRIBED",
  { message: "This workspace already has a subscription." },
);
export const AvatarRejectedError = error("AVATAR_REJECTED", {
  message: "That image couldn't be used.",
});
export const VisitorUnauthorizedError = error("VISITOR_UNAUTHORIZED", {
  message: "Your chat session has expired.",
});
export const DomainNotAllowedError = error("DOMAIN_NOT_ALLOWED", {
  message: "The widget isn't allowed on this website.",
});
export const ConversationNotFoundError = error("NOT_FOUND", {
  message: "This conversation doesn't exist.",
});
export const ConversationConflictError = error("CONFLICT", {
  message: "This conversation changed. Refresh to see its current state.",
  data: z.object({ state: conversationStateSchema }),
});
/** The visitor never left contact details, so there's nothing to turn into a contact. */
export const ConversationContactMissingError = error("PRECONDITION_FAILED", {
  message: "This conversation has no contact details.",
});
export const SourceNotFoundError = error("NOT_FOUND", {
  message: "This source doesn't exist.",
});
/** The workspace already has the maximum number of knowledge bases. */
export const KnowledgeBaseLimitError = error("KNOWLEDGE_BASE_LIMIT", {
  message: "You've reached the limit for knowledge bases.",
});
/** A document type the workspace's knowledge settings have turned off. */
export const SourceTypeDisabledError = error("SOURCE_TYPE_DISABLED", {
  message: "That file type is turned off in the knowledge settings.",
  data: z.object({ type: z.string() }),
});
/** A file larger than the workspace's knowledge file-size limit. */
export const SourceTooLargeError = error("SOURCE_TOO_LARGE", {
  message: "This file is over the knowledge base's file size limit.",
  data: z.object({ maxBytes: z.number().int() }),
});
export const WidgetNotFoundError = error("NOT_FOUND", {
  message: "This widget doesn't exist.",
});
export const CalendarWidgetNotFoundError = error("NOT_FOUND", {
  message: "This calendar widget doesn't exist.",
});
export const WorkspaceCalendarNotFoundError = error("NOT_FOUND", {
  message: "This calendar isn't in your workspace.",
});
/** A calendar link or an Apple account couldn't be connected; `reason` says why. */
export const CALENDAR_CONNECTION_FAILURES = [
  "link_invalid",
  "link_unreachable",
  "apple_rejected",
  "apple_unreachable",
] as const;
export const CalendarConnectionFailedError = error(
  "CALENDAR_CONNECTION_FAILED",
  {
    message: "That calendar couldn't be connected.",
    data: z.object({ reason: z.enum(CALENDAR_CONNECTION_FAILURES) }),
  },
);
/** The calendar still has upcoming appointments; move or cancel them first. */
export const CalendarHasAppointmentsError = error("CALENDAR_HAS_APPOINTMENTS", {
  message: "This calendar has upcoming appointments.",
  data: z.object({ count: z.number().int() }),
});
export const CalendarCannotBookError = error("CALENDAR_CANNOT_BOOK", {
  message: "This calendar can't take bookings. Pick one you own.",
});
export const LastWidgetError = error("LAST_WIDGET", {
  message: "Keep at least one widget. Rename it instead of removing it.",
});
export const NoConversationError = error("NOT_FOUND", {
  message: "There's no conversation to follow yet.",
});

// ---------------------------------------------------------------------------
// Appointments and booking

export const AppointmentNotFoundError = error("NOT_FOUND", {
  message: "This appointment doesn't exist.",
});
export const AppointmentTypeNotFoundError = error("NOT_FOUND", {
  message: "This appointment type doesn't exist.",
});
/**
 * The slot was booked in the meantime. Carries refreshed availability so the
 * widget can offer alternatives without another round-trip.
 */
export const SlotUnavailableError = error("SLOT_UNAVAILABLE", {
  message: "That time was just taken. Pick another.",
  data: bookingAvailabilitySchema.optional(),
});
export const CalendarNotConnectedError = error("CALENDAR_NOT_CONNECTED", {
  message: "Connect Google Calendar to take bookings.",
});
/** The appointment has an operation in flight; retry shortly. */
export const BookingConflictError = error("BOOKING_CONFLICT", {
  message: "The booking is changing right now. Try again shortly.",
});
/** A self-service link whose token doesn't match any appointment anymore. */
export const SelfServiceTokenInvalidError = error("BOOKING_ACCESS_INVALID", {
  message: "This link is no longer valid.",
});

// ---------------------------------------------------------------------------
// Workspace features

/** The workspace has this feature switched off in its Features page. */
export const FeatureDisabledError = error("FEATURE_DISABLED", {
  message: "This feature is switched off for your workspace.",
  data: z.object({ flag: locationFeatureSchema }),
});

export const signedInErrors = {
  [UnauthorizedError.code]: UnauthorizedError,
  [EmailNotVerifiedError.code]: EmailNotVerifiedError,
};

export const ownerErrors = {
  ...signedInErrors,
  [WorkspaceRequiredError.code]: WorkspaceRequiredError,
  [ForbiddenError.code]: ForbiddenError,
};

export const avatarErrors = {
  ...ownerErrors,
  [AvatarRejectedError.code]: AvatarRejectedError,
};

export const visitorErrors = {
  [VisitorUnauthorizedError.code]: VisitorUnauthorizedError,
  [DomainNotAllowedError.code]: DomainNotAllowedError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

/** The conversation's mailbox was disconnected, so it can't be replied to. */
export const ConversationReadOnlyError = error("CONVERSATION_READ_ONLY", {
  message:
    "This conversation's mailbox is disconnected, so it's read-only. Reconnect the mailbox to reply.",
});

export const conversationErrors = {
  ...ownerErrors,
  [ConversationNotFoundError.code]: ConversationNotFoundError,
  [ConversationConflictError.code]: ConversationConflictError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

/**
 * The conversation's contact has Do Not Disturb on for this channel. `field`
 * is the switch to turn off (all channels, email or SMS) to reply here.
 */
export const ContactDndBlockedError = error("CONTACT_DND_BLOCKED", {
  message:
    "This contact has Do Not Disturb on for this channel. Turn it off on the contact to reply here.",
  data: z.object({
    field: z.enum(["dnd", "dndEmail", "dndSms"]),
    channel: z.string(),
  }),
});

/** Email can't start: no connected default mailbox, or the contact has no address. */
export const EmailConversationUnavailableError = error("PRECONDITION_FAILED", {
  message:
    "A new email can't be started: connect a default mailbox and give the contact an email address.",
  data: z.object({ reason: z.enum(["no_mailbox", "no_address"]) }),
});

export const conversationReplyErrors = {
  ...conversationErrors,
  [ConversationReadOnlyError.code]: ConversationReadOnlyError,
  [ContactDndBlockedError.code]: ContactDndBlockedError,
};

export const sourceErrors = {
  ...ownerErrors,
  [SourceNotFoundError.code]: SourceNotFoundError,
  [KnowledgeBaseLimitError.code]: KnowledgeBaseLimitError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const createUploadErrors = {
  ...ownerErrors,
  [SourceTypeDisabledError.code]: SourceTypeDisabledError,
  [SourceTooLargeError.code]: SourceTooLargeError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

/** The messaging provider refused the credentials the owner pasted. */
export const ChannelRejectedError = error("UNPROCESSABLE_CONTENT", {
  message: "The provider rejected those credentials.",
  data: z.object({
    channel: z.string(),
    reason: z.enum(["token", "ownership"]),
  }),
});
/** Turning a channel on or off needs a connected account first. */
export const ChannelNotConnectedError = error("PRECONDITION_FAILED", {
  message: "Connect this channel before turning it on or off.",
});

/** The mailbox id isn't one of this workspace's mailboxes. */
export const MailboxNotFoundError = error("NOT_FOUND", {
  message: "This mailbox isn't in your workspace.",
});
/** A mailbox couldn't be connected; `reason` says why. */
export const MailboxConnectionFailedError = error("MAILBOX_CONNECTION_FAILED", {
  message: "That mailbox couldn't be connected.",
  data: z.object({ reason: z.enum(MAILBOX_CONNECTION_FAILURES) }),
});
/** The mailbox is disconnected or needs reconnecting, so it can't do that. */
export const MailboxUnavailableError = error("PRECONDITION_FAILED", {
  message: "Reconnect this mailbox first.",
});

export const MailboxSignaturesConflictError = error("CONFLICT", {
  message: "Signatures changed in another session. Reload them before saving.",
});

export const LocationFeaturePolicyConflictError = error("CONFLICT", {
  message: "The location or its feature settings changed. Refresh before trying again.",
});

/** Turning on an integration this server has no keys for. */
export const LocationFeatureNotConfiguredError = error("BAD_REQUEST", {
  message: "This integration isn't set up on the server yet, so it can't be turned on.",
  data: z.object({ features: z.array(locationFeatureSchema) }),
});

export const mailboxErrors = {
  ...ownerErrors,
  [MailboxNotFoundError.code]: MailboxNotFoundError,
  [MailboxConnectionFailedError.code]: MailboxConnectionFailedError,
  [MailboxUnavailableError.code]: MailboxUnavailableError,
  [MailboxSignaturesConflictError.code]: MailboxSignaturesConflictError,
};

export const channelErrors = {
  ...ownerErrors,
  [ChannelRejectedError.code]: ChannelRejectedError,
  [ChannelNotConnectedError.code]: ChannelNotConnectedError,
};

export const appointmentTypeErrors = {
  ...ownerErrors,
  [CalendarCannotBookError.code]: CalendarCannotBookError,
  [AppointmentTypeNotFoundError.code]: AppointmentTypeNotFoundError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const appointmentErrors = {
  ...appointmentTypeErrors,
  [AppointmentNotFoundError.code]: AppointmentNotFoundError,
};

/**
 * The owner's cancel may lose a race with an operation in flight (an
 * unsettled booking owns the appointment); the conflict is retryable.
 */
export const ownerCancelAppointmentErrors = {
  ...appointmentErrors,
  [BookingConflictError.code]: BookingConflictError,
};

export const bookingVisitorErrors = {
  ...visitorErrors,
  [AppointmentTypeNotFoundError.code]: AppointmentTypeNotFoundError,
  [CalendarNotConnectedError.code]: CalendarNotConnectedError,
  [BookingConflictError.code]: BookingConflictError,
};

export const bookingErrors = {
  ...bookingVisitorErrors,
  [SlotUnavailableError.code]: SlotUnavailableError,
};

export const selfServiceErrors = {
  [SelfServiceTokenInvalidError.code]: SelfServiceTokenInvalidError,
  [BookingConflictError.code]: BookingConflictError,
};

/** The self-service availability lookup adds the type- and calendar- failures. */
export const selfServiceAvailabilityErrors = {
  ...selfServiceErrors,
  [AppointmentTypeNotFoundError.code]: AppointmentTypeNotFoundError,
  [CalendarNotConnectedError.code]: CalendarNotConnectedError,
};

export const selfServiceRescheduleErrors = {
  ...selfServiceErrors,
  [CalendarNotConnectedError.code]: CalendarNotConnectedError,
  [SlotUnavailableError.code]: SlotUnavailableError,
};

// ---------------------------------------------------------------------------
// CRM

export const CrmCompanyNotFoundError = error("NOT_FOUND", {
  message: "This company doesn't exist.",
});
export const CrmContactNotFoundError = error("NOT_FOUND", {
  message: "This contact doesn't exist.",
});
export const CrmOpportunityNotFoundError = error("NOT_FOUND", {
  message: "This opportunity doesn't exist.",
});
export const CrmStageNotFoundError = error("NOT_FOUND", {
  message: "This stage doesn't exist.",
});
export const CrmTagExistsError = error("CRM_TAG_EXISTS", {
  message: "A tag with this name already exists.",
});
export const CrmTagNotFoundError = error("NOT_FOUND", {
  message: "This tag doesn't exist.",
});
export const CrmCustomFieldNotFoundError = error("NOT_FOUND", {
  message: "This custom field doesn't exist.",
});
export const CrmTaskNotFoundError = error("NOT_FOUND", {
  message: "This task doesn't exist.",
});
export const CrmTaskBoardNotFoundError = error("NOT_FOUND", {
  message: "This task board doesn't exist.",
});
export const CrmTaskBoardLastError = error("CONFLICT", {
  message: "This is the last task board. Keep at least one.",
});
export const CrmTaskColumnLastError = error("CONFLICT", {
  message: "A task board needs at least one column.",
});
export const CrmNoteNotFoundError = error("NOT_FOUND", {
  message: "This note doesn't exist.",
});
export const CrmSmartListNotFoundError = error("NOT_FOUND", {
  message: "This smart list doesn't exist.",
});
export const CrmImportRunNotFoundError = error("NOT_FOUND", {
  message: "This import run doesn't exist.",
});
export const CrmMergeInvalidError = error("CRM_MERGE_INVALID", {
  message: "This merge isn't possible with the selected contacts.",
});
/** The company still has contacts or opportunities attached to it. */
export const CrmCompanyInUseError = error("CRM_COMPANY_IN_USE", {
  message:
    "This company still has contacts or opportunities. Move or delete them first.",
  data: z.object({
    contactCount: z.number().int(),
    opportunityCount: z.number().int(),
  }),
});
/** The pipeline stage still has opportunities in it. */
export const CrmStageInUseError = error("CRM_STAGE_IN_USE", {
  message: "This stage still has opportunities in it. Move them first.",
  data: z.object({ opportunityCount: z.number().int() }),
});

export const crmStageErrors = {
  ...ownerErrors,
  // updateSettings' stage rewrite can reject unknown or foreign stage ids.
  [CrmStageNotFoundError.code]: CrmStageNotFoundError,
  [CrmStageInUseError.code]: CrmStageInUseError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const crmCompanyErrors = {
  ...ownerErrors,
  [CrmCompanyNotFoundError.code]: CrmCompanyNotFoundError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const crmCompanyDeleteErrors = {
  ...crmCompanyErrors,
  [CrmCompanyInUseError.code]: CrmCompanyInUseError,
};

/** Contacts may reference a company, so company lookups can fail too. */
export const crmContactErrors = {
  ...crmCompanyErrors,
  [CrmContactNotFoundError.code]: CrmContactNotFoundError,
};
/** Opportunities may reference companies, contacts, stages and conversations, so those lookups can fail too. All of these surface as the NOT_FOUND code. */
export const crmOpportunityErrors = {
  ...crmContactErrors,
  [CrmOpportunityNotFoundError.code]: CrmOpportunityNotFoundError,
};

/**
 * The CRM area is gated by the contacts feature flag, so every CRM set
 * carries the feature-disabled failure. Sets that reference other CRM
 * entities spread the set that already declares those lookups' failures.
 */
export const crmTagErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [CrmTagExistsError.code]: CrmTagExistsError,
  [CrmTagNotFoundError.code]: CrmTagNotFoundError,
};

export const crmCustomFieldErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [CrmCustomFieldNotFoundError.code]: CrmCustomFieldNotFoundError,
};

export const crmTaskErrors = {
  ...crmContactErrors,
  [CrmTaskNotFoundError.code]: CrmTaskNotFoundError,
  // Board and column writes can reject removing the last board or column;
  // both surface under the shared CONFLICT code.
  [CrmTaskColumnLastError.code]: CrmTaskColumnLastError,
};

export const crmNoteErrors = {
  ...crmContactErrors,
  [CrmNoteNotFoundError.code]: CrmNoteNotFoundError,
};

export const crmSmartListErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [CrmSmartListNotFoundError.code]: CrmSmartListNotFoundError,
};

/** A CSV import is already running for this workspace; wait for it to finish. */
export const CrmImportActiveError = error("CRM_IMPORT_ACTIVE", {
  message: "An import is already running. Wait for it to finish first.",
});

export const crmImportRunErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [CrmImportRunNotFoundError.code]: CrmImportRunNotFoundError,
  [CrmImportActiveError.code]: CrmImportActiveError,
};

/** A merge whose contacts don't exist, aren't distinct, or can't be merged. */
export const crmMergeErrors = {
  ...crmContactErrors,
  [CrmMergeInvalidError.code]: CrmMergeInvalidError,
};

export const CrmPipelineNotFoundError = error("NOT_FOUND", {
  message: "This pipeline doesn't exist.",
});
export const CrmPipelineInUseError = error("CRM_PIPELINE_IN_USE", {
  message:
    "This pipeline still has opportunities. Move them to another stage first.",
  data: z.object({ opportunityCount: z.number().int() }),
});
export const CrmOpportunitySmartListNotFoundError = error("NOT_FOUND", {
  message: "This saved view doesn't exist.",
});
export const CrmBulkJobNotFoundError = error("NOT_FOUND", {
  message: "This bulk job doesn't exist.",
});

export const crmOpportunityAreaErrors = {
  ...ownerErrors,
  ...crmOpportunityErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [CrmPipelineInUseError.code]: CrmPipelineInUseError,
  [CrmStageInUseError.code]: CrmStageInUseError,
};

// ---------------------------------------------------------------------------
// Workspace features

/**
 * Guard procedures throw this when the workspace has the area switched off.
 * Visitor-facing sets carry the single entry (not `featureDisabledErrors`,
 * which spreads `ownerErrors` and would demand auth).
 */
export const featureDisabledErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

// ---------------------------------------------------------------------------
// Sites

export const SiteNotFoundError = error("NOT_FOUND", {
  message: "This item doesn't exist.",
});
export const SiteFolderNotFoundError = error("NOT_FOUND", {
  message: "This folder doesn't exist.",
});
/** A save/publish raced a newer write; the caller must reload and retry. */
export const SiteVersionConflictError = error("SITE_VERSION_CONFLICT", {
  message: "This item changed in another tab. Reload and try again.",
});
export const SiteSlugExistsError = error("SITE_SLUG_EXISTS", {
  message: "Something in this area already uses that address.",
});
export const SiteKindMismatchError = error("SITE_KIND_MISMATCH", {
  message: "This item doesn't belong to this area.",
});
/** A public submission token is invalid, revoked, or for the wrong object. */
export const SiteSubmitTokenInvalidError = error("SITE_SUBMIT_INVALID", {
  message: "This form link is no longer valid.",
});
export const SiteSubmissionInvalidError = error("SITE_SUBMISSION_INVALID", {
  message: "Check the answers and try again.",
});
/** Public endpoints are limited per client IP + endpoint (in-process). */
export const SiteRateLimitedError = error("SITE_RATE_LIMITED", {
  message: "Too many requests. Try again shortly.",
  data: z.object({ retryAfterSeconds: z.number().int() }),
});
export const SiteFeatureOffError = error("FEATURE_DISABLED", {
  message: "This feature is switched off for this workspace.",
  data: z.object({ flag: featureFlagSchema }),
});

export const siteErrors = {
  [SiteNotFoundError.code]: SiteNotFoundError,
  [SiteVersionConflictError.code]: SiteVersionConflictError,
  [SiteSlugExistsError.code]: SiteSlugExistsError,
  [SiteKindMismatchError.code]: SiteKindMismatchError,
};

export const siteOwnerErrors = {
  ...ownerErrors,
  ...siteErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const siteFolderErrors = {
  ...siteOwnerErrors,
  [SiteFolderNotFoundError.code]: SiteFolderNotFoundError,
};

/** Public procedures must not inherit owner errors — they demand a session. */
export const sitePublicErrors = {
  [SiteSubmitTokenInvalidError.code]: SiteSubmitTokenInvalidError,
  [SiteSubmissionInvalidError.code]: SiteSubmissionInvalidError,
  [SiteFeatureOffError.code]: SiteFeatureOffError,
  [SiteRateLimitedError.code]: SiteRateLimitedError,
  [SiteNotFoundError.code]: SiteNotFoundError,
};

// ---------------------------------------------------------------------------
// Custom domains and Client Portal

export const SiteDomainNotFoundError = error("NOT_FOUND", {
  message: "This domain isn't connected anymore.",
});
export const SiteDomainExistsError = error("SITE_DOMAIN_EXISTS", {
  message: "This domain is already connected. Remove it first.",
});
export const SiteDomainInvalidError = error("SITE_DOMAIN_INVALID", {
  message: "Enter a valid domain name, like clients.example.com.",
});
export const SiteDomainNotVerifiedError = error("SITE_DOMAIN_NOT_VERIFIED", {
  message: "Add the TXT record shown, then verify this domain.",
});

export const PortalTokenInvalidError = error("PORTAL_TOKEN_INVALID", {
  message: "This invite link is no longer valid.",
});
export const PortalSessionInvalidError = error("PORTAL_SESSION_INVALID", {
  message: "Your portal session has expired. Ask for a new invite link.",
});
export const PortalFileNotFoundError = error("NOT_FOUND", {
  message: "This file doesn't exist.",
});

export const siteDomainErrors = {
  ...ownerErrors,
  [SiteDomainNotFoundError.code]: SiteDomainNotFoundError,
  [SiteDomainExistsError.code]: SiteDomainExistsError,
  [SiteDomainInvalidError.code]: SiteDomainInvalidError,
  [SiteDomainNotVerifiedError.code]: SiteDomainNotVerifiedError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const portalOwnerErrors = {
  ...ownerErrors,
  [SiteNotFoundError.code]: SiteNotFoundError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const portalPublicErrors = {
  [PortalTokenInvalidError.code]: PortalTokenInvalidError,
  [PortalSessionInvalidError.code]: PortalSessionInvalidError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

// ---------------------------------------------------------------------------
// Workflows

export const WorkflowNotFoundError = error("NOT_FOUND", {
  message: "This workflow doesn't exist.",
});
export const WorkflowFolderNotFoundError = error("NOT_FOUND", {
  message: "This folder doesn't exist.",
});
/** A save or publish raced a newer write; reload and retry. */
export const WorkflowVersionConflictError = error("WORKFLOW_VERSION_CONFLICT", {
  message: "This workflow changed in another tab. Reload and try again.",
});
/** A folder still holds workflows and cannot be removed. */
export const WorkflowFolderInUseError = error("WORKFLOW_FOLDER_IN_USE", {
  message: "This folder still has workflows. Move them first.",
});
/** The graph failed structural validation before it could be saved. */
export const WorkflowGraphInvalidError = error("WORKFLOW_GRAPH_INVALID", {
  message: "This workflow needs a trigger and connected steps.",
  data: z.object({ issues: z.array(z.string()) }),
});
export const WorkflowNeedsReviewError = error("WORKFLOW_NEEDS_REVIEW", {
  message: "An owner or admin must approve this workflow before publishing.",
});

export const workflowOwnerErrors = {
  ...ownerErrors,
  [WorkflowNotFoundError.code]: WorkflowNotFoundError,
  [WorkflowVersionConflictError.code]: WorkflowVersionConflictError,
  [WorkflowGraphInvalidError.code]: WorkflowGraphInvalidError,
  [WorkflowNeedsReviewError.code]: WorkflowNeedsReviewError,
  [FeatureDisabledError.code]: FeatureDisabledError,
};

export const workflowFolderErrors = {
  ...workflowOwnerErrors,
  [WorkflowFolderNotFoundError.code]: WorkflowFolderNotFoundError,
  [WorkflowFolderInUseError.code]: WorkflowFolderInUseError,
};

// ---------------------------------------------------------------------------
// Media storage

/** Both media files and folders use this one 404 definition. */
export const MediaNotFoundError = error("NOT_FOUND", {
  message: "This media file or folder doesn't exist.",
});
/** Named aliases for call sites that report a file or a folder specifically. */
export const MediaFileNotFoundError = MediaNotFoundError;
export const MediaFolderNotFoundError = MediaNotFoundError;
export const MediaFolderExistsError = error("MEDIA_FOLDER_EXISTS", {
  message: "A folder with that name already exists here.",
});
export const MediaFolderCycleError = error("MEDIA_FOLDER_CYCLE", {
  message: "A folder can't be moved inside itself.",
});
export const MediaUploadInvalidError = error("MEDIA_UPLOAD_INVALID", {
  message: "The uploaded file didn't match its details. Try again.",
});
/** A URL import that failed validation, DNS checks, download or MIME checks. */
export const MediaImportError = error("MEDIA_IMPORT_INVALID", {
  message: "That URL can't be imported.",
  data: z.object({ reason: z.string().max(200) }),
});
export const MediaShareInvalidError = error("MEDIA_SHARE_INVALID", {
  message: "This link is no longer valid.",
});
export const DriveNotConnectedError = error("MEDIA_DRIVE_NOT_CONNECTED", {
  message: "Connect Google Drive to import files from it.",
});
export const DriveApiDisabledError = error("MEDIA_DRIVE_API_DISABLED", {
  message:
    "Google Drive API is not enabled for this app's Google Cloud project. Enable drive.googleapis.com and try again.",
});

export const mediaOwnerErrors = {
  ...ownerErrors,
  [FeatureDisabledError.code]: FeatureDisabledError,
  [MediaNotFoundError.code]: MediaNotFoundError,
  [MediaUploadInvalidError.code]: MediaUploadInvalidError,
};

export const mediaFolderErrors = {
  ...mediaOwnerErrors,
  [MediaFolderExistsError.code]: MediaFolderExistsError,
  [MediaFolderCycleError.code]: MediaFolderCycleError,
};

export const mediaImportErrors = {
  ...mediaOwnerErrors,
  [MediaImportError.code]: MediaImportError,
  [DriveNotConnectedError.code]: DriveNotConnectedError,
  [DriveApiDisabledError.code]: DriveApiDisabledError,
};

/** Public share links carry no owner errors — they need no session. */
export const mediaPublicErrors = {
  [MediaShareInvalidError.code]: MediaShareInvalidError,
};
