import {
  EMAIL_SUBJECT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  resolveMergeTokens,
  truncateKeepingMergeTokens,
  type MergeContext,
} from "@systemcraft/shared";

/**
 * Fills the merge tokens of an outgoing email on the server, from the contact
 * and workspace data it loads itself. The text is plain, so values go in as
 * text. A token with no value becomes its fallback (or nothing); a token that
 * names nothing is left as written. The result is cut to the stored limits.
 */
export function resolveOutgoingEmail(
  input: { subject?: string; body: string },
  merge: MergeContext,
): { subject?: string; body: string } {
  const options = { ...merge, mode: "text", onMissing: "fallback" } as const;
  const body = resolveMergeTokens(input.body, options).trim();
  const resolved = { body: body.slice(0, MESSAGE_MAX_LENGTH) };
  if (input.subject === undefined) return resolved;
  const subject = resolveMergeTokens(input.subject, {
    ...options,
    singleLine: true,
  });
  return {
    ...resolved,
    subject: truncateKeepingMergeTokens(subject, EMAIL_SUBJECT_MAX_LENGTH),
  };
}
