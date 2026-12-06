/** Shared classification of oRPC procedure names as reads or writes. */

const READ_NAMES =
  /^(get|list|domainList|driveList|driveStatus|globalSettingsGet|selfServiceAvailability|templates|versions|overview|analytics|history|presence|presenceLeft|scopes|unreadCount|storageUsage|lookup|isSuperadmin|me|capabilities|profile|folderPath|downloadUrl|sealEvents|select|aiDraft|test|testConnection|validate|preview|search|estimate|availability|status|find|can)(?=$|[A-Z])/;

/**
 * Read-looking names that cause side effects: `testStep` makes a real outbound
 * request and `aiDraft` spends model tokens, so both need the write capability.
 */
const FORCE_WRITE = new Set([
  "getLink",
  "getManageLink",
  "emptyTrash",
  "buyPhoneNumber",
  "startOutboundCall",
  "startWebCall",
  "endWebCall",
  "webCallTurn",
  "listModels",
  "presence",
  "presenceLeft",
  "testStep",
  "aiDraft",
]);

export function isMutatingProcedure(name: string): boolean {
  return FORCE_WRITE.has(name) || !READ_NAMES.test(name);
}
