import {
  EMAIL_RECIPIENT_LIMIT,
  EMAIL_SUBJECT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  emailAddressSchema,
  emailFromNameSchema,
  hasHeaderBreak,
  validateMergeTokens,
  type AttachmentInput,
  type MergeCatalogGroup,
  type MergeNamespace,
} from "@systemcraft/shared";

/** What the composer hands to whoever sends the email. Empty optionals are left out. */
export type EmailSubmission = {
  subject: string;
  /** The plain-text version of the message. */
  body: string;
  /** The editor's HTML; the server sanitizes it before it is stored or sent. */
  bodyHtml: string;
  cc: string[];
  bcc: string[];
  /** Set only when it differs from the mailbox's own name. */
  fromName?: string;
  attachments: AttachmentInput[];
};

/** The email fields of the send requests, without empty Cc, Bcc or sender name. */
export function emailPayload(submission: EmailSubmission) {
  return {
    body: submission.body,
    ...(submission.bodyHtml ? { bodyHtml: submission.bodyHtml } : {}),
    ...(submission.cc.length ? { cc: submission.cc } : {}),
    ...(submission.bcc.length ? { bcc: submission.bcc } : {}),
    ...(submission.fromName ? { fromName: submission.fromName } : {}),
  };
}

/** Plain text as editor nodes: text runs with a line break wherever the text has one. */
export function textToEditorNodes(
  text: string,
): ({ type: "text"; text: string } | { type: "hardBreak" })[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line, index) => [
      ...(index > 0 ? [{ type: "hardBreak" as const }] : []),
      ...(line === "" ? [] : [{ type: "text" as const, text: line }]),
    ]);
}

export type EmailDraftIssue =
  | "subjectRequired"
  | "subjectTooLong"
  | "bodyRequired"
  | "bodyTooLong"
  | "subjectInvalid"
  | "recipientsInvalid"
  | "fromNameInvalid"
  | "unknownTokens";

export type EmailDraftCheck = {
  issues: EmailDraftIssue[];
  /** Tokens (`{{contact.nope}}`) or stray `{{...}}` that nothing can fill in. */
  badTokens: string[];
};

/**
 * What stops an email draft from being sent. A reply keeps its thread's
 * subject, so only a new email needs one. Merge tokens are checked against the
 * catalog; a namespace whose data could not load is not judged.
 */
export function checkEmailDraft(input: {
  mode: "new" | "reply";
  subject: string;
  body: string;
  hasAttachments: boolean;
  catalog: readonly MergeCatalogGroup[];
  skipNamespaces: readonly MergeNamespace[];
  cc?: readonly string[];
  bcc?: readonly string[];
  /** The sender name typed for this email; empty keeps the mailbox's. */
  fromName?: string;
}): EmailDraftCheck {
  const issues: EmailDraftIssue[] = [];
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (input.mode === "new") {
    if (subject.length === 0) issues.push("subjectRequired");
    else if (subject.length > EMAIL_SUBJECT_MAX_LENGTH) {
      issues.push("subjectTooLong");
    } else if (hasHeaderBreak(subject)) issues.push("subjectInvalid");
  }
  if (
    !recipientsValid(input.cc ?? []) ||
    !recipientsValid(input.bcc ?? [])
  ) {
    issues.push("recipientsInvalid");
  }
  const fromName = (input.fromName ?? "").trim();
  if (fromName !== "" && !emailFromNameSchema.safeParse(fromName).success) {
    issues.push("fromNameInvalid");
  }
  if (body.length === 0 && !input.hasAttachments) issues.push("bodyRequired");
  else if (body.length > MESSAGE_MAX_LENGTH) issues.push("bodyTooLong");

  const options = { skipNamespaces: input.skipNamespaces };
  const badTokens = [input.subject, input.body].flatMap((text) => {
    const result = validateMergeTokens(text, input.catalog, options);
    return [...result.unknown.map((token) => token.raw), ...result.malformed];
  });
  const unique = [...new Set(badTokens)];
  if (unique.length > 0) issues.push("unknownTokens");
  return { issues, badTokens: unique };
}

function recipientsValid(list: readonly string[]): boolean {
  return (
    list.length <= EMAIL_RECIPIENT_LIMIT &&
    list.every((address) => emailAddressSchema.safeParse(address).success)
  );
}

export type RecipientEntry = {
  /** The list after the entry, without repeats. */
  list: string[];
  /** Pieces that are not an email address. */
  invalid: string[];
  /** True when addresses were left out because the list is full. */
  full: boolean;
};

/**
 * Adds what was typed or pasted (one address, or several split by commas,
 * semicolons, spaces or line breaks) to a Cc or Bcc list. Valid addresses are
 * lowercased and listed once; the rest come back in `invalid` for the field to
 * keep, so nothing the person typed is lost.
 */
export function addRecipients(
  current: readonly string[],
  raw: string,
  limit: number = EMAIL_RECIPIENT_LIMIT,
): RecipientEntry {
  const list = [...current];
  const invalid: string[] = [];
  let full = false;
  for (const piece of raw.split(/[\s,;]+/)) {
    if (piece === "") continue;
    const parsed = emailAddressSchema.safeParse(piece);
    if (!parsed.success) {
      invalid.push(piece);
    } else if (!list.includes(parsed.data)) {
      if (list.length >= limit) full = true;
      else list.push(parsed.data);
    }
  }
  return { list, invalid, full };
}

export function canSendEmailDraft(check: EmailDraftCheck): boolean {
  return check.issues.length === 0;
}

/** A small, fixed set so the picker needs no emoji library. */
export const EMAIL_EMOJI = [
  "😀",
  "😊",
  "😉",
  "😍",
  "🙏",
  "👍",
  "👋",
  "🎉",
  "✅",
  "⭐",
  "❤️",
  "🔥",
  "💡",
  "📅",
  "📎",
  "📞",
] as const;
