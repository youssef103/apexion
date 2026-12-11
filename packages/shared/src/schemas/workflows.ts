import * as z from "zod";
import { requestedWaitMs, WORKFLOW_MAX_WAIT_MS } from "../workflow-limits.ts";
import {
  configSchemaForKind,
  workflowFieldSpecsForKind,
} from "../workflow-fields.ts";
import {
  conditionConfigSchema,
  fieldByValue,
  operatorsForFieldKind,
  type ConditionSegment,
} from "../workflow-conditions.ts";
import {
  WORKFLOW_ACTION_DEFINITIONS,
  WORKFLOW_NODE_DEFINITIONS,
  WORKFLOW_TRIGGER_DEFINITIONS,
  workflowNodeDefinitionFor,
  type WorkflowExtensionActionKind,
  type WorkflowExtensionTriggerKind,
  type WorkflowNodeDefinition,
} from "../workflow-node-definitions.ts";
import { emailSchema } from "./auth.ts";
export type {
  WorkflowExtensionActionKind,
  WorkflowExtensionTriggerKind,
} from "../workflow-node-definitions.ts";
import { CONTACT_NAME_MAX_LENGTH } from "./conversation.ts";

/** Typed payload of the `leadCaptured` trigger, from the widget lead form. */
export const leadCapturedPayloadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Add your name." })
    .max(CONTACT_NAME_MAX_LENGTH),
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()/.-]{3,19}$/, {
      error: "Enter a valid phone number.",
    })
    .nullable(),
  company: z.string().trim().max(CONTACT_NAME_MAX_LENGTH).nullable(),
  /** The conversation the lead was captured in; null on older payloads. */
  conversationId: z.string().uuid().nullable().default(null),
});
export type LeadCapturedPayload = z.infer<typeof leadCapturedPayloadSchema>;

// ---------------------------------------------------------------------------
// Vocabulary (see CONTEXT.md). A workflow is a versioned graph document: one
// Zod-validated JSONB document per workflow, with a revision fence on writes.

const BASE_WORKFLOW_KINDS = [
  // Triggers that are actually wired from server-side handlers.
  "contactTag",
  "contactCreated",
  "contactChanged",
  "formSubmitted",
  "surveySubmitted",
  "quizSubmitted",
  "appointmentBooked",
  "appointmentStatus",
  "opportunityCreated",
  "opportunityChanged",
  "opportunityStatus",
  "taskAdded",
  "taskReminder",
  "taskCompleted",
  "contactEngagementScore",
  "noteAdded",
  "inboundWebhook",
  "birthdayReminder",
  "customDateReminder",
  "visitorMessage",
  "leadCaptured",
  "triggerLinkClicked",
  "inboundEmail",
  "scheduler",
] as const;

const BASE_WORKFLOW_ACTIONS = [
  // Contact
  "contactCreate",
  "leadContactCreate",
  "leadCompanyCreate",
  "contactFind",
  "contactUpdateField",
  "contactAddTag",
  "contactRemoveTag",
  "contactAssignUser",
  "contactAddNote",
  "contactAddTask",
  "contactDelete",
  "contactMerge",
  // CRM opportunity
  "opportunityCreate",
  "opportunityUpdate",
  "opportunityStatus",
  // Internal
  "ifElse",
  "router",
  "wait",
  "split",
  "goTo",
  "updateCustomValue",
  "formatDate",
  "formatNumber",
  "formatText",
  "formatMath",
  "customCode",
  "drip",
  // Appointments
  "appointmentUpdateStatus",
  "bookingLink",
  "bookingNote",
  // Send data
  "webhook",
  "customWebhook",
  // Conversation AI
  "aiMessage",
  "conversationContinue",
  "conversationEnd",
  "transferBot",
  "bookAppointment",
  // Workflow AI (Neon AI Gateway)
  "aiSummarize",
  "aiIntent",
  "aiTranslate",
  "aiExtract",
  "aiClaudeAction",
] as const;

const baseWorkflowKindSet = new Set<string>(BASE_WORKFLOW_KINDS);
const baseWorkflowActionSet = new Set<string>(BASE_WORKFLOW_ACTIONS);
const extensionTriggerKinds = Object.keys(
  WORKFLOW_TRIGGER_DEFINITIONS,
) as WorkflowExtensionTriggerKind[];
const extensionActionKinds = Object.keys(
  WORKFLOW_ACTION_DEFINITIONS,
) as WorkflowExtensionActionKind[];

export const WORKFLOW_KINDS = [
  ...BASE_WORKFLOW_KINDS,
  ...extensionTriggerKinds.filter((kind) => !baseWorkflowKindSet.has(kind)),
] as const;
export type WorkflowTriggerKind = (typeof WORKFLOW_KINDS)[number];

export const WORKFLOW_ACTIONS = [
  ...BASE_WORKFLOW_ACTIONS,
  ...extensionActionKinds.filter((kind) => !baseWorkflowActionSet.has(kind)),
] as const;

export type WorkflowNodeKind =
  (typeof WORKFLOW_KINDS)[number] | (typeof WORKFLOW_ACTIONS)[number];

export const workflowNodeKindSchema = z.enum([
  ...WORKFLOW_KINDS,
  ...WORKFLOW_ACTIONS,
] as [WorkflowNodeKind, ...WorkflowNodeKind[]]);

export const workflowNodeTypeSchema = z.enum(["trigger", "action"]);
export type WorkflowNodeType = z.infer<typeof workflowNodeTypeSchema>;

// A single graph node. `config` is validated again by the per-kind editor.
export const WORKFLOW_NODE_SHAPES = [
  "rounded",
  "pill",
  "circle",
  "diamond",
] as const;
export type WorkflowNodeShape = (typeof WORKFLOW_NODE_SHAPES)[number];

export const WORKFLOW_STEP_TIMEOUT = {
  defaultMs: 45_000,
  minimumMs: 1_000,
  maximumMs: 60_000,
} as const;

export const WORKFLOW_LOG_DURATION_MAX_MS = 900_000;

export const workflowNodeSchema = z
  .object({
    id: z.string().uuid(),
    type: workflowNodeTypeSchema,
    kind: workflowNodeKindSchema,
    name: z.string().trim().min(1).max(160),
    position: z
      .object({ x: z.number().finite(), y: z.number().finite() })
      .strict()
      .default({ x: 0, y: 0 }),
    config: z.record(z.string(), z.unknown()).default({}),
    /** Canvas shape of the step; absent means `rounded`. */
    shape: z.enum(WORKFLOW_NODE_SHAPES).optional(),
    /** Action execution timeout in milliseconds; absent keeps the 45-second default. */
    timeoutMs: z
      .number()
      .int()
      .min(WORKFLOW_STEP_TIMEOUT.minimumMs)
      .max(WORKFLOW_STEP_TIMEOUT.maximumMs)
      .optional(),
    /** Optional step accent color as a 6-digit hex value. */
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.type === "trigger" && node.timeoutMs !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["timeoutMs"],
        message: "Trigger nodes cannot set an execution timeout.",
      });
    }
    const result = configSchemaForKind(node.kind).safeParse(node.config);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["config"],
        message: `Invalid configuration for ${node.kind}.`,
      });
    }
  });
export type WorkflowNode = z.infer<typeof workflowNodeSchema>;

export const workflowEdgeHandleSchema = z.enum(["out", "branch", "none"]);
export type WorkflowEdgeHandle = z.infer<typeof workflowEdgeHandleSchema>;

export const workflowEdgeSchema = z
  .object({
    id: z.string().uuid(),
    source: z.string().uuid(),
    target: z.string().uuid(),
    sourceHandle: workflowEdgeHandleSchema.default("out"),
    label: z.string().max(60).default(""),
  })
  .strict();
/** How every arrow on the canvas is drawn; `auto` keeps each handle's default. */
export const WORKFLOW_ARROW_STYLES = [
  "auto",
  "curved",
  "straight",
  "step",
] as const;
export type WorkflowArrowStyle = (typeof WORKFLOW_ARROW_STYLES)[number];
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>;

// Global workflow settings, mirrored from the GHL Settings tab.
export const workflowSettingsSchema = z
  .object({
    allowReentry: z.boolean().default(true),
    allowMultipleOpportunities: z.boolean().default(true),
    stopOnResponse: z.boolean().default(false),
    timezone: z.string().max(80).default("Account timezone"),
    specificTime: z.boolean().default(false),
    fromName: z.string().max(120).default(""),
    fromEmail: z.string().max(200).default(""),
    emailNotification: z.boolean().default(false),
    autoSave: z.boolean().default(false),
    paused: z.boolean().default(false),
    workflowAi: z.boolean().default(true),
  })
  .strict();
export type WorkflowSettings = z.infer<typeof workflowSettingsSchema>;

export const WORKFLOW_DOCUMENT_VERSION = 1;

export const workflowNoteSchema = z
  .object({
    nodeId: z.string(),
    body: z.string().max(5000),
    createdAt: z.string(),
  })
  .strict();

export const stickyNoteSchema = z
  .object({
    id: z.string(),
    color: z.string().max(30),
    text: z.string().max(1000),
    position: z
      .object({ x: z.number().finite(), y: z.number().finite() })
      .strict(),
  })
  .strict();

/** A labeled, highlighted area on the canvas. Positions are flow coordinates. */
export const workflowGroupSchema = z
  .object({
    id: z.string().min(1).max(80),
    label: z.string().max(80),
    color: z.string().max(30),
    position: z
      .object({ x: z.number().finite(), y: z.number().finite() })
      .strict(),
    size: z
      .object({
        width: z.number().finite().min(120).max(4000),
        height: z.number().finite().min(80).max(4000),
      })
      .strict(),
  })
  .strict();
export type WorkflowGroup = z.infer<typeof workflowGroupSchema>;

export const workflowNotesSchema = z
  .object({
    workflowNote: z.string().max(5000).default(""),
    actionNotes: z.array(workflowNoteSchema).max(300).default([]),
  })
  .strict()
  .default({ workflowNote: "", actionNotes: [] });

/** The one validation point for every stored workflow document. */
export const workflowDocumentSchema = z
  .object({
    kind: z.literal("workflow"),
    version: z.literal(1),
    nodes: z.array(workflowNodeSchema).max(300),
    edges: z.array(workflowEdgeSchema).max(600),
    settings: workflowSettingsSchema,
    notes: workflowNotesSchema,
    stickyNotes: z.array(stickyNoteSchema).max(100).default([]),
    groups: z.array(workflowGroupSchema).max(50).default([]),
    arrowStyle: z.enum(WORKFLOW_ARROW_STYLES).default("auto"),
  })
  .strict();
export type WorkflowDocument = z.infer<typeof workflowDocumentSchema>;

export function emptyWorkflowDocument(): WorkflowDocument {
  return {
    kind: "workflow",
    version: WORKFLOW_DOCUMENT_VERSION,
    nodes: [],
    edges: [],
    settings: workflowSettingsSchema.parse({}),
    notes: workflowNotesSchema.parse({}),
    stickyNotes: [],
    groups: [],
    arrowStyle: "curved",
  };
}

export function workflowNameToSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base || "workflow";
}

// ---------------------------------------------------------------------------
// Catalogs rendered by the Add panels. `functional` marks a curated action
// that actually executes; every other entry is rendered but visibly deferred.

export type WorkflowCatalogItem = {
  /** Deferred library entries use kinds that aren't in the stored union yet. */
  kind: string;
  label: string;
  category: string;
  /** Two tabs of the Add panel: trigger/action list vs. the Apps tab. */
  type: WorkflowNodeType;
  functional: boolean;
  description?: string;
};

function catalogItemFromDefinition(
  kind: string,
  definition: WorkflowNodeDefinition,
): WorkflowCatalogItem {
  return {
    kind,
    label: definition.label,
    category: definition.category,
    type: definition.type,
    functional: true,
    description: definition.description,
  };
}

function applyNodeDefinitions(
  items: readonly WorkflowCatalogItem[],
  type: WorkflowNodeType,
): WorkflowCatalogItem[] {
  const seen = new Set(items.map(({ kind }) => kind));
  const mapped = items.map((item) => {
    const definition = workflowNodeDefinitionFor(item.kind);
    return definition?.type === type
      ? catalogItemFromDefinition(item.kind, definition)
      : item;
  });
  const additions = Object.entries(WORKFLOW_NODE_DEFINITIONS)
    .filter(([kind, definition]) => definition.type === type && !seen.has(kind))
    .map(([kind, definition]) => catalogItemFromDefinition(kind, definition));
  return [...mapped, ...additions];
}

const trigger = (
  kind: WorkflowNodeKind,
  label: string,
  category: string,
  description: string,
): WorkflowCatalogItem => ({
  kind,
  label,
  category,
  type: "trigger",
  functional: true,
  description,
});

/**
 * A trigger kind that stays in the schema (saved documents may hold it) but
 * that no event source dispatches yet, so the picker lists it as planned.
 */
const unavailableTrigger = (
  kind: WorkflowNodeKind,
  label: string,
  category: string,
): WorkflowCatalogItem => ({
  kind,
  label,
  category,
  type: "trigger",
  functional: false,
  description: "Planned for a later release.",
});

const deferredTrigger = (
  label: string,
  category: string,
): WorkflowCatalogItem => ({
  kind: `planned:${category}:${label}`,
  label,
  category,
  type: "trigger",
  functional: false,
  description: "Planned for a later release.",
});

/** The full GHL trigger library, grouped. Only curated triggers are enabled. */
const BASE_WORKFLOW_TRIGGERS: readonly WorkflowCatalogItem[] = [
  trigger(
    "visitorMessage",
    "Chat message received",
    "Events",
    "Runs when a visitor sends a chat message through a widget.",
  ),
  trigger(
    "leadCaptured",
    "Lead captured",
    "Events",
    "Runs when a visitor submits their contact details from the widget.",
  ),
  // Contact
  trigger(
    "contactChanged",
    "Contact changed",
    "Contact",
    "Runs when a contact's details change.",
  ),
  trigger(
    "contactCreated",
    "Contact created",
    "Contact",
    "Runs when a contact is created.",
  ),
  deferredTrigger("Contact DND", "Contact"),
  trigger(
    "contactTag",
    "Contact tag",
    "Contact",
    "Runs when a tag is added or removed.",
  ),
  unavailableTrigger("customDateReminder", "Custom date reminder", "Contact"),
  trigger(
    "noteAdded",
    "Note added",
    "Contact",
    "Runs when a note is added to a contact.",
  ),
  deferredTrigger("Note changed", "Contact"),
  trigger("taskAdded", "Task added", "Contact", "Runs when a task is added."),
  unavailableTrigger("taskReminder", "Task reminder", "Contact"),
  trigger(
    "taskCompleted",
    "Task completed",
    "Contact",
    "Runs when a task is marked done.",
  ),
  // Events
  trigger(
    "inboundWebhook",
    "Inbound webhook",
    "Events",
    "Runs when a webhook calls the workflow URL.",
  ),
  trigger(
    "triggerLinkClicked",
    "Trigger link clicked",
    "Events",
    "Runs when a trigger link click is recorded.",
  ),
  ...[
    "Call details",
    "Email events",
    "Customer replied",
    "Conversation AI trigger",
    "Custom trigger",
    "Facebook lead form submitted",
    "TikTok form submitted",
    "Video tracking",
    "Number validation",
    "Messaging error - SMS",
    "LinkedIn lead form submitted",
    "Funnel/website pageview",
    "External tracking event",
    "Prospect generated",
    "Click to WhatsApp ads",
    "User replied",
    "AI studio form submitted",
    "New review received",
    "Video testimonial received",
  ].map((label) => deferredTrigger(label, "Events")),
  trigger(
    "formSubmitted",
    "Form submitted",
    "Events",
    "Runs when a form is submitted.",
  ),
  trigger(
    "surveySubmitted",
    "Survey submitted",
    "Events",
    "Runs when a survey is submitted.",
  ),
  trigger(
    "quizSubmitted",
    "Quiz submitted",
    "Events",
    "Runs when a quiz is submitted.",
  ),
  // Appointments
  trigger(
    "appointmentStatus",
    "Appointment status",
    "Appointments",
    "Runs when an appointment status changes.",
  ),
  trigger(
    "appointmentBooked",
    "Customer booked appointment",
    "Appointments",
    "Runs when a customer books an appointment.",
  ),
  trigger(
    "voiceCallEnded",
    "Voice call ended",
    "Voice AI",
    "Runs when an AI voice call ends.",
  ),
  ...["Service booking", "Rental booking"].map((label) =>
    deferredTrigger(label, "Appointments"),
  ),
  // Opportunities
  trigger(
    "opportunityStatus",
    "Opportunity status changed",
    "Opportunities",
    "Runs when opportunity status changes.",
  ),
  trigger(
    "opportunityCreated",
    "Opportunity created",
    "Opportunities",
    "Runs when an opportunity is created.",
  ),
  trigger(
    "opportunityChanged",
    "Opportunity changed",
    "Opportunities",
    "Runs when an opportunity changes.",
  ),
  ...["Pipeline stage changed", "Stale opportunities"].map((label) =>
    deferredTrigger(label, "Opportunities"),
  ),
  // Affiliate
  ...[
    "Affiliate created",
    "New affiliate sales",
    "Affiliate enrolled in campaign",
    "Lead created",
  ].map((label) => deferredTrigger(label, "Affiliate")),
  // Courses
  ...[
    "Category started",
    "Category completed",
    "Lesson started",
    "Lesson completed",
    "New signup",
    "Offer access granted",
    "Offer access removed",
    "Product access granted",
    "Product access removed",
    "Product started",
    "Product completed",
  ].map((label) => deferredTrigger(label, "Courses")),
  // Payments
  ...[
    "Invoice",
    "Payment received",
    "Order form submission",
    "Order submitted",
    "Documents & contracts",
    "Estimates",
    "Subscription",
    "Refund",
    "Coupon code redeemed",
    "Coupon code expired",
    "Coupon code applied",
    "Coupon redemption limit reached",
  ].map((label) => deferredTrigger(label, "Payments")),
  // Ecommerce stores
  ...[
    "Shopify abandoned cart",
    "Shopify order placed",
    "Shopify order fulfilled",
    "Order fulfilled",
    "Product review submitted",
    "Abandoned checkout",
    "Add products to cart",
    "Product viewed",
  ].map((label) => deferredTrigger(label, "Ecommerce stores")),
  // IVR
  deferredTrigger("Start IVR trigger", "IVR"),
  // Facebook/Instagram events
  ...[
    "Facebook - Comment(s) on a post",
    "Instagram - Comment(s) on a post",
  ].map((label) => deferredTrigger(label, "Facebook/Instagram events")),
  // Communities
  ...[
    "Private channel access granted",
    "Private channel access revoked",
    "Group access granted",
    "Community group member leaderboard level changed",
    "Group access revoked",
    "Group post created",
    "Requested to join group",
    "Group joining request rejected",
    "Member registered for group event",
    "Group comment created",
  ].map((label) => deferredTrigger(label, "Communities")),
  // Certificates
  ...["Certificates issued", "Badges issued"].map((label) =>
    deferredTrigger(label, "Certificates"),
  ),
  // Communication
  ...[
    "TikTok - comment(s) on a video",
    "Transcript generated",
    "Conversations SLA",
  ].map((label) => deferredTrigger(label, "Communication")),
  // Client portal
  ...[
    "User login (client portal / memberships)",
    "Client portal file uploaded",
    "User signup (client portal / memberships)",
  ].map((label) => deferredTrigger(label, "Client portal")),
  // Associations
  deferredTrigger("Association created", "Associations"),
  // Social planner
  deferredTrigger("Social planner posts", "Social planner"),
  // Events management
  ...["Event registration", "Event checked in"].map((label) =>
    deferredTrigger(label, "Events management"),
  ),
  // Google ads
  deferredTrigger("Google lead form submitted", "Google ads"),
  // Google sheets
  ...[
    "New spreadsheet row",
    "New spreadsheet",
    "New worksheet (Polling 5 Mins)",
  ].map((label) => deferredTrigger(label, "Google sheets")),
  // Slack
  ...[
    "New mention",
    "User invited to channel",
    "New direct message",
    "New message posted to channel",
    "New reaction added (Instant)",
  ].map((label) => deferredTrigger(label, "Slack")),
  // Asana triggers (4)
  deferredTrigger("Task created", "Asana"),
  deferredTrigger("Task completed", "Asana"),
  deferredTrigger("Task updated", "Asana"),
  deferredTrigger("Task due", "Asana"),
  // ClickUp triggers (4)
  deferredTrigger("Task created", "ClickUp"),
  deferredTrigger("Task updated", "ClickUp"),
  deferredTrigger("Task closed", "ClickUp"),
  deferredTrigger("Task status changed", "ClickUp"),
  // Google Contacts triggers (2)
  deferredTrigger("Contact created", "Google Contacts"),
  deferredTrigger("Contact updated", "Google Contacts"),
  // Google Forms triggers (1)
  deferredTrigger("New form response", "Google Forms"),
  // Notion triggers (3)
  deferredTrigger("Page created", "Notion"),
  deferredTrigger("Database item added", "Notion"),
  deferredTrigger("Database item updated", "Notion"),
];

export const WORKFLOW_TRIGGERS: readonly WorkflowCatalogItem[] =
  applyNodeDefinitions(BASE_WORKFLOW_TRIGGERS, "trigger");

const action = (
  kind: WorkflowNodeKind,
  label: string,
  category: string,
  description: string,
): WorkflowCatalogItem => ({
  kind,
  label,
  category,
  type: "action",
  functional: true,
  description,
});

const deferred = (
  kind: string,
  label: string,
  category: string,
): WorkflowCatalogItem => ({
  kind,
  label,
  category,
  type: "action",
  functional: false,
  description: "Planned for a later release.",
});

/** The curated functional actions plus the full deferred GHL library. */
const BASE_WORKFLOW_ACTIONS_CATALOG: readonly WorkflowCatalogItem[] = [
  // Contact (18)
  action(
    "contactCreate",
    "Create contact",
    "Contact",
    "Creates a CRM contact.",
  ),
  action(
    "leadContactCreate",
    "Create contact from lead",
    "Contact",
    "Creates a CRM contact from the captured lead details.",
  ),
  action("contactFind", "Find contact", "Contact", "Finds a CRM contact."),
  action(
    "contactUpdateField",
    "Update contact field",
    "Contact",
    "Updates a field on a contact.",
  ),
  action(
    "contactAddTag",
    "Add contact tag",
    "Contact",
    "Adds a tag to a contact.",
  ),
  action(
    "contactRemoveTag",
    "Remove contact tag",
    "Contact",
    "Removes a tag from a contact.",
  ),
  action(
    "contactAssignUser",
    "Assign to user",
    "Contact",
    "Assigns the owner to a contact.",
  ),
  deferred(
    "planned:Contact:Remove assigned user",
    "Remove assigned user",
    "Contact",
  ),
  deferred(
    "planned:Contact:Enable/disable DND",
    "Enable/disable DND",
    "Contact",
  ),
  action(
    "contactAddNote",
    "Add to notes",
    "Contact",
    "Adds a note to a contact.",
  ),
  deferred("planned:Contact:Copy contact", "Copy contact", "Contact"),
  action(
    "contactDelete",
    "Delete contact",
    "Contact",
    "Deletes a CRM contact.",
  ),
  deferred(
    "planned:Contact:Remove contact followers",
    "Remove contact followers",
    "Contact",
  ),
  deferred("planned:Contact:Edit conversation", "Edit conversation", "Contact"),
  action("contactAddTask", "Add task", "Contact", "Adds a task to a contact."),
  deferred(
    "planned:Contact:Modify contact engagement score",
    "Modify contact engagement score",
    "Contact",
  ),
  deferred(
    "planned:Contact:Add contact followers",
    "Add contact followers",
    "Contact",
  ),
  action(
    "contactMerge",
    "Merge contact",
    "Contact",
    "Merges duplicate contacts.",
  ),
  deferred(
    "planned:Contact:Email verification",
    "Email verification",
    "Contact",
  ),
  // Custom objects (3)
  deferred(
    "planned:Custom objects:Create Associated Record for Contact",
    "Create Associated Record for Contact",
    "Custom objects",
  ),
  deferred(
    "planned:Custom objects:Update Associated Record for Contact",
    "Update Associated Record for Contact",
    "Custom objects",
  ),
  deferred(
    "planned:Custom objects:Clear fields of Associated Record for Contact",
    "Clear fields of Associated Record for Contact",
    "Custom objects",
  ),
  // Communication (32)
  action(
    "sendEmail",
    "Send email",
    "Communication",
    "Sends an email from one of the workspace's connected mailboxes.",
  ),
  deferred("planned:Communication:Call", "Call", "Communication"),
  deferred("planned:Communication:Voicemail", "Voicemail", "Communication"),
  deferred("planned:Communication:Messenger", "Messenger", "Communication"),
  deferred(
    "planned:Communication:Instagram DM",
    "Instagram DM",
    "Communication",
  ),
  deferred(
    "planned:Communication:Manual action to SMS",
    "Manual action to SMS",
    "Communication",
  ),
  deferred(
    "planned:Communication:Manual action to call",
    "Manual action to call",
    "Communication",
  ),
  deferred(
    "planned:Communication:GMB messaging",
    "GMB messaging",
    "Communication",
  ),
  deferred(
    "planned:Communication:Send internal notification",
    "Send internal notification",
    "Communication",
  ),
  deferred(
    "planned:Communication:Send review request",
    "Send review request",
    "Communication",
  ),
  deferred(
    "planned:Communication:Conversation AI",
    "Conversation AI",
    "Communication",
  ),
  deferred(
    "planned:Communication:Facebook interactive messenger",
    "Facebook interactive messenger",
    "Communication",
  ),
  deferred(
    "planned:Communication:Instagram interactive messenger",
    "Instagram interactive messenger",
    "Communication",
  ),
  deferred(
    "planned:Communication:Reply in comments",
    "Reply in comments",
    "Communication",
  ),
  deferred(
    "planned:Communication:Appointment booking conversation AI bot",
    "Appointment booking conversation AI bot",
    "Communication",
  ),
  deferred(
    "planned:Communication:Send live chat message",
    "Send live chat message",
    "Communication",
  ),
  deferred(
    "planned:Communication:Log external call",
    "Log external call",
    "Communication",
  ),
  deferred(
    "planned:Communication:Whatsapp: customer service window check",
    "Whatsapp: customer service window check",
    "Communication",
  ),
  action(
    "bookAppointment",
    "Book appointment",
    "Communication",
    "Offers appointment booking.",
  ),
  deferred(
    "planned:Communication:Update conversation AI bot and status",
    "Update conversation AI bot and status",
    "Communication",
  ),
  deferred(
    "planned:Communication:Whatsapp: send flows",
    "Whatsapp: send flows",
    "Communication",
  ),
  deferred(
    "planned:Communication:WhatsApp media",
    "WhatsApp media",
    "Communication",
  ),
  deferred(
    "planned:Communication:WhatsApp interactive messages",
    "WhatsApp interactive messages",
    "Communication",
  ),
  deferred(
    "planned:Communication:TikTok interactive messenger",
    "TikTok interactive messenger",
    "Communication",
  ),
  deferred(
    "planned:Communication:Send opt-in message",
    "Send opt-in message",
    "Communication",
  ),
  deferred(
    "planned:Communication:Add internal comments",
    "Add internal comments",
    "Communication",
  ),
  deferred("planned:Communication:Send RCS", "Send RCS", "Communication"),
  deferred(
    "planned:Communication:RCS interactive message",
    "RCS interactive message",
    "Communication",
  ),
  deferred(
    "planned:Communication:Live chat interactive messenger",
    "Live chat interactive messenger",
    "Communication",
  ),
  deferred(
    "planned:Communication:Show WhatsApp typing indicator",
    "Show WhatsApp typing indicator",
    "Communication",
  ),
  // Slack (6)
  deferred("planned:Slack:Send Message", "Send Message", "Slack"),
  deferred(
    "planned:Slack:Invite user to channel",
    "Invite user to channel",
    "Slack",
  ),
  deferred(
    "planned:Slack:Find channel by name",
    "Find channel by name",
    "Slack",
  ),
  deferred("planned:Slack:Find user by email", "Find user by email", "Slack"),
  deferred("planned:Slack:Update message", "Update message", "Slack"),
  deferred("planned:Slack:Create channel", "Create channel", "Slack"),
  // Send data (2)
  action("webhook", "Webhook", "Send data", "Sends a webhook request."),
  action(
    "customWebhook",
    "Custom webhook",
    "Send data",
    "Sends a custom webhook request.",
  ),
  // Google Sheets (11)
  deferred(
    "planned:Google Sheets:Create spreadsheet row",
    "Create spreadsheet row",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Create multiple spreadsheet row(s)",
    "Create multiple spreadsheet row(s)",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Lookup spreadsheet row",
    "Lookup spreadsheet row",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Lookup multiple spreadsheet row(s)",
    "Lookup multiple spreadsheet row(s)",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Update specific spreadsheet row",
    "Update specific spreadsheet row",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Update multiple spreadsheet row(s)",
    "Update multiple spreadsheet row(s)",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Update spreadsheet row using lookup",
    "Update spreadsheet row using lookup",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Clear specific spreadsheet row",
    "Clear specific spreadsheet row",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Clear spreadsheet row using lookup",
    "Clear spreadsheet row using lookup",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Format spreadsheet row(s)",
    "Format spreadsheet row(s)",
    "Google Sheets",
  ),
  deferred(
    "planned:Google Sheets:Remove spreadsheet row(s)",
    "Remove spreadsheet row(s)",
    "Google Sheets",
  ),
  // Internal (18)
  action("ifElse", "If / else", "Internal", "Branches on conditions."),
  action("router", "Router", "Internal", "Routes to a named branch."),
  deferred("planned:Internal:Loop", "Loop", "Internal"),
  action("wait", "Wait", "Internal", "Holds for a period of time."),
  deferred("planned:Internal:Goal event", "Goal event", "Internal"),
  action("split", "Split", "Internal", "Splits into parallel paths."),
  action(
    "updateCustomValue",
    "Update custom value",
    "Internal",
    "Updates a custom field value.",
  ),
  action("goTo", "Go to", "Internal", "Jumps to another step."),
  action(
    "formatDate",
    "Date/time formatter",
    "Internal",
    "Formats a date value.",
  ),
  action(
    "formatNumber",
    "Number formatter",
    "Internal",
    "Formats a number value.",
  ),
  action(
    "formatMath",
    "Math operation",
    "Internal",
    "Runs a numeric operation.",
  ),
  deferred(
    "planned:Internal:Set event start date",
    "Set event start date",
    "Internal",
  ),
  deferred("planned:Internal:Add to workflow", "Add to workflow", "Internal"),
  deferred(
    "planned:Internal:Remove from workflow",
    "Remove from workflow",
    "Internal",
  ),
  deferred("planned:Internal:Array formatter", "Array formatter", "Internal"),
  action("drip", "Drip", "Internal", "Sends a timed sequence."),
  action("formatText", "Text formatter", "Internal", "Formats a text value."),
  action("customCode", "Custom code", "Internal", "Runs a small script."),
  // Workflow AI (1)
  deferred("planned:Workflow AI:AI Agent", "AI Agent", "Workflow AI"),
  // External AI models (2)
  deferred(
    "planned:External AI models:GPT powered by OpenAI",
    "GPT powered by OpenAI",
    "External AI models",
  ),
  deferred(
    "planned:External AI models:AI image generation",
    "AI image generation",
    "External AI models",
  ),
  // Eliza (2)
  deferred(
    "planned:Eliza:Eliza AI appointment booking",
    "Eliza AI appointment booking",
    "Eliza",
  ),
  deferred(
    "planned:Eliza:Send to Eliza agent platform",
    "Send to Eliza agent platform",
    "Eliza",
  ),
  // Appointments (3)
  action(
    "appointmentUpdateStatus",
    "Update appointment status",
    "Appointments",
    "Sets an appointment status.",
  ),
  action(
    "bookingLink",
    "Generate one time booking link",
    "Appointments",
    "Creates a booking link.",
  ),
  action(
    "bookingNote",
    "Create appointment / booking note",
    "Appointments",
    "Adds a note to a booking.",
  ),
  // Opportunity (14)
  action(
    "opportunityStatus",
    "Create/update opportunity",
    "Opportunity",
    "Sets the status of an opportunity.",
  ),
  deferred(
    "planned:Opportunity:Remove opportunity",
    "Remove opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Remove owner from opportunity",
    "Remove owner from opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Find opportunity",
    "Find opportunity",
    "Opportunity",
  ),
  action(
    "opportunityCreate",
    "Create opportunity",
    "Opportunity",
    "Creates an opportunity.",
  ),
  action(
    "opportunityUpdate",
    "Update opportunity",
    "Opportunity",
    "Updates an opportunity.",
  ),
  deferred(
    "planned:Opportunity:Remove follower(s) from opportunity",
    "Remove follower(s) from opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Add follower(s) to opportunity",
    "Add follower(s) to opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Add owner to opportunity",
    "Add owner to opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Associate record(s) to opportunity",
    "Associate record(s) to opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Remove associated record(s) of an opportunity from workflow",
    "Remove associated record(s) of an opportunity from workflow",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Create associated records of an opportunity",
    "Create associated records of an opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Update associated records of an opportunity",
    "Update associated records of an opportunity",
    "Opportunity",
  ),
  deferred(
    "planned:Opportunity:Add associated record(s) of an opportunity to workflow",
    "Add associated record(s) of an opportunity to workflow",
    "Opportunity",
  ),
  // Payments (6)
  deferred(
    "planned:Payments:Stripe one time charge",
    "Stripe one time charge",
    "Payments",
  ),
  deferred("planned:Payments:Send estimate", "Send estimate", "Payments"),
  deferred(
    "planned:Payments:Send documents & contracts",
    "Send documents & contracts",
    "Payments",
  ),
  deferred("planned:Payments:Send invoice", "Send invoice", "Payments"),
  deferred(
    "planned:Payments:Send recurring invoice",
    "Send recurring invoice",
    "Payments",
  ),
  deferred("planned:Payments:Update inventory", "Update inventory", "Payments"),
  // Marketing (6)
  deferred(
    "planned:Marketing:Add to Google Analytics",
    "Add to Google Analytics",
    "Marketing",
  ),
  deferred(
    "planned:Marketing:Add to Google Ads",
    "Add to Google Ads",
    "Marketing",
  ),
  deferred(
    "planned:Marketing:Facebook - Add to custom audience",
    "Facebook - Add to custom audience",
    "Marketing",
  ),
  deferred(
    "planned:Marketing:Facebook - Remove from custom audience",
    "Facebook - Remove from custom audience",
    "Marketing",
  ),
  deferred(
    "planned:Marketing:Meta conversion API",
    "Meta conversion API",
    "Marketing",
  ),
  deferred(
    "planned:Marketing:Generate marketing audit report",
    "Generate marketing audit report",
    "Marketing",
  ),
  // Affiliate (6)
  deferred(
    "planned:Affiliate:Add to affiliate manager",
    "Add to affiliate manager",
    "Affiliate",
  ),
  deferred(
    "planned:Affiliate:Update affiliate",
    "Update affiliate",
    "Affiliate",
  ),
  deferred(
    "planned:Affiliate:Add to affiliate campaign",
    "Add to affiliate campaign",
    "Affiliate",
  ),
  deferred(
    "planned:Affiliate:Remove from affiliate campaign",
    "Remove from affiliate campaign",
    "Affiliate",
  ),
  deferred(
    "planned:Affiliate:Add leads under an affiliate",
    "Add leads under an affiliate",
    "Affiliate",
  ),
  deferred(
    "planned:Affiliate:Add manual sales for an affiliate",
    "Add manual sales for an affiliate",
    "Affiliate",
  ),
  // Membership (4)
  deferred(
    "planned:Membership:Course grant offer",
    "Course grant offer",
    "Membership",
  ),
  deferred(
    "planned:Membership:Course revoke offer",
    "Course revoke offer",
    "Membership",
  ),
  deferred(
    "planned:Membership:Revoke course access",
    "Revoke course access",
    "Membership",
  ),
  deferred(
    "planned:Membership:Grant course access",
    "Grant course access",
    "Membership",
  ),
  // IVR (5)
  deferred("planned:IVR:Gather input on call", "Gather input on call", "IVR"),
  deferred("planned:IVR:SAY OR PLAY MESSAGE", "SAY OR PLAY MESSAGE", "IVR"),
  deferred("planned:IVR:Connect to call", "Connect to call", "IVR"),
  deferred("planned:IVR:End call", "End call", "IVR"),
  deferred("planned:IVR:Record voicemail", "Record voicemail", "IVR"),
  // Certificates (2)
  deferred(
    "planned:Certificates:Issue certificate",
    "Issue certificate",
    "Certificates",
  ),
  deferred("planned:Certificates:Issue badge", "Issue badge", "Certificates"),
  // Agent Studio (2)
  deferred(
    "planned:Agent Studio:Invoke flow agents",
    "Invoke flow agents",
    "Agent Studio",
  ),
  deferred(
    "planned:Agent Studio:Invoke managed agents",
    "Invoke managed agents",
    "Agent Studio",
  ),
  // AI Actions (11)
  deferred(
    "planned:AI Actions:AI decision maker",
    "AI decision maker",
    "AI Actions",
  ),
  action(
    "aiSummarize",
    "AI summarize",
    "AI Actions",
    "Summarizes text with AI.",
  ),
  action(
    "aiIntent",
    "AI intent detection",
    "AI Actions",
    "Detects intent with AI.",
  ),
  action(
    "aiTranslate",
    "AI translate",
    "AI Actions",
    "Translates text with AI.",
  ),
  action(
    "aiExtract",
    "AI extract data",
    "AI Actions",
    "Extracts structured data with AI.",
  ),
  deferred(
    "planned:AI Actions:AI email parser",
    "AI email parser",
    "AI Actions",
  ),
  deferred(
    "planned:AI Actions:AI analyze image",
    "AI analyze image",
    "AI Actions",
  ),
  action(
    "aiClaudeAction",
    "Claude action",
    "AI Actions",
    "Runs a Claude prompt.",
  ),
  deferred(
    "planned:AI Actions:AI video generation",
    "AI video generation",
    "AI Actions",
  ),
  deferred(
    "planned:AI Actions:AI analyze video",
    "AI analyze video",
    "AI Actions",
  ),
  deferred("planned:AI Actions:Gemini action", "Gemini action", "AI Actions"),
  // Associations (3)
  deferred(
    "planned:Associations:Add associated records to workflow",
    "Add associated records to workflow",
    "Associations",
  ),
  deferred(
    "planned:Associations:Remove associated records from workflow",
    "Remove associated records from workflow",
    "Associations",
  ),
  deferred(
    "planned:Associations:Associate records with Contact",
    "Associate records with Contact",
    "Associations",
  ),
  // Communities (6)
  deferred(
    "planned:Communities:Grant private channel access",
    "Grant private channel access",
    "Communities",
  ),
  deferred(
    "planned:Communities:Revoke private channel access",
    "Revoke private channel access",
    "Communities",
  ),
  deferred(
    "planned:Communities:Revoke group access",
    "Revoke group access",
    "Communities",
  ),
  deferred(
    "planned:Communities:Smart push notification",
    "Smart push notification",
    "Communities",
  ),
  deferred(
    "planned:Communities:Grant community group leaderboard points",
    "Grant community group leaderboard points",
    "Communities",
  ),
  deferred(
    "planned:Communities:Grant group access",
    "Grant group access",
    "Communities",
  ),
  // Company (4)
  action(
    "leadCompanyCreate",
    "Create company from lead",
    "Company",
    "Creates or finds a CRM company from the captured lead and links the contact.",
  ),
  deferred(
    "planned:Company:Clear associated company fields",
    "Clear associated company fields",
    "Company",
  ),
  deferred(
    "planned:Company:Create and associate company",
    "Create and associate company",
    "Company",
  ),
  deferred(
    "planned:Company:Update associated company",
    "Update associated company",
    "Company",
  ),
  // Conversation AI (9)
  action(
    "conversationContinue",
    "Continue conversation",
    "Conversation AI",
    "Continues a conversation.",
  ),
  action(
    "aiMessage",
    "AI message",
    "Conversation AI",
    "Sends an AI-written message.",
  ),
  action(
    "transferBot",
    "Transfer bot",
    "Conversation AI",
    "Transfers to another bot.",
  ),
  deferred(
    "planned:Conversation AI:AI splitter",
    "AI splitter",
    "Conversation AI",
  ),
  deferred(
    "planned:Conversation AI:Custom message",
    "Custom message",
    "Conversation AI",
  ),
  deferred(
    "planned:Conversation AI:AI capture information",
    "AI capture information",
    "Conversation AI",
  ),
  action(
    "conversationEnd",
    "End conversation",
    "Conversation AI",
    "Ends a conversation.",
  ),
  deferred(
    "planned:Conversation AI:Book appointment",
    "Book appointment",
    "Conversation AI",
  ),
  deferred(
    "planned:Conversation AI:Services booking",
    "Services booking",
    "Conversation AI",
  ),
  // Events Management (2)
  deferred(
    "planned:Events Management:Register for ticketed event",
    "Register for ticketed event",
    "Events Management",
  ),
  deferred(
    "planned:Events Management:Register for rsvp event",
    "Register for rsvp event",
    "Events Management",
  ),
  // Voice AI (1)
  deferred(
    "planned:Voice AI:Voice AI outbound call",
    "Voice AI outbound call",
    "Voice AI",
  ),
  // Asana actions (9)
  deferred("planned:Asana:action:Create task", "Create task", "Asana"),
  deferred("planned:Asana:action:Update task", "Update task", "Asana"),
  deferred("planned:Asana:action:Complete task", "Complete task", "Asana"),
  deferred("planned:Asana:action:Delete task", "Delete task", "Asana"),
  deferred(
    "planned:Asana:action:Add task comment",
    "Add task comment",
    "Asana",
  ),
  deferred("planned:Asana:action:Assign task", "Assign task", "Asana"),
  deferred("planned:Asana:action:Find task", "Find task", "Asana"),
  deferred("planned:Asana:action:Create project", "Create project", "Asana"),
  deferred("planned:Asana:action:Update project", "Update project", "Asana"),
  // ClickUp actions (10)
  deferred("planned:ClickUp:action:Create task", "Create task", "ClickUp"),
  deferred("planned:ClickUp:action:Update task", "Update task", "ClickUp"),
  deferred("planned:ClickUp:action:Delete task", "Delete task", "ClickUp"),
  deferred(
    "planned:ClickUp:action:Create subtask",
    "Create subtask",
    "ClickUp",
  ),
  deferred("planned:ClickUp:action:Create list", "Create list", "ClickUp"),
  deferred("planned:ClickUp:action:Create doc", "Create doc", "ClickUp"),
  deferred("planned:ClickUp:action:Add comment", "Add comment", "ClickUp"),
  deferred(
    "planned:ClickUp:action:Change task status",
    "Change task status",
    "ClickUp",
  ),
  deferred("planned:ClickUp:action:Assign task", "Assign task", "ClickUp"),
  deferred("planned:ClickUp:action:Find task", "Find task", "ClickUp"),
  // Google Contacts actions (6)
  deferred(
    "planned:Google Contacts:action:Create contact",
    "Create contact",
    "Google Contacts",
  ),
  deferred(
    "planned:Google Contacts:action:Update contact",
    "Update contact",
    "Google Contacts",
  ),
  deferred(
    "planned:Google Contacts:action:Delete contact",
    "Delete contact",
    "Google Contacts",
  ),
  deferred(
    "planned:Google Contacts:action:Sync contact",
    "Sync contact",
    "Google Contacts",
  ),
  deferred(
    "planned:Google Contacts:action:Find contact",
    "Find contact",
    "Google Contacts",
  ),
  deferred(
    "planned:Google Contacts:action:Add contact to group",
    "Add contact to group",
    "Google Contacts",
  ),
  // Google Forms actions (3)
  deferred(
    "planned:Google Forms:action:Get form responses",
    "Get form responses",
    "Google Forms",
  ),
  deferred(
    "planned:Google Forms:action:Create form",
    "Create form",
    "Google Forms",
  ),
  deferred(
    "planned:Google Forms:action:Send response",
    "Send response",
    "Google Forms",
  ),
  // Notion actions (7)
  deferred("planned:Notion:action:Create page", "Create page", "Notion"),
  deferred("planned:Notion:action:Update page", "Update page", "Notion"),
  deferred("planned:Notion:action:Append to page", "Append to page", "Notion"),
  deferred(
    "planned:Notion:action:Create database item",
    "Create database item",
    "Notion",
  ),
  deferred(
    "planned:Notion:action:Update database item",
    "Update database item",
    "Notion",
  ),
  deferred("planned:Notion:action:Find page", "Find page", "Notion"),
  deferred("planned:Notion:action:Archive page", "Archive page", "Notion"),
];

export const WORKFLOW_ACTIONS_CATALOG: readonly WorkflowCatalogItem[] =
  applyNodeDefinitions(BASE_WORKFLOW_ACTIONS_CATALOG, "action");

/** Apps shown in the Apps tab of both Add panels (integrations deferred). */
export const WORKFLOW_APPS: readonly { name: string; category: string }[] = [
  { name: "Airtable", category: "Installed" },
  { name: "Apify", category: "Installed" },
  { name: "Asana", category: "Installed" },
  { name: "ClickUp", category: "Installed" },
  { name: "Google Contacts", category: "Installed" },
  { name: "Google Forms", category: "Installed" },
  { name: "BaseCamp", category: "Installed" },
  { name: "Browse AI", category: "Installed" },
  { name: "Calendly", category: "Installed" },
  { name: "Dropbox", category: "Installed" },
  { name: "Facebook", category: "Discover" },
  { name: "Google Sheets", category: "Discover" },
  { name: "Instagram", category: "Discover" },
  { name: "Mailchimp", category: "Discover" },
  { name: "Slack", category: "Discover" },
  { name: "Stripe", category: "Discover" },
  { name: "Twitter", category: "Discover" },
  { name: "Zapier", category: "Discover" },
  { name: "Notion", category: "Discover" },
];

// ---------------------------------------------------------------------------
// Owner-facing records and inputs

export const workflowGlobalSettingsSchema = z
  .object({
    defaultBuilder: z.enum(["standard", "advanced"]),
    whoCanSwitch: z.string().max(40),
    emailNotification: z.boolean(),
    autoSave: z.boolean(),
    pauseWorkflow: z.boolean(),
    pauseFrom: z.string().max(40).nullable(),
    pauseTo: z.string().max(40).nullable(),
    workflowAi: z.boolean(),
    autosaveIntroSeen: z.boolean(),
  })
  .strict();
export type WorkflowGlobalSettings = z.infer<
  typeof workflowGlobalSettingsSchema
>;

export const saveWorkflowGlobalSettingsSchema =
  workflowGlobalSettingsSchema.partial();
export type SaveWorkflowGlobalSettingsInput = z.infer<
  typeof saveWorkflowGlobalSettingsSchema
>;

export const workflowOverviewSchema = z
  .object({
    totalWorkflows: z.number().int(),
    publishedWorkflows: z.number().int(),
    totalEnrollments: z.number().int(),
    weeklyEnrollments: z.array(
      z.object({ week: z.string(), count: z.number().int() }),
    ),
    errorCount: z.number().int(),
    attemptedEnrollments: z.number().int(),
    matchedEnrollments: z.number().int(),
    unmatchedEnrollments: z.number().int(),
  })
  .strict();
export type WorkflowOverview = z.infer<typeof workflowOverviewSchema>;

export const workflowVersionSchema = z
  .object({
    id: z.string(),
    number: z.number().int(),
    document: workflowDocumentSchema,
    status: z.enum(["draft", "published"]),
    createdAt: z.string(),
  })
  .strict();
export type WorkflowVersion = z.infer<typeof workflowVersionSchema>;

export const workflowStatusSchema = z.enum(["draft", "published"]);
export type WorkflowStatus = z.infer<typeof workflowStatusSchema>;

export const workflowSummarySchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    status: workflowStatusSchema,
    needsReview: z.boolean().default(false),
    deletedAt: z.string().nullable().default(null),
    createdByUserId: z.string().nullable().default(null),
    version: z.number().int(),
    publishedVersion: z.number().int().nullable(),
    folderId: z.string().uuid().nullable(),
    nodeCount: z.number().int(),
    totalEnrolled: z.number().int(),
    activeEnrolled: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
    lastUpdated: z.string(),
  })
  .strict();
export type WorkflowSummary = z.infer<typeof workflowSummarySchema>;

export const workflowDetailSchema = workflowSummarySchema.extend({
  revision: z.number().int(),
  webhookUrl: z.string(),
  document: workflowDocumentSchema,
});
export type WorkflowDetail = z.infer<typeof workflowDetailSchema>;

export const workflowFolderSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    createdAt: z.string(),
  })
  .strict();
export type WorkflowFolder = z.infer<typeof workflowFolderSchema>;

export const createWorkflowSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, { error: "Give the workflow a name." })
      .max(200),
    folderId: z.string().uuid().nullable().default(null),
    document: workflowDocumentSchema.optional(),
  })
  .strict();

export const updateWorkflowSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(200).optional(),
    folderId: z.string().uuid().nullable().optional(),
    document: workflowDocumentSchema.optional(),
    /** Optimistic fence: the write fails if the workflow changed since read. */
    expectedVersion: z.number().int().min(0).optional(),
  })
  .strict();

export const workflowIdSchema = z.object({ id: z.string().uuid() }).strict();

export const listWorkflowsSchema = z
  .object({
    folderId: z.string().uuid().nullable().default(null),
    view: z.enum(["all", "needsReview", "deleted"]).default("all"),
    search: z.string().max(120).default(""),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(5).max(100).default(10),
  })
  .strict();

export const listWorkflowsResultSchema = z
  .object({
    items: z.array(workflowSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
  .strict();

export const createWorkflowFolderSchema = z
  .object({
    name: z.string().trim().min(1, { error: "Name the folder." }).max(120),
  })
  .strict();

// Publish creates an immutable snapshot; the revision fence guards races.
export const publishWorkflowSchema = z
  .object({
    id: z.string().uuid(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();

export const workflowSnapshotSchema = z
  .object({
    id: z.string().uuid(),
    version: z.number().int(),
    document: workflowDocumentSchema,
    createdAt: z.string(),
  })
  .strict();

// Test workflow uses fake contact data; it never enrolls a real contact.
export const testWorkflowSchema = z
  .object({
    id: z.string().uuid(),
    document: workflowDocumentSchema,
    contact: z
      .object({
        email: z.string().max(200).default("test@example.com"),
        firstName: z.string().max(80).default("Test"),
        lastName: z.string().max(80).default("Contact"),
        tags: z.array(z.string().max(80)).max(50).default([]),
      })
      .strict()
      .default({
        email: "test@example.com",
        firstName: "Test",
        lastName: "Contact",
        tags: [],
      }),
  })
  .strict();

export const testWorkflowResultSchema = z
  .object({
    ok: z.boolean(),
    steps: z.array(
      z.object({
        nodeId: z.string().uuid(),
        kind: workflowNodeKindSchema,
        name: z.string(),
        status: z.enum(["ran", "skipped", "failed"]),
        detail: z.string(),
      }),
    ),
    message: z.string(),
  })
  .strict();

// AI templates: creates a real workflow document from a built-in template.
export const WORKFLOW_TEMPLATES = [
  {
    id: "email-drip",
    name: "Email Drip Sequence",
    description: "Nurture new contacts with a timed sequence of messages.",
  },
  {
    id: "appointment-confirmation",
    name: "Appointment Confirmation",
    description: "Confirm a booking and send reminders before it starts.",
  },
  {
    id: "faq-auto-reply",
    name: "FAQ Auto Reply",
    description: "Reply to frequently asked questions with a helpful message.",
  },
] as const;
export type WorkflowTemplateId = (typeof WORKFLOW_TEMPLATES)[number]["id"];

export const createWorkflowFromTemplateSchema = z
  .object({
    templateId: z.enum([
      "email-drip",
      "appointment-confirmation",
      "faq-auto-reply",
    ]),
    name: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

/** Build using AI: the GatewayDraft is produced server-side from a prompt. */
export const aiWorkflowDraftSchema = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
  })
  .strict();

export const aiWorkflowDraftResultSchema = z
  .object({
    name: z.string(),
    document: workflowDocumentSchema,
    note: z.string(),
  })
  .strict();

export const aiWorkflowEditSchema = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
    document: workflowDocumentSchema,
  })
  .strict();

export const workflowTestEmailSchema = z
  .object({
    /** A mailbox address of the workspace; empty uses the default mailbox. */
    mailbox: z.string().max(254).default(""),
    subject: z.string().trim().min(1).max(300),
    body: z.string().min(1).max(50_000),
  })
  .strict();
export const workflowTestEmailResultSchema = z
  .object({
    status: z.enum(["sent", "skipped", "failed", "rate_limited"]),
    detail: z.string(),
    to: z.string(),
  })
  .strict();

export const aiWorkflowEditResultSchema = z
  .object({
    /** The proposed document; equals the input when nothing changed. */
    document: workflowDocumentSchema,
    changed: z.boolean(),
    note: z.string(),
    added: z.array(z.string()).max(50),
    removed: z.array(z.string()).max(50),
  })
  .strict();

// Enrollment history, execution logs and global settings.
export const enrollmentStatusSchema = z.enum([
  "active",
  "completed",
  "stopped",
]);
export type EnrollmentStatus = z.infer<typeof enrollmentStatusSchema>;

export const workflowEnrollmentSchema = z
  .object({
    id: z.string().uuid(),
    workflowId: z.string().uuid(),
    contactKey: z.string(),
    status: enrollmentStatusSchema,
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
  })
  .strict();
export type WorkflowEnrollment = z.infer<typeof workflowEnrollmentSchema>;

export const listEnrollmentsSchema = z
  .object({
    workflowId: z.string().uuid(),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(5).max(100).default(20),
  })
  .strict();

export const listEnrollmentsResultSchema = z
  .object({
    items: z.array(workflowEnrollmentSchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
  .strict();

export const executionLogSchema = z
  .object({
    id: z.string().uuid(),
    workflowId: z.string().uuid(),
    runId: z.string().uuid(),
    stepId: z.string().uuid().nullable(),
    stepName: z.string(),
    status: z.enum(["ran", "skipped", "failed", "waiting"]),
    message: z.string(),
    createdAt: z.string(),
    durationMs: z
      .number()
      .int()
      .min(0)
      .max(WORKFLOW_LOG_DURATION_MAX_MS)
      .nullable()
      .optional(),
    attempt: z.number().int().min(1).nullable().optional(),
  })
  .strict();
export type ExecutionLog = z.infer<typeof executionLogSchema>;

export const listExecutionLogsSchema = z
  .object({
    workflowId: z.string().uuid(),
    runId: z.string().uuid().optional(),
    page: z.number().int().min(1).max(10_000).default(1),
    pageSize: z.number().int().min(5).max(100).default(30),
  })
  .strict();

export const listExecutionLogsResultSchema = z
  .object({
    items: z.array(executionLogSchema),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  })
  .strict();

export const workflowRunStatusInputSchema = z
  .object({ workflowId: z.string().uuid() })
  .strict();

export const workflowStepRunSnapshotSchema = executionLogSchema.extend({
  stepId: z.string().uuid(),
});

/** Per-step run counts for the last few days, shown on the canvas cards. */
export const workflowStepStatsResultSchema = z
  .object({
    days: z.number().int(),
    steps: z
      .array(
        z
          .object({
            stepId: z.string().uuid(),
            ran: z.number().int(),
            failed: z.number().int(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export type WorkflowStepStatsResult = z.infer<
  typeof workflowStepStatsResultSchema
>;

export const workflowRunStatusResultSchema = z
  .object({
    runId: z.string().uuid().nullable(),
    isRunning: z.boolean(),
    latestLogs: z.array(executionLogSchema).max(100),
    steps: z.array(workflowStepRunSnapshotSchema).max(300),
  })
  .strict();
export type WorkflowRunStatusResult = z.infer<
  typeof workflowRunStatusResultSchema
>;

// ---------------------------------------------------------------------------
// Pure graph helpers (tested with node:test, no extra dependency)

/** Outgoing edge for a given source handle; used by the executor and canvas. */
export function nextNodeId(
  document: WorkflowDocument,
  sourceId: string,
  handle: WorkflowEdgeHandle = "out",
): string | null {
  const edge = document.edges.find(
    (e) => e.source === sourceId && e.sourceHandle === handle,
  );
  return edge?.target ?? null;
}

/**
 * Validates the structural invariants the executor relies on: unique ids,
 * endpoints that exist, no duplicate default outgoing edge, and one trigger.
 */
export function validateWorkflowGraph(document: WorkflowDocument): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const node of document.nodes) {
    if (ids.has(node.id)) errors.push(`Duplicate node id ${node.id}`);
    ids.add(node.id);
  }
  if (!document.nodes.some((node) => node.type === "trigger")) {
    errors.push("A workflow needs a trigger.");
  }
  const edgeIds = new Set<string>();
  for (const edge of document.edges) {
    if (edgeIds.has(edge.id)) errors.push(`Duplicate edge id ${edge.id}`);
    edgeIds.add(edge.id);
    if (!ids.has(edge.source))
      errors.push(`Edge ${edge.id} has an unknown source.`);
    if (!ids.has(edge.target))
      errors.push(`Edge ${edge.id} has an unknown target.`);
  }
  const defaultOut = new Set<string>();
  for (const edge of document.edges) {
    if (edge.sourceHandle === "out") {
      if (defaultOut.has(edge.source)) {
        errors.push(`Node ${edge.source} has more than one default path.`);
      }
      defaultOut.add(edge.source);
    }
  }
  return errors;
}

export type WorkflowPreflightIssue = {
  code:
    | "graphInvalid"
    | "missingActionInput"
    | "invalidActionInput"
    | "invalidCondition"
    | "incompleteCondition"
    | "missingBranchPath"
    | "unreachableStep"
    | "waitTooLong"
    | "triggerUnavailable"
    | "aiMessageNoConversation";
  severity: "error" | "warning";
  nodeId: string | null;
  nodeName: string | null;
  field: string | null;
};

/** Trigger kinds the schema accepts but that nothing in the app dispatches. */
export const WORKFLOW_UNAVAILABLE_TRIGGER_KINDS: readonly WorkflowNodeKind[] = [
];

/** Triggers whose event carries the chat conversation an AI message replies in. */
const CONVERSATION_TRIGGER_KINDS: readonly WorkflowNodeKind[] = [
  "visitorMessage",
  "leadCaptured",
];

// These fields are checked because their worker cases explicitly no-op when
// blank. A blank one blocks publishing (a step that does nothing is a mistake);
// it is never a document-schema rejection, so drafts still save.
const WORKFLOW_PREFLIGHT_INPUTS: Partial<
  Record<WorkflowNodeKind, readonly string[]>
> = {
  contactRemoveTag: ["tags"],
  contactCreate: ["name"],
  contactFind: ["value"],
  contactUpdateField: ["field"],
  updateCustomValue: ["field"],
  contactAddTask: ["title"],
  opportunityCreate: ["title"],
  opportunityUpdate: ["field"],
  opportunityStatus: ["status"],
  webhook: ["url"],
  customWebhook: ["url"],
  customCode: ["code"],
  appointmentUpdateStatus: ["status"],
};

function isEmptyWorkflowInput(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) {
    return (
      value.length === 0 ||
      value.every((item) => typeof item === "string" && item.trim() === "")
    );
  }
  return false;
}

function isConfiguredConditionSegment(segment: ConditionSegment): boolean {
  const field = fieldByValue(segment.field);
  if (!field) return false;
  if (
    !operatorsForFieldKind(field.kind).some(
      (operator) => operator.toLowerCase() === segment.operator.toLowerCase(),
    )
  ) {
    return false;
  }
  if (segment.operator === "Is empty" || segment.operator === "Is not empty") {
    return true;
  }
  const values = Array.isArray(segment.value) ? segment.value : [segment.value];
  return values.some((value) => value.trim() !== "");
}

function isValidWorkflowWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

export function workflowPreflightIssues(
  document: WorkflowDocument,
): WorkflowPreflightIssue[] {
  const issues: WorkflowPreflightIssue[] = [];
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  for (const message of validateWorkflowGraph(document)) {
    const node = document.nodes.find((candidate) =>
      message.includes(candidate.id),
    );
    issues.push({
      code: "graphInvalid",
      severity: "error",
      nodeId: node?.id ?? null,
      nodeName: node?.name ?? null,
      field: null,
    });
  }

  for (const node of document.nodes) {
    const preflightInputs =
      WORKFLOW_PREFLIGHT_INPUTS[node.kind] ??
      workflowNodeDefinitionFor(node.kind)?.preflightRequiredInputs ??
      [];
    for (const field of preflightInputs) {
      const value = node.config[field];
      if (isEmptyWorkflowInput(value)) {
        const spec = workflowFieldSpecsForKind(node.kind).find(
          (candidate) => candidate.key === field,
        );
        issues.push({
          code: "missingActionInput",
          severity: "error",
          nodeId: node.id,
          nodeName: node.name,
          field: spec?.label ?? field,
        });
      } else if (
        field === "url" &&
        (node.kind === "webhook" || node.kind === "customWebhook") &&
        typeof value === "string" &&
        !isValidWorkflowWebhookUrl(value)
      ) {
        issues.push({
          code: "invalidActionInput",
          severity: "warning",
          nodeId: node.id,
          nodeName: node.name,
          field:
            workflowFieldSpecsForKind(node.kind).find(
              (candidate) => candidate.key === field,
            )?.label ?? field,
        });
      }
    }

    if (WORKFLOW_UNAVAILABLE_TRIGGER_KINDS.includes(node.kind)) {
      issues.push({
        code: "triggerUnavailable",
        severity: "error",
        nodeId: node.id,
        nodeName: node.name,
        field: null,
      });
    }

    if (
      node.kind === "aiMessage" &&
      !document.nodes.some(
        (candidate) =>
          candidate.type === "trigger" &&
          CONVERSATION_TRIGGER_KINDS.includes(candidate.kind),
      )
    ) {
      // The reply is written into the run's chat conversation; without one
      // it is generated and then goes nowhere.
      issues.push({
        code: "aiMessageNoConversation",
        severity: "warning",
        nodeId: node.id,
        nodeName: node.name,
        field: null,
      });
    }

    if (
      node.kind === "wait" &&
      requestedWaitMs(node.config) > WORKFLOW_MAX_WAIT_MS
    ) {
      issues.push({
        code: "waitTooLong",
        severity: "warning",
        nodeId: node.id,
        nodeName: node.name,
        field: "Time period",
      });
    }

    if (node.kind !== "ifElse") continue;
    const condition = conditionConfigSchema.safeParse(node.config);
    if (!condition.success) {
      issues.push({
        code: "invalidCondition",
        severity: "warning",
        nodeId: node.id,
        nodeName: node.name,
        field: null,
      });
    } else if (
      condition.data.branches.some(
        (branch) =>
          branch.segments.length === 0 ||
          branch.segments.some(
            (segment) => !isConfiguredConditionSegment(segment),
          ),
      )
    ) {
      issues.push({
        code: "incompleteCondition",
        severity: "warning",
        nodeId: node.id,
        nodeName: node.name,
        field: null,
      });
    }

    for (const handle of ["branch", "none"] as const) {
      if (
        !document.edges.some(
          (edge) => edge.source === node.id && edge.sourceHandle === handle,
        )
      ) {
        issues.push({
          code: "missingBranchPath",
          severity: "warning",
          nodeId: node.id,
          nodeName: node.name,
          field: handle,
        });
      }
    }
  }

  const roots = document.nodes.filter((node) => node.type === "trigger");
  if (roots.length > 0) {
    const reachable = new Set(roots.map((node) => node.id));
    const queue = [...reachable];
    while (queue.length > 0) {
      const source = queue.shift()!;
      for (const edge of document.edges) {
        if (edge.source !== source || reachable.has(edge.target)) continue;
        if (!nodeById.has(edge.target)) continue;
        reachable.add(edge.target);
        queue.push(edge.target);
      }
    }
    for (const node of document.nodes) {
      if (reachable.has(node.id)) continue;
      issues.push({
        code: "unreachableStep",
        severity: "warning",
        nodeId: node.id,
        nodeName: node.name,
        field: null,
      });
    }
  }

  return issues;
}

export function isTriggerKind(kind: WorkflowNodeKind): boolean {
  return (WORKFLOW_KINDS as readonly string[]).includes(kind);
}

export function catalogItemForKind(
  kind: WorkflowNodeKind,
): WorkflowCatalogItem | undefined {
  return (
    WORKFLOW_TRIGGERS.find((item) => item.kind === kind) ??
    WORKFLOW_ACTIONS_CATALOG.find((item) => item.kind === kind)
  );
}
