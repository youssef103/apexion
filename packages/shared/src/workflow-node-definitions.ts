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
      { key: "body", label: "Message", kind: "textarea" },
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
