export type MemberRole = "owner" | "admin" | "member";

export type RecipientCandidate = {
  role: MemberRole;
  roleId: string | null;
};

// Mirrors `builtInCapabilities` in @systemcraft/shared: every built-in
// workspace role currently grants `conversations.manage`. @systemcraft/db does
// not depend on that package, so custom roles are read from Postgres instead.
const BUILT_IN_MANAGERS = new Set<MemberRole>(["owner", "admin", "member"]);

export function isNotificationRecipient(
  member: RecipientCandidate,
  customCapabilities: readonly string[] | null,
): boolean {
  if (member.roleId) {
    return (customCapabilities ?? []).includes("conversations.manage");
  }
  return BUILT_IN_MANAGERS.has(member.role);
}
