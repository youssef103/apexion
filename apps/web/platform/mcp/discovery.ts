import {
  contract as contractTree,
  mcpDomainCapabilities,
  type Capability,
  type McpDomain,
} from "@systemcraft/shared";
import { isMutatingProcedure } from "./write-classifier";

/**
 * Owner-scoped domains from the router. Excluded: widget/booking/portal/tenant
 * (visitor, public or client sessions), mediaPublic/externalApi (public and
 * integration tokens), realtime (socket-token broker) and demo (dev only).
 */
export const EXPOSED_DOMAINS = [
  "workspace",
  "widgets",
  "widgetSettings",
  "channels",
  "inbox",
  "notifications",
  "knowledge",
  "knowledgeParity",
  "agentConfig",
  "voiceAi",
  "calendarConnection",
  "appointments",
  "crm",
  "features",
  "customValues",
  "reports",
  "billing",
  "externalTracking",
  "privateIntegrations",
  "users",
  "sites",
  "workflows",
  "media",
  "auditLogs",
  "marketing",
] as const satisfies readonly McpDomain[];

/** Public form/analytics endpoints are not workspace CRUD. */
const SKIPPED_PROCEDURES = new Set(["submit", "recordPageView", "sendTest"]);

/** Mirrors `gateWrites` in the router so annotations match enforcement. */
const DESTRUCTIVE_VERB =
  /^(delete|remove|trash|revoke|empty|archive|disconnect|clear|merge|cancel)/;

export type UnknownRecord = Record<string, unknown>;

export type DiscoveredTool = {
  path: readonly string[];
  name: string;
  domain: McpDomain;
  capability: Capability;
  schema: unknown;
  isWrite: boolean;
  isDestructive: boolean;
  /** The contract's OpenAPI summary, so a client knows what the tool does. */
  summary: string | null;
};

export function isWriteProcedure(name: string): boolean {
  return isMutatingProcedure(name);
}

function isProcedure(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && "~orpc" in value;
}

/** A workspace id is always taken from the token, never from a tool argument. */
function takesWorkspaceId(schema: unknown): boolean {
  if (typeof schema !== "object" || schema === null) return false;
  const shape: unknown = (schema as { shape?: unknown }).shape;
  return typeof shape === "object" && shape !== null && "workspaceId" in shape;
}

function walk(
  node: unknown,
  path: readonly string[],
  domain: McpDomain,
  found: DiscoveredTool[],
): void {
  if (typeof node !== "object" || node === null) return;
  if (isProcedure(node)) {
    const procedure = path[path.length - 1] ?? "";
    if (SKIPPED_PROCEDURES.has(procedure)) return;
    const internal = node["~orpc"] as
      | {
          inputSchemas?: readonly unknown[];
          meta?: { "~openapi"?: { summary?: unknown } };
        }
      | undefined;
    const summary = internal?.meta?.["~openapi"]?.summary;
    const schema = internal?.inputSchemas?.[0] ?? null;
    if (takesWorkspaceId(schema)) return;
    found.push({
      path,
      name: `sc_${path.join("_")}`,
      domain,
      capability: mcpDomainCapabilities[domain],
      schema,
      isWrite: isWriteProcedure(procedure),
      isDestructive: DESTRUCTIVE_VERB.test(procedure),
      summary: typeof summary === "string" && summary.trim() ? summary.trim() : null,
    });
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (child === undefined) continue;
    walk(child, [...path, key], domain, found);
  }
}

/** Walks the shared contract so tools mirror the router's procedure tree. */
export function discoverMcpTools(): DiscoveredTool[] {
  const found: DiscoveredTool[] = [];
  for (const domain of EXPOSED_DOMAINS) {
    const node: unknown = (contractTree as UnknownRecord)[domain];
    if (node !== undefined) walk(node, [domain], domain, found);
  }
  return found;
}
