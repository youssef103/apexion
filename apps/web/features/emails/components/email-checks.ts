import {
  findMergeTokensInUrlOrigin,
  parseMergeTokens,
  validateMergeTokens,
  type EmailDocumentStyle,
  type EmailLeafBlock,
  type EmailTemplateBlock,
  type MergeCatalogGroup,
  type MergeNamespace,
} from "@systemcraft/shared";

/**
 * Pre-send checks over a block document. Pure and synchronous so the panel can
 * recompute on every edit. Messages and remediation text live in i18n under
 * `marketing.emails.checks.<code>.{title,fix}`.
 */

export type EmailCheckCode =
  | "emptyDocument"
  | "imageAlt"
  | "imageUrl"
  | "imageWide"
  | "buttonLabel"
  | "buttonUrl"
  | "invalidLink"
  | "insecureLink"
  | "emptyText"
  | "plainText"
  | "mergeUnknown"
  | "mergeMalformed"
  | "mergeLinkOrigin"
  | "mergePerRecipient";

export type EmailCheck = {
  code: EmailCheckCode;
  severity: "error" | "warning";
  blockId?: string;
  blockType?: EmailLeafBlock["type"];
  /** Interpolation values for the message, e.g. the estimated image width. */
  params?: Record<string, string | number>;
};

/**
 * What merge fields are checked against. `skipNamespaces` lists the custom
 * namespaces that could not be loaded, so they are never judged.
 */
export type EmailMergeCatalog = {
  groups: readonly MergeCatalogGroup[];
  skipNamespaces?: readonly MergeNamespace[];
};

/** Shown in the fix text of a malformed merge field. */
const MERGE_EXAMPLE = "{{contact.first_name}}";

function mergeChecks(
  texts: readonly string[],
  catalog: EmailMergeCatalog | undefined,
  base: Pick<EmailCheck, "blockId" | "blockType">,
): EmailCheck[] {
  if (!catalog) return [];
  const unknown = new Set<string>();
  const malformed = new Set<string>();
  for (const text of texts) {
    const result = validateMergeTokens(text, catalog.groups, {
      skipNamespaces: catalog.skipNamespaces,
    });
    for (const issue of result.unknown) unknown.add(issue.raw);
    for (const raw of result.malformed) malformed.add(raw);
  }
  const out: EmailCheck[] = [];
  if (unknown.size > 0) {
    out.push({
      ...base,
      code: "mergeUnknown",
      severity: "error",
      params: { fields: [...unknown].slice(0, 3).join(", ") },
    });
  }
  if (malformed.size > 0) {
    out.push({
      ...base,
      code: "mergeMalformed",
      severity: "error",
      params: {
        fields: [...malformed].slice(0, 3).join(", "),
        example: MERGE_EXAMPLE,
      },
    });
  }
  return out;
}

/** Widest image that renders reliably across clients (Outlook, older Gmail). */
export const SAFE_IMAGE_WIDTH_PX = 600;
const CONTENT_PADDING_PX = 48;
const DEFAULT_WIDTH_PX = 600;

type UrlState = "empty" | "invalid" | "insecure" | "ok";

export function classifyUrl(value: string): UrlState {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  try {
    const { protocol } = new URL(trimmed);
    if (protocol === "https:") return "ok";
    if (protocol === "http:") return "insecure";
    return "invalid";
  } catch {
    return "invalid";
  }
}

function checkLeaf(
  block: EmailLeafBlock,
  contentWidth: number,
  columnCount: number,
  merge?: EmailMergeCatalog,
): EmailCheck[] {
  const base = { blockId: block.id, blockType: block.type } as const;
  const out: EmailCheck[] = [];
  const link = (url: string, empty: EmailCheckCode) => {
    // A merge field in the scheme or host would let data pick the destination.
    if (findMergeTokensInUrlOrigin(url).length > 0) {
      out.push({ ...base, code: "mergeLinkOrigin", severity: "error" });
      return;
    }
    const state = classifyUrl(url);
    if (state === "empty")
      out.push({ ...base, code: empty, severity: "error" });
    else if (state === "invalid") {
      out.push({ ...base, code: "invalidLink", severity: "error" });
    } else if (state === "insecure") {
      out.push({ ...base, code: "insecureLink", severity: "warning" });
    }
  };
  switch (block.type) {
    case "button":
      if (!block.label.trim()) {
        out.push({ ...base, code: "buttonLabel", severity: "error" });
      }
      link(block.url, "buttonUrl");
      break;
    case "image": {
      link(block.url, "imageUrl");
      if (!block.alt.trim()) {
        out.push({ ...base, code: "imageAlt", severity: "warning" });
      }
      const space = Math.max(contentWidth - CONTENT_PADDING_PX, 0);
      const cell = columnCount > 1 ? space / columnCount : space;
      const estimated = Math.round((cell * block.width) / 100);
      if (estimated > SAFE_IMAGE_WIDTH_PX) {
        out.push({
          ...base,
          code: "imageWide",
          severity: "warning",
          params: { width: estimated, max: SAFE_IMAGE_WIDTH_PX },
        });
      }
      break;
    }
    case "heading":
    case "text":
    case "quote":
      if (!block.text.trim()) {
        out.push({ ...base, code: "emptyText", severity: "warning" });
      } else if (block.type === "text" && /http:\/\//i.test(block.text)) {
        out.push({ ...base, code: "insecureLink", severity: "warning" });
      }
      break;
    case "list":
      if (!block.items.some((item) => item.trim())) {
        out.push({ ...base, code: "emptyText", severity: "warning" });
      }
      break;
    case "divider":
    case "spacer":
      break;
    default: {
      const neverBlock: never = block;
      return neverBlock;
    }
  }
  out.push(...mergeChecks(leafTexts(block), merge, base));
  return out;
}

/** Every editable string of a block that may hold merge fields. */
function leafTexts(block: EmailLeafBlock): string[] {
  switch (block.type) {
    case "heading":
    case "text":
      return [block.text];
    case "button":
      return [block.label, block.url];
    case "image":
      return [block.alt, block.url];
    case "quote":
      return [block.text, block.author];
    case "list":
      return block.items;
    case "divider":
    case "spacer":
      return [];
  }
}

export function runEmailChecks(input: {
  blocks: readonly EmailTemplateBlock[];
  style?: EmailDocumentStyle;
  plainText: string;
  /** The campaign's subject and preview text, checked for merge fields. */
  subject?: string;
  previewText?: string;
  /** When given, merge fields are validated against it. */
  merge?: EmailMergeCatalog;
}): EmailCheck[] {
  const width = input.style?.width ?? DEFAULT_WIDTH_PX;
  if (input.blocks.length === 0) {
    return [{ code: "emptyDocument", severity: "error" }];
  }
  const checks = input.blocks.flatMap((block): EmailCheck[] => {
    if (block.type === "columns") {
      return block.cells.flatMap((cell) =>
        cell.flatMap((child) =>
          checkLeaf(child, width, block.cells.length, input.merge),
        ),
      );
    }
    return checkLeaf(block, width, 1, input.merge);
  });
  if (!input.plainText.trim()) {
    checks.push({ code: "plainText", severity: "warning" });
  }
  if (input.merge) {
    const texts = [
      input.subject ?? "",
      input.previewText ?? "",
      input.plainText,
      ...input.blocks.flatMap((block) =>
        (block.type === "columns" ? block.cells.flat() : [block]).flatMap(
          leafTexts,
        ),
      ),
    ];
    const perRecipient = new Set(
      texts
        .flatMap(parseMergeTokens)
        .filter((token) => token.namespace !== "custom_values")
        .map((token) => token.raw),
    );
    // Provider campaigns are one body for the whole list, so these are filled
    // for previews and test sends but cannot be filled per recipient yet.
    if (perRecipient.size > 0) {
      checks.push({
        code: "mergePerRecipient",
        severity: "warning",
        params: { fields: [...perRecipient].slice(0, 3).join(", ") },
      });
    }
  }
  // Document-level fields: no block to jump to.
  checks.push(
    ...mergeChecks(
      [input.subject ?? "", input.previewText ?? "", input.plainText],
      input.merge,
      {},
    ),
  );
  // Errors first so they are never buried under warnings.
  return checks.sort(
    (a, b) => Number(b.severity === "error") - Number(a.severity === "error"),
  );
}

/** Loose single-address check for the test-send field (the server must re-validate). */
export function isPlausibleEmailAddress(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length <= 254 &&
    /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(
      trimmed,
    )
  );
}
