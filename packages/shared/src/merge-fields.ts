/**
 * Merge fields: `{{contact.first_name}}`, `{{custom_fields.<slug>}}`,
 * `{{custom_values.<key>}}`, each with an optional fallback written
 * `{{contact.first_name | there}}`.
 *
 * One module owns the syntax for every surface (email builder, AI prompts,
 * page builder, forms). Pure and dependency free, so the same code runs in the
 * browser (preview, checks, picker) and on the server (test send, send time).
 *
 * Safety rules the resolver enforces:
 * - It is a single pass: an inserted value is never scanned for tokens again.
 * - `html` mode escapes every inserted value; `url` mode percent-encodes it, so
 *   a value can never open a tag, close an attribute or change a URL scheme.
 * - Unknown tokens (a typo, a deleted field) are left exactly as written.
 */

export const MERGE_NAMESPACES = [
  "contact",
  "custom_fields",
  "custom_values",
] as const;
export type MergeNamespace = (typeof MERGE_NAMESPACES)[number];

/**
 * The standard contact tokens. Every one maps to data a CRM contact really
 * has. `first_name` and `last_name` are derived from the single stored `name`
 * (first word, and the rest), because contacts have no separate name parts.
 */
export const CONTACT_MERGE_KEYS = [
  "first_name",
  "last_name",
  "full_name",
  "email",
  "phone",
  "company",
  "job_title",
  "source",
  "time_zone",
  "date_of_birth",
] as const;
export type ContactMergeKey = (typeof CONTACT_MERGE_KEYS)[number];

export const MERGE_KEY_MAX_LENGTH = 120;
export const MERGE_FALLBACK_MAX_LENGTH = 200;

// The key alphabet is the custom value key rule (letters, digits, `_`, `.`,
// `-`), which is also a superset of a custom field slug (kebab-case).
const TOKEN_SOURCE = String.raw`\{\{\s*([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z0-9_.-]{1,${MERGE_KEY_MAX_LENGTH}})\s*(?:\|([^{}]{0,${MERGE_FALLBACK_MAX_LENGTH}}))?\}\}`;
const ANY_BRACES_SOURCE = String.raw`\{\{[^{}]*\}\}`;

/** A fresh global regex (a shared one would carry `lastIndex` between callers). */
export function createMergeTokenRegex(): RegExp {
  return new RegExp(TOKEN_SOURCE, "g");
}

export type MergeToken = {
  /** The token exactly as written, including braces and fallback. */
  raw: string;
  start: number;
  end: number;
  /** Lower-cased namespace. */
  namespace: string;
  key: string;
  /** `namespace.key`, the identity of a token without its fallback. */
  id: string;
  fallback: string | null;
};

function toToken(match: RegExpMatchArray): MergeToken {
  const namespace = match[1]!.toLowerCase();
  const key = match[2]!;
  const fallback = match[3]?.trim() ? match[3].trim() : null;
  const start = match.index ?? 0;
  return {
    raw: match[0],
    start,
    end: start + match[0].length,
    namespace,
    key,
    id: `${namespace}.${key}`,
    fallback,
  };
}

/** Every well-formed token in order of appearance. */
export function parseMergeTokens(text: string): MergeToken[] {
  if (!text.includes("{{")) return [];
  return Array.from(text.matchAll(createMergeTokenRegex()), toToken);
}

/** The distinct token ids (`contact.first_name`) of a text, in first-seen order. */
export function extractMergeTokens(text: string): string[] {
  return [...new Set(parseMergeTokens(text).map((token) => token.id))];
}

/** Rebuilds `text` with each well-formed token replaced by `replace(token)`. */
function replaceTokens(
  text: string,
  replace: (token: MergeToken) => string,
): string {
  let out = "";
  let last = 0;
  for (const token of parseMergeTokens(text)) {
    out += text.slice(last, token.start) + replace(token);
    last = token.end;
  }
  return out + text.slice(last);
}

/** `{{contact.first_name}}` or, with a fallback, `{{contact.first_name | there}}`. */
export function formatMergeToken(id: string, fallback?: string | null): string {
  const clean = fallback
    ?.replace(/[{}|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean ? `{{${id} | ${clean}}}` : `{{${id}}}`;
}

// ---------------------------------------------------------------------------
// Data shapes (structural, so a `CrmContact`, `CrmCustomField` or `CustomValue`
// from the API can be passed as is)

export type MergeContact = {
  name?: string | null;
  jobTitle?: string | null;
  source?: string | null;
  timeZone?: string | null;
  dateOfBirth?: string | null;
  companyName?: string | null;
  emails?: readonly { value: string; position?: number }[];
  phones?: readonly { value: string; position?: number }[];
  customValues?: readonly { fieldId: string; value: string | null }[];
};

export type MergeCustomField = {
  id: string;
  /** Kebab-case, server-owned: the token key. */
  slug: string;
  name: string;
  type?: string;
  options?: readonly string[] | null;
  archivedAt?: string | null;
};

export type MergeCustomValue = {
  key: string;
  name?: string;
  value: string;
  folderName?: string | null;
};

export type MergeContext = {
  contact?: MergeContact | null;
  customFields?: readonly MergeCustomField[];
  customValues?: readonly MergeCustomValue[];
};

function primary(
  entries: readonly { value: string; position?: number }[] | undefined,
): string | null {
  if (!entries || entries.length === 0) return null;
  const sorted = [...entries].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  return sorted[0]?.value ?? null;
}

function splitName(name: string | null | undefined): {
  first: string | null;
  last: string | null;
} {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return {
    first: parts[0] ?? null,
    last: parts.length > 1 ? parts.slice(1).join(" ") : null,
  };
}

function contactValue(
  contact: MergeContact | null | undefined,
  key: ContactMergeKey,
): string | null {
  if (!contact) return null;
  switch (key) {
    case "first_name":
      return splitName(contact.name).first;
    case "last_name":
      return splitName(contact.name).last;
    case "full_name":
      return contact.name?.trim() || null;
    case "email":
      return primary(contact.emails);
    case "phone":
      return primary(contact.phones);
    case "company":
      return contact.companyName ?? null;
    case "job_title":
      return contact.jobTitle ?? null;
    case "source":
      return contact.source ?? null;
    case "time_zone":
      return contact.timeZone ?? null;
    case "date_of_birth":
      return contact.dateOfBirth ?? null;
  }
}

function isContactKey(key: string): key is ContactMergeKey {
  return (CONTACT_MERGE_KEYS as readonly string[]).includes(key);
}

export type MergeLookup =
  { known: false } | { known: true; value: string | null };

/**
 * Looks one token up. `known: false` means the namespace or key does not exist
 * (leave the token alone); `value: null` means it exists but this contact has
 * no value for it (apply the missing-value policy).
 */
export function lookupMergeValue(
  token: Pick<MergeToken, "namespace" | "key">,
  context: MergeContext,
): MergeLookup {
  const clean = (value: string | null | undefined) =>
    value && value.trim() ? value : null;
  switch (token.namespace) {
    case "contact": {
      const key = token.key.toLowerCase();
      if (!isContactKey(key)) return { known: false };
      return { known: true, value: clean(contactValue(context.contact, key)) };
    }
    case "custom_fields": {
      const field = context.customFields?.find(
        (entry) => entry.slug === token.key,
      );
      if (!field) return { known: false };
      const stored = context.contact?.customValues?.find(
        (entry) => entry.fieldId === field.id,
      );
      return { known: true, value: clean(stored?.value) };
    }
    case "custom_values": {
      const value = context.customValues?.find(
        (entry) => entry.key === token.key,
      );
      if (!value) return { known: false };
      return { known: true, value: clean(value.value) };
    }
    default:
      return { known: false };
  }
}

// ---------------------------------------------------------------------------
// Catalog

export type MergeCatalogItem = {
  /** `contact.first_name` */
  id: string;
  namespace: MergeNamespace;
  key: string;
  /** What gets inserted: `{{contact.first_name}}`. */
  token: string;
  /** Readable label. User data (field and value names) for custom groups. */
  label: string;
  /** i18n key under `marketing.mergeFields.contact` for the standard items. */
  labelKey?: ContactMergeKey;
  /** A representative value, shown in the picker and used by previews. */
  sample?: string;
};

export type MergeCatalogGroup = {
  id: MergeNamespace;
  label: string;
  items: MergeCatalogItem[];
};

const STANDARD_LABELS: Record<ContactMergeKey, string> = {
  first_name: "First name",
  last_name: "Last name",
  full_name: "Full name",
  email: "Email",
  phone: "Phone",
  company: "Company",
  job_title: "Job title",
  source: "Source",
  time_zone: "Time zone",
  date_of_birth: "Date of birth",
};

/** A generic sample contact, used when no real contact is chosen. */
export const GENERIC_MERGE_CONTACT: MergeContact = {
  name: "Alex Morgan",
  jobTitle: "Operations lead",
  source: "Website",
  timeZone: "UTC",
  dateOfBirth: "1990-04-12",
  companyName: "Acme Inc.",
  emails: [{ value: "alex.morgan@example.com", position: 0 }],
  phones: [{ value: "+1 555 0100", position: 0 }],
};

function sampleForField(field: MergeCustomField): string {
  switch (field.type) {
    case "select":
      return field.options?.[0] ?? field.name;
    case "number":
      return "42";
    case "date":
      return "2025-01-15";
    default:
      return field.name;
  }
}

/** The generic contact plus a plausible value for each active custom field. */
export function buildSampleContact(
  customFields: readonly MergeCustomField[] = [],
): MergeContact {
  return {
    ...GENERIC_MERGE_CONTACT,
    customValues: customFields
      .filter((field) => !field.archivedAt)
      .map((field) => ({ fieldId: field.id, value: sampleForField(field) })),
  };
}

function shorten(value: string, max = 60): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

const GROUP_LABELS: Record<MergeNamespace, string> = {
  contact: "Contact",
  custom_fields: "Custom fields",
  custom_values: "Custom values",
};

/**
 * The tokens a person may insert. The contact group is always present; the
 * custom groups appear only when they have items. Archived fields are left
 * out (they cannot be set any more), though existing tokens still resolve.
 */
export function buildMergeCatalog(input: {
  customFields?: readonly MergeCustomField[];
  customValues?: readonly MergeCustomValue[];
}): MergeCatalogGroup[] {
  const sample = GENERIC_MERGE_CONTACT;
  const contactItems = CONTACT_MERGE_KEYS.map((key): MergeCatalogItem => ({
    id: `contact.${key}`,
    namespace: "contact",
    key,
    token: `{{contact.${key}}}`,
    label: STANDARD_LABELS[key],
    labelKey: key,
    sample: contactValue(sample, key) ?? undefined,
  }));
  const groups: MergeCatalogGroup[] = [
    { id: "contact", label: GROUP_LABELS.contact, items: contactItems },
  ];

  const fields = (input.customFields ?? [])
    .filter((field) => !field.archivedAt && field.slug)
    .map((field): MergeCatalogItem => ({
      id: `custom_fields.${field.slug}`,
      namespace: "custom_fields",
      key: field.slug,
      token: `{{custom_fields.${field.slug}}}`,
      label: field.name,
      sample: shorten(sampleForField(field)),
    }));
  if (fields.length > 0) {
    groups.push({
      id: "custom_fields",
      label: GROUP_LABELS.custom_fields,
      items: fields,
    });
  }

  const values = (input.customValues ?? []).map((value): MergeCatalogItem => ({
    id: `custom_values.${value.key}`,
    namespace: "custom_values",
    key: value.key,
    token: `{{custom_values.${value.key}}}`,
    label: value.name?.trim() || value.key,
    sample: value.value.trim() ? shorten(value.value) : undefined,
  }));
  if (values.length > 0) {
    groups.push({
      id: "custom_values",
      label: GROUP_LABELS.custom_values,
      items: values,
    });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Resolving

export type MergeMode = "text" | "html" | "url";
export type MergeOnMissing = "fallback" | "keep" | "empty";

export type ResolveMergeOptions = MergeContext & {
  /**
   * `text`: plain text. `html`: the value is HTML-escaped. `url`: the value is
   * percent-encoded (for the inside of an `href`/`src`). Default `text`.
   */
  mode?: MergeMode;
  /**
   * What a known token with no value becomes. `fallback` (default): its
   * `| fallback`, else nothing. `keep`: the token text. `empty`: nothing.
   */
  onMissing?: MergeOnMissing;
  /** Collapse every run of whitespace and control character to one space. */
  singleLine?: boolean;
};

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Undoes exactly the escapes `escapeHtml` produces (and numeric `{`/`}`). */
function decodeBasicEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function encodeUrlPart(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function insert(
  value: string,
  mode: MergeMode,
  singleLine: boolean,
  fromHtmlSource: boolean,
): string {
  let text = value.replace(CONTROL_CHARS, "");
  if (fromHtmlSource) text = decodeBasicEntities(text);
  if (singleLine) text = text.replace(/\s+/g, " ").trim();
  if (mode === "url") return encodeUrlPart(text);
  if (mode === "html") {
    // Neutralize braces so a later pass can never treat the value as a token.
    return escapeHtml(text).replace(/\{\{/g, "&#123;&#123;");
  }
  return text;
}

/**
 * Replaces every known token. Unknown tokens, and (with `onMissing: "keep"`)
 * tokens without a value, stay exactly as written.
 */
export function resolveMergeTokens(
  text: string,
  options: ResolveMergeOptions = {},
): string {
  if (!text.includes("{{")) return text;
  const mode = options.mode ?? "text";
  const onMissing = options.onMissing ?? "fallback";
  const singleLine = options.singleLine ?? false;
  const fromHtml = mode !== "text";
  return replaceTokens(text, (token) => {
    const found = lookupMergeValue(token, options);
    if (!found.known) return token.raw;
    if (found.value !== null) {
      return insert(found.value, mode, singleLine, false);
    }
    if (onMissing === "keep") return token.raw;
    if (onMissing === "empty" || token.fallback === null) return "";
    return insert(token.fallback, mode, singleLine, fromHtml);
  });
}

const URL_ATTRIBUTE = /(\s(?:href|src)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;

/**
 * Resolves a whole HTML document: tokens in text and ordinary attributes are
 * HTML-escaped, tokens inside `href`/`src` are percent-encoded.
 */
export function resolveMergeTokensInHtml(
  html: string,
  options: Omit<ResolveMergeOptions, "mode"> = {},
): string {
  if (!html.includes("{{")) return html;
  let out = "";
  let last = 0;
  for (const match of html.matchAll(URL_ATTRIBUTE)) {
    const start = match.index ?? 0;
    out += resolveMergeTokens(html.slice(last, start), {
      ...options,
      mode: "html",
    });
    const quote = match[2] !== undefined ? '"' : "'";
    const value = match[2] ?? match[3] ?? "";
    out += `${match[1]}${quote}${resolveMergeTokens(value, { ...options, mode: "url" })}${quote}`;
    last = start + match[0].length;
  }
  return (
    out + resolveMergeTokens(html.slice(last), { ...options, mode: "html" })
  );
}

// ---------------------------------------------------------------------------
// Validating

export type MergeIssue = MergeToken & {
  reason: "unknownNamespace" | "unknownKey";
};

export type MergeValidation = {
  ok: boolean;
  tokens: MergeToken[];
  /** Well-formed tokens that name nothing the catalog offers. */
  unknown: MergeIssue[];
  /** `{{...}}` that is not a token at all, such as `{{first_name}}`. */
  malformed: string[];
};

/** `{{...}}` spans that the token grammar rejects. */
export function findMalformedMergeTokens(text: string): string[] {
  if (!text.includes("{{")) return [];
  const valid = new Set(parseMergeTokens(text).map((token) => token.start));
  return Array.from(text.matchAll(new RegExp(ANY_BRACES_SOURCE, "g")))
    .filter((match) => !valid.has(match.index ?? 0))
    .map((match) => match[0]);
}

/**
 * Checks a text against the catalog. `skipNamespaces` lists namespaces whose
 * data could not be loaded (no permission, request failed): their keys are
 * not judged, so a missing list never produces false alarms.
 */
export function validateMergeTokens(
  text: string,
  catalog: readonly MergeCatalogGroup[],
  options: { skipNamespaces?: readonly MergeNamespace[] } = {},
): MergeValidation {
  const known = new Set(
    catalog.flatMap((group) => group.items.map((item) => item.id)),
  );
  const skip = new Set<string>(options.skipNamespaces ?? []);
  const tokens = parseMergeTokens(text);
  const unknown: MergeIssue[] = [];
  for (const token of tokens) {
    if (!(MERGE_NAMESPACES as readonly string[]).includes(token.namespace)) {
      unknown.push({ ...token, reason: "unknownNamespace" });
      continue;
    }
    if (skip.has(token.namespace)) continue;
    const lookup =
      token.namespace === "contact"
        ? `contact.${token.key.toLowerCase()}`
        : token.id;
    if (!known.has(lookup)) unknown.push({ ...token, reason: "unknownKey" });
  }
  const malformed = findMalformedMergeTokens(text);
  return {
    ok: unknown.length === 0 && malformed.length === 0,
    tokens,
    unknown,
    malformed,
  };
}

/**
 * Tokens that sit in the scheme, host or port of a URL. A visitor's data must
 * never pick where a link goes, so these are an error wherever a URL is typed.
 */
export function findMergeTokensInUrlOrigin(url: string): MergeToken[] {
  const tokens = parseMergeTokens(url);
  if (tokens.length === 0) return [];
  const trimmed = url.trimStart();
  const offset = url.length - trimmed.length;
  const schemeEnd = trimmed.indexOf("://");
  const originEnd = (() => {
    if (schemeEnd < 0) return trimmed.length;
    const rest = trimmed.slice(schemeEnd + 3);
    const slash = rest.search(/[/?#]/);
    return slash < 0 ? trimmed.length : schemeEnd + 3 + slash;
  })();
  // Without `://` the whole value is scheme/host-like unless it is a path.
  const pathLike = schemeEnd < 0 && /^[/?#]/.test(trimmed);
  if (pathLike) return [];
  return tokens.filter((token) => token.start - offset < originEnd);
}

// ---------------------------------------------------------------------------
// Text helpers for generated and edited copy (AI, truncation)

/** Cuts to `max` characters without ever splitting a token in half. */
export function truncateKeepingMergeTokens(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = max;
  for (const token of parseMergeTokens(text)) {
    if (token.start < cut && token.end > cut) {
      cut = token.start;
      break;
    }
  }
  return text.slice(0, cut);
}

function tidy(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.!?;:])/g, "$1")
    .replace(/[ \t]+$/gm, "");
}

/**
 * Removes tokens that must not appear (an SEO title cannot be personalized):
 * each becomes its fallback, or nothing.
 */
export function stripMergeTokens(text: string): string {
  if (!text.includes("{{")) return text;
  const withoutTokens = replaceTokens(text, (token) => token.fallback ?? "");
  return tidy(withoutTokens.replace(new RegExp(ANY_BRACES_SOURCE, "g"), ""));
}

/**
 * For model output: keeps tokens whose id is allowed, replaces any other
 * (an invented `{{contact.nickname}}`) by its fallback or nothing, and drops
 * malformed `{{...}}` spans.
 */
export function neutralizeMergeTokens(
  text: string,
  allowedIds: ReadonlySet<string>,
): string {
  if (!text.includes("{{")) return text;
  let changed = false;
  let out = "";
  let last = 0;
  const spans = Array.from(
    text.matchAll(new RegExp(ANY_BRACES_SOURCE, "g")),
  ).map((match) => {
    const tokens = parseMergeTokens(match[0]);
    const token =
      tokens.length === 1 && tokens[0]!.raw === match[0] ? tokens[0]! : null;
    return { match, token };
  });
  for (const { match, token } of spans) {
    const start = match.index ?? 0;
    out += text.slice(last, start);
    last = start + match[0].length;
    if (token && allowedIds.has(token.id)) {
      out += match[0];
    } else {
      changed = true;
      out += token?.fallback ?? "";
    }
  }
  out += text.slice(last);
  return changed ? tidy(out) : out;
}

/** The text after the first `|` of a `{{...}}` span that is not a valid token. */
function looseFallback(span: string): string | null {
  const bar = span.indexOf("|");
  if (bar < 0) return null;
  const value = span.slice(bar + 1, -2).trim();
  return value || null;
}

/**
 * After a model rewrote or translated `original` into `edited`, makes sure the
 * tokens survived. Returns the text to use, or `null` when the tokens cannot
 * be reconciled (the caller should treat the answer as invalid).
 *
 * - Same tokens (any order, fallback text may differ): `edited` as is.
 * - A token was mangled (renamed, translated, reformatted): it is replaced by
 *   the original it replaced, when the counts line up. A translated fallback is
 *   kept where the original had one.
 */
export function restoreMergeTokens(
  original: string,
  edited: string,
): string | null {
  const wanted = spansOf(original);
  const found = spansOf(edited).map((span) => ({ ...span, ok: false }));

  const remaining = new Map<string, number>();
  for (const span of wanted) {
    remaining.set(span.key, (remaining.get(span.key) ?? 0) + 1);
  }
  for (const span of found) {
    const left = remaining.get(span.key) ?? 0;
    if (left > 0) {
      remaining.set(span.key, left - 1);
      span.ok = true;
    }
  }
  const unmatched = wanted.filter((span) => {
    const left = remaining.get(span.key) ?? 0;
    if (left <= 0) return false;
    remaining.set(span.key, left - 1);
    return true;
  });
  const mangled = found.filter((span) => !span.ok);
  if (mangled.length !== unmatched.length) return null;
  if (mangled.length === 0) return edited;

  let out = "";
  let last = 0;
  let next = 0;
  for (const span of found) {
    out += edited.slice(last, span.start);
    last = span.end;
    if (span.ok) {
      out += span.raw;
      continue;
    }
    const source = unmatched[next++]!;
    out +=
      source.id === null
        ? source.raw
        : formatMergeToken(
            source.id,
            source.fallback === null
              ? null
              : (span.fallback ?? looseFallback(span.raw) ?? source.fallback),
          );
  }
  return out + edited.slice(last);
}

type Span = {
  raw: string;
  start: number;
  end: number;
  /** Identity: the token id, or the raw text of a malformed `{{...}}`. */
  key: string;
  id: string | null;
  fallback: string | null;
};

/** Every `{{...}}` span, well-formed or not. */
function spansOf(text: string): Span[] {
  return Array.from(text.matchAll(new RegExp(ANY_BRACES_SOURCE, "g"))).map(
    (match) => {
      const start = match.index ?? 0;
      const parsed = parseMergeTokens(match[0]);
      const token =
        parsed.length === 1 && parsed[0]!.raw === match[0] ? parsed[0]! : null;
      return {
        raw: match[0],
        start,
        end: start + match[0].length,
        key: token ? token.id : match[0],
        id: token ? token.id : null,
        fallback: token ? token.fallback : null,
      };
    },
  );
}
