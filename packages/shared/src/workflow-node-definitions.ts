import type { WorkflowFieldSpec } from "./workflow-fields.generated.ts";

export type WorkflowNodeDefinition = {
  type: "trigger" | "action";
  label: string;
  category: string;
  description: string;
  fields: readonly WorkflowFieldSpec[];
  defaults: Readonly<Record<string, unknown>>;
  preflightRequiredInputs?: readonly string[];
};

export const WORKFLOW_TRIGGER_DEFINITIONS = {
  visitorMessage: {
    type: "trigger",
    label: "Chat message received",
    category: "Events",
    description: "Runs when a visitor sends a chat message through a widget.",
    fields: [
      { key: "name", label: "Workflow trigger name", kind: "text" },
      { key: "messageContains", label: "Message contains", kind: "text" },
      {
        key: "conversationState",
        label: "Conversation state",
        kind: "select",
        options: ["Any", "ai", "waiting", "human", "closed"],
      },
      {
        key: "nameSource",
        label: "Contact name source",
        kind: "select",
        options: ["Visitor details", "Custom"],
      },
      { key: "contactName", label: "Custom contact name", kind: "text" },
    ],
    defaults: {
      name: "",
      messageContains: "",
      conversationState: "Any",
      nameSource: "Visitor details",
      contactName: "",
    },
  },
  birthdayReminder: {
    type: "trigger",
    label: "Birthday reminder",
    category: "Contact",
    description:
      "Runs once a year, on each contact's date of birth (UTC date).",
    fields: [{ key: "name", label: "Workflow trigger name", kind: "text" }],
    defaults: { name: "" },
  },
  inboundEmail: {
    type: "trigger",
    label: "Inbound email",
    category: "Contact",
    description:
      "Runs when an email arrives in a connected mailbox, for the sender.",
    fields: [{ key: "name", label: "Workflow trigger name", kind: "text" }],
    defaults: { name: "" },
  },
  scheduler: {
    type: "trigger",
    label: "Scheduler",
    category: "Events",
    description:
      "Runs on a schedule, once for each contact that has the chosen tag (UTC dates).",
    fields: [
      { key: "name", label: "Workflow trigger name", kind: "text" },
      {
        key: "tag",
        label: "Contacts with tag",
        kind: "text",
        placeholder: "newsletter",
        description: "The name of the tag whose contacts the schedule runs for.",
      },
      {
        key: "frequency",
        label: "Repeat",
        kind: "select",
        options: ["Daily", "Weekly", "Monthly"],
      },
      {
        key: "dayOfWeek",
        label: "Day of the week (weekly)",
        kind: "select",
        options: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
      },
      {
        key: "dayOfMonth",
        label: "Day of the month (monthly)",
        kind: "number",
        min: 1,
        max: 28,
      },
    ],
    defaults: {
      name: "",
      tag: "",
      frequency: "Weekly",
      dayOfWeek: "Monday",
      dayOfMonth: 1,
    },
  },
  contactEngagementScore: {
    type: "trigger",
    label: "Contact engagement score",
    category: "Contact",
    description:
      "Runs once for a contact whose engagement score reaches a threshold. Score: 5 points for each message they sent, 10 for each appointment.",
    fields: [
      { key: "name", label: "Workflow trigger name", kind: "text" },
      {
        key: "threshold",
        label: "Score reaches",
        kind: "number",
        min: 1,
        max: 100000,
      },
    ],
    defaults: { name: "", threshold: 20 },
  },
  taskReminder: {
    type: "trigger",
    label: "Task reminder",
    category: "Contact",
    description:
      "Runs for each contact on an open task when its due date arrives (UTC date).",
    fields: [
      { key: "name", label: "Workflow trigger name", kind: "text" },
      {
        key: "daysBefore",
        label: "Days before the due date",
        kind: "number",
        min: 0,
        max: 365,
        description: "0 runs on the due date itself.",
      },
    ],
    defaults: { name: "", daysBefore: 0 },
  },
  customDateReminder: {
    type: "trigger",
    label: "Custom date reminder",
    category: "Contact",
    description:
      "Runs for each contact whose custom date field matches today (UTC date).",
    fields: [
      { key: "name", label: "Workflow trigger name", kind: "text" },
      {
        key: "fieldSlug",
        label: "Custom date field (slug)",
        kind: "text",
        placeholder: "renewal-date",
        description: "The slug of a custom field of type Date.",
      },
      {
        key: "daysBefore",
        label: "Days before the date",
        kind: "number",
        min: 0,
        max: 365,
        description: "0 runs on the date itself.",
      },
    ],
    defaults: { name: "", fieldSlug: "", daysBefore: 0 },
  },
  voiceCallEnded: {
    type: "trigger",
    label: "Voice call ended",
    category: "Voice AI",
    description: "Runs when an AI voice call ends.",
    fields: [{ key: "name", label: "Workflow trigger name", kind: "text" }],
    defaults: { name: "" },
  },
} as const satisfies Record<string, WorkflowNodeDefinition>;

export const WORKFLOW_ACTION_DEFINITIONS = {
  contactAddTag: {
    type: "action",
    label: "Add contact tag",
    category: "Contact",
    description: "Adds a tag to a contact.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      { key: "tags", label: "Tags", kind: "multiselect" },
    ],
    defaults: { actionName: "", tags: [] },
    preflightRequiredInputs: ["tags"],
  },
  sendEmail: {
    type: "action",
    label: "Send email",
    category: "Communication",
    description:
      "Sends an email from one of the workspace's connected mailboxes. Use merge fields such as {{contact.first_name}} or {{contact.email}} to fill in contact details; type {{ to pick one.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      {
        key: "mailbox",
        label: "From mailbox",
        kind: "text",
        placeholder: "Leave empty for the default mailbox",
      },
      {
        key: "to",
        label: "To",
        kind: "text",
        placeholder: "{{contact.email}}",
      },
      { key: "subject", label: "Subject", kind: "text" },
      { key: "body", label: "Message", kind: "richtext" },
      {
        key: "respectDnd",
        label: "Respect Do Not Disturb",
        kind: "toggle",
        description:
          "Skip this email when the recipient's contact has Do Not Disturb on for email (or all channels). Turn it off only for messages they must get, such as receipts.",
        defaultValue: true,
      },
    ],
    defaults: {
      actionName: "",
      mailbox: "",
      to: "{{contact.email}}",
      subject: "",
      body: "",
      respectDnd: true,
    },
    preflightRequiredInputs: ["subject", "body"],
  },
  internalNotification: {
    type: "action",
    label: "Internal notification",
    category: "Internal",
    description:
      "Sends a notification to your team in the app's notification list. Use merge fields such as {{contact.first_name}}.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      { key: "title", label: "Title", kind: "text" },
      { key: "message", label: "Message", kind: "textarea" },
    ],
    defaults: { actionName: "", title: "", message: "" },
    preflightRequiredInputs: ["title"],
  },
  rateLimit: {
    type: "action",
    label: "Rate limit",
    category: "Internal",
    description:
      "Lets only a set number of runs through per period. When the limit is reached, the run ends here.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      {
        key: "limit",
        label: "Runs allowed",
        kind: "number",
        min: 1,
        max: 100000,
      },
      {
        key: "perHours",
        label: "Per (hours)",
        kind: "number",
        min: 1,
        max: 720,
      },
      {
        key: "scope",
        label: "Count",
        kind: "select",
        options: ["All contacts together", "Each contact separately"],
      },
    ],
    defaults: {
      actionName: "",
      limit: 10,
      perHours: 24,
      scope: "All contacts together",
    },
  },
  sendSms: {
    type: "action",
    label: "Send SMS",
    category: "Communication",
    description:
      "Sends a text message from the workspace's connected SMS number. Use merge fields such as {{contact.first_name}}.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      {
        key: "to",
        label: "To",
        kind: "text",
        placeholder: "{{contact.phone}}",
      },
      { key: "message", label: "Message", kind: "textarea" },
      {
        key: "respectDnd",
        label: "Respect Do Not Disturb",
        kind: "toggle",
        description:
          "Skip this message when the contact has Do Not Disturb on for SMS (or all channels).",
        defaultValue: true,
      },
    ],
    defaults: {
      actionName: "",
      to: "{{contact.phone}}",
      message: "",
      respectDnd: true,
    },
    preflightRequiredInputs: ["message"],
  },
  sendWhatsapp: {
    type: "action",
    label: "Send WhatsApp message",
    category: "Communication",
    description:
      "Sends a WhatsApp message from the workspace's connected number. WhatsApp only delivers free-form text inside the 24-hour window after the contact last wrote to you; outside it the send fails and the step shows the provider's reason.",
    fields: [
      { key: "actionName", label: "Action name", kind: "text" },
      {
        key: "to",
        label: "To",
        kind: "text",
        placeholder: "{{contact.phone}}",
      },
      { key: "message", label: "Message", kind: "textarea" },
      {
        key: "respectDnd",
        label: "Respect Do Not Disturb",
        kind: "toggle",
        description:
          "Skip this message when the contact has Do Not Disturb on for all channels.",
        defaultValue: true,
      },
    ],
    defaults: {
      actionName: "",
      to: "{{contact.phone}}",
      message: "",
      respectDnd: true,
    },
    preflightRequiredInputs: ["message"],
  },
} as const satisfies Record<string, WorkflowNodeDefinition>;

export const WORKFLOW_NODE_DEFINITIONS = {
  ...WORKFLOW_TRIGGER_DEFINITIONS,
  ...WORKFLOW_ACTION_DEFINITIONS,
} as const;

export type WorkflowExtensionTriggerKind =
  keyof typeof WORKFLOW_TRIGGER_DEFINITIONS;
export type WorkflowExtensionActionKind =
  keyof typeof WORKFLOW_ACTION_DEFINITIONS;
export type WorkflowExtensionKind =
  WorkflowExtensionTriggerKind | WorkflowExtensionActionKind;

export function workflowNodeDefinitionFor(
  kind: string,
): WorkflowNodeDefinition | undefined {
  return WORKFLOW_NODE_DEFINITIONS[kind as WorkflowExtensionKind];
}
