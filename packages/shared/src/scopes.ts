export type ApiScope = {
  id: string;
  label: string;
  group: string;
  description: string;
};

/**
 * The permissions a private integration token can carry. Scopes are matched
 * exactly by the read-only external API; write scopes are reserved for future
 * endpoints and are never implied by a read scope.
 */
export const apiScopes: readonly ApiScope[] = [
  {
    id: "profile:read",
    label: "View business profile",
    group: "Workspace",
    description: "Read the workspace name, address and time zone.",
  },
  {
    id: "profile:write",
    label: "Edit business profile",
    group: "Workspace",
    description: "Update the workspace business profile.",
  },
  {
    id: "features:read",
    label: "View features",
    group: "Workspace",
    description: "Read which workspace features are switched on.",
  },
  {
    id: "users:read",
    label: "View users",
    group: "Workspace",
    description: "List workspace members and roles.",
  },
  {
    id: "users:write",
    label: "Manage users",
    group: "Workspace",
    description: "Invite members and change their roles.",
  },
  {
    id: "contacts:read",
    label: "View contacts",
    group: "Contacts",
    description: "Read contacts and their fields.",
  },
  {
    id: "contacts:write",
    label: "Edit contacts",
    group: "Contacts",
    description: "Create and update contacts.",
  },
  {
    id: "companies:read",
    label: "View companies",
    group: "Contacts",
    description: "Read companies in the CRM.",
  },
  {
    id: "companies:write",
    label: "Edit companies",
    group: "Contacts",
    description: "Create and update companies.",
  },
  {
    id: "tags:read",
    label: "View tags",
    group: "Contacts",
    description: "Read contact tags.",
  },
  {
    id: "tags:write",
    label: "Edit tags",
    group: "Contacts",
    description: "Create and assign tags.",
  },
  {
    id: "customFields:read",
    label: "View custom fields",
    group: "Contacts",
    description: "Read custom field definitions and values.",
  },
  {
    id: "customFields:write",
    label: "Edit custom fields",
    group: "Contacts",
    description: "Create custom fields and set values.",
  },
  {
    id: "customValues:read",
    label: "View custom values",
    group: "Workspace",
    description: "Read workspace custom values.",
  },
  {
    id: "customValues:write",
    label: "Edit custom values",
    group: "Workspace",
    description: "Create and update custom values.",
  },
  {
    id: "conversations:read",
    label: "View conversations",
    group: "Support",
    description: "Read inbox conversations and messages.",
  },
  {
    id: "conversations:write",
    label: "Reply to conversations",
    group: "Support",
    description: "Send replies and change conversation state.",
  },
  {
    id: "messages:send",
    label: "Send messages",
    group: "Support",
    description: "Send outbound messages through connected channels.",
  },
  {
    id: "knowledge:read",
    label: "View knowledge base",
    group: "Support",
    description: "Read sources and chunks in the knowledge base.",
  },
  {
    id: "knowledge:write",
    label: "Edit knowledge base",
    group: "Support",
    description: "Add and remove knowledge sources.",
  },
  {
    id: "appointments:read",
    label: "View appointments",
    group: "Bookings",
    description: "Read appointments and booking settings.",
  },
  {
    id: "appointments:write",
    label: "Edit appointments",
    group: "Bookings",
    description: "Create and update appointment types and bookings.",
  },
  {
    id: "calendars:read",
    label: "View calendars",
    group: "Bookings",
    description: "Read calendar connection status.",
  },
  {
    id: "calendars:write",
    label: "Edit calendars",
    group: "Bookings",
    description: "Connect and configure calendars.",
  },
  {
    id: "workflows:read",
    label: "View workflows",
    group: "Automation",
    description: "Read workflows and their settings.",
  },
  {
    id: "workflows:write",
    label: "Edit workflows",
    group: "Automation",
    description: "Create, update and publish workflows.",
  },
  {
    id: "marketing:read",
    label: "View marketing",
    group: "Marketing",
    description: "Read campaigns, posts and snippets.",
  },
  {
    id: "marketing:write",
    label: "Edit marketing",
    group: "Marketing",
    description: "Create and update marketing content.",
  },
  {
    id: "media:read",
    label: "View media",
    group: "Media",
    description: "Read media files and folders.",
  },
  {
    id: "media:write",
    label: "Edit media",
    group: "Media",
    description: "Upload and manage media files.",
  },
  {
    id: "integrations:read",
    label: "View integrations",
    group: "Integrations",
    description: "Read connected integrations.",
  },
  {
    id: "integrations:write",
    label: "Manage integrations",
    group: "Integrations",
    description: "Connect and disconnect integrations.",
  },
  {
    id: "billing:read",
    label: "View billing",
    group: "Billing",
    description: "Read subscription status.",
  },
  {
    id: "auditLogs:read",
    label: "View audit logs",
    group: "Workspace",
    description: "Read the workspace audit trail.",
  },
] as const;

export const apiScopeIds = apiScopes.map((scope) => scope.id);

export type ApiScopeId = (typeof apiScopeIds)[number];

/**
 * MCP bearer tokens carry capability ids as scopes. Reads need only a valid
 * token; a mutating tool additionally needs the capability that gates its
 * domain, on top of the router's own capability gate.
 */
export const mcpScopeIds = [
  "agency.manage",
  "billing.manage",
  "integrations.manage",
  "users.manage",
  "settings.manage",
  "features.manage",
  "workspaces.create",
  "workspaces.access",
  "conversations.manage",
  "reports.view",
  "platform.manage",
] as const;
export type McpScopeId = (typeof mcpScopeIds)[number];

/** Mirrors `gateWrites` in the router; the router remains the enforcement point. */
export const mcpDomainCapabilities = {
  workspace: "settings.manage",
  widgets: "settings.manage",
  widgetSettings: "settings.manage",
  channels: "integrations.manage",
  inbox: "conversations.manage",
  notifications: "conversations.manage",
  knowledge: "settings.manage",
  knowledgeParity: "settings.manage",
  agentConfig: "settings.manage",
  voiceAi: "settings.manage",
  calendarConnection: "settings.manage",
  appointments: "settings.manage",
  crm: "settings.manage",
  features: "features.manage",
  customValues: "settings.manage",
  reports: "settings.manage",
  billing: "billing.manage",
  externalTracking: "settings.manage",
  privateIntegrations: "integrations.manage",
  users: "users.manage",
  agency: "agency.manage",
  sites: "settings.manage",
  workflows: "settings.manage",
  media: "settings.manage",
  auditLogs: "conversations.manage",
  agencyBilling: "billing.manage",
  marketing: "settings.manage",
  platform: "platform.manage",
  roles: "agency.manage",
} as const satisfies Record<string, McpScopeId>;

export type McpDomain = keyof typeof mcpDomainCapabilities;

export function hasMcpScope(
  scopes: readonly string[],
  domain: McpDomain,
): boolean {
  return scopes.includes(mcpDomainCapabilities[domain]);
}
