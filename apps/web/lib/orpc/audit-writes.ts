import type { AuditLogAction, AuditLogModule } from "@systemcraft/shared";
import { isMutatingProcedure } from "@/platform/mcp/write-classifier";

/**
 * Areas that write their own, richer audit events (CRM, custom values, users,
 * workspace profile, tracking, private integrations) or that aren't workspace
 * changes at all (personal settings, notifications, live chat, previews).
 */
const SKIPPED_AREAS = new Set([
  "owner",
  "workspace",
  "crm",
  "customValues",
  "users",
  "externalTracking",
  "privateIntegrations",
  "notifications",
  "textAi",
  "dashboard",
  "realtime",
  "demo",
  "widget",
  "mediaPublic",
  "agency",
  "platform",
  "tenant",
  "profile",
]);

/** Writes by classification that change nothing an owner would audit. */
const SKIPPED_PROCEDURES = new Set([
  "markRead",
  "markAllRead",
  "reply",
  "replyChannels",
  "send",
  "sendMessage",
  "sendTaskMessage",
  "sendTest",
  "requestHuman",
  "track",
  "recordPageView",
  "createAttachmentUpload",
  "createUpload",
  "createFileUpload",
  "createContactImageUpload",
  "abandonUpload",
  "claim",
  "enterAgency",
  "enterWorkspace",
  "exit",
  "data",
  "campaignPlan",
  "campaignProgress",
  "connections",
  "connectorStatus",
  "emailProviders",
  "enrollments",
  "features",
  "files",
  "folders",
  "logs",
  "runStatus",
  "stepStats",
  "runFailure",
  "statistics",
  "discover",
  "aiRewrite",
  "aiSeo",
  "aiTranslate",
  "aiGenerateSection",
  "aiDraft",
  "aiEdit",
  "presence",
  "presenceLeft",
  "webCallTurn",
  "startWebCall",
  "endWebCall",
  "listModels",
  "testStep",
  "refreshStats",
]);

const MARKETING_AREAS: Record<string, AuditLogModule> = {
  socialPlanner: "social_planner",
  adManager: "ads",
  affiliates: "affiliates",
  emails: "email_marketing",
  connectEmailProvider: "email_marketing",
  credentials: "integrations",
};

const AREAS: Record<string, AuditLogModule> = {
  widgets: "chat_widget",
  widgetSettings: "chat_widget",
  calendarWidgets: "calendar_widgets",
  channels: "channels",
  mailboxes: "mailboxes",
  inbox: "inbox",
  knowledge: "knowledge",
  knowledgeParity: "knowledge",
  agentConfig: "agent",
  voiceAi: "phone",
  calendarConnection: "calendars",
  workspaceCalendars: "calendars",
  booking: "appointments",
  appointments: "appointments",
  features: "features",
  auditLogs: "settings",
  reports: "reports",
  billing: "billing",
  externalApi: "integrations",
  mcp: "integrations",
  sites: "sites",
  portal: "sites",
  workflows: "workflows",
  media: "media",
};

export function auditModuleFor(path: readonly string[]): AuditLogModule {
  const [area = "", sub = ""] = path;
  if (area === "marketing") return MARKETING_AREAS[sub] ?? "marketing";
  return AREAS[area] ?? "other";
}

const CREATED = /^(create|add|connect|import|duplicate|book|buy|invite|publish|start|upload|confirm|approve|activate|enable|restore)/;
const DELETED = /^(delete|remove|trash|revoke|disconnect|archive|clear|empty|cancel|unpublish|abandon|suspend|stop)/;

export function auditActionFor(procedure: string): AuditLogAction {
  if (DELETED.test(procedure)) return "deleted";
  if (CREATED.test(procedure)) return "created";
  return "updated";
}

/** Whether a successful call to this procedure belongs in the audit log. */
export function isAuditedWrite(path: readonly string[]): boolean {
  const procedure = path[path.length - 1] ?? "";
  if (!procedure || SKIPPED_AREAS.has(path[0] ?? "")) return false;
  if (SKIPPED_PROCEDURES.has(procedure)) return false;
  return isMutatingProcedure(procedure);
}

const LABEL_KEYS = ["name", "title", "subject", "label", "address", "email", "domain", "question", "url", "slug"];
const HIDDEN_KEYS = /(password|secret|token|apikey|key$|credential|signature)/i;
const ID_KEYS = /^(id|.*Id|.*Ids|revision)$/;

function labelOf(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  for (const key of LABEL_KEYS) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return null;
}

/** "socialPlanner.posts.create" → "Social planner posts" when nothing names the item. */
function fallbackName(path: readonly string[]): string {
  const words = path
    .slice(0, -1)
    .filter((part) => part !== "marketing")
    .join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : path.join(".");
}

/** Feature flag saves list what they switched: "inbox off, channelSms on". */
function featureToggles(input: unknown): string | null {
  if (!input || typeof input !== "object" || !("changes" in input)) return null;
  const { changes } = input as { changes: unknown };
  if (!Array.isArray(changes)) return null;
  const parts = changes.flatMap((change: unknown) => {
    if (!change || typeof change !== "object") return [];
    const { feature, enabled } = change as { feature?: unknown; enabled?: unknown };
    return typeof feature === "string" && typeof enabled === "boolean" ? [`${feature} ${enabled ? "on" : "off"}`] : [];
  });
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * The event for one successful write: which item, in which area, and which
 * fields the call touched. Only field names are kept, never their values, so
 * no secret or personal data is copied into the log.
 */
export function describeWrite(
  path: readonly string[],
  input: unknown,
  output: unknown,
): { name: string; module: AuditLogModule; action: AuditLogAction; details: string } {
  const procedure = path[path.length - 1] ?? "";
  const action = auditActionFor(procedure);
  const fields =
    input && typeof input === "object" && !Array.isArray(input)
      ? Object.keys(input).filter((key) => !ID_KEYS.test(key) && !HIDDEN_KEYS.test(key))
      : [];
  const call = path.join(".");
  const toggles = featureToggles(input);
  return {
    name: labelOf(output) ?? labelOf(input) ?? fallbackName(path),
    module: auditModuleFor(path),
    action,
    details: toggles
      ? `${call} · ${toggles}`
      : action === "updated" && fields.length > 0
        ? `${call} · ${fields.join(", ")}`
        : call,
  };
}
