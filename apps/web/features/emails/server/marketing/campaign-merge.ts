import {
  parseMergeTokens,
  findMalformedMergeTokens,
  resolveMergeTokens,
  resolveMergeTokensInHtml,
  type MergeCustomValue,
} from "@systemcraft/shared";

/**
 * Send-time merge handling for a provider campaign.
 *
 * A provider campaign is created once and delivered by the provider to its
 * whole list, so one body goes to everyone. That means only workspace-wide
 * data (custom values) can be filled in here. A token that depends on the
 * recipient (`{{contact.*}}`, `{{custom_fields.*}}`) would reach customers as
 * literal braces, so the send is refused with a clear message instead. When a
 * per-recipient send path exists, it must call `resolveMergeTokens` /
 * `resolveMergeTokensInHtml` with that contact.
 */

export type CampaignContent = {
  subject: string;
  html: string;
  text: string | null;
};

export type CampaignMergeResult =
  { ok: true; content: CampaignContent } | { ok: false; error: string };

export function campaignHasMergeTokens(content: CampaignContent): boolean {
  return [content.subject, content.html, content.text ?? ""].some((value) =>
    value.includes("{{"),
  );
}

function sample(ids: string[]): string {
  const shown = [...new Set(ids)].slice(0, 3).map((id) => `{{${id}}}`);
  return shown.join(", ");
}

export function resolveCampaignMerge(
  content: CampaignContent,
  customValues: readonly MergeCustomValue[],
): CampaignMergeResult {
  const sources = [content.subject, content.html, content.text ?? ""];
  const tokens = sources.flatMap(parseMergeTokens);
  const perRecipient = tokens
    .filter((token) => token.namespace !== "custom_values")
    .map((token) => token.id);
  if (perRecipient.length > 0) {
    return {
      ok: false,
      error: `This email uses merge fields that depend on each recipient (${sample(perRecipient)}). A provider campaign can't fill them in yet, so they would reach customers as plain text. Remove them before sending.`,
    };
  }

  const options = { customValues, onMissing: "fallback" } as const;
  const resolved: CampaignContent = {
    subject: resolveMergeTokens(content.subject, {
      ...options,
      singleLine: true,
    }),
    html: resolveMergeTokensInHtml(content.html, options),
    text:
      content.text === null ? null : resolveMergeTokens(content.text, options),
  };
  const leftover = [resolved.subject, resolved.html, resolved.text ?? ""];
  const unknown = leftover.flatMap(parseMergeTokens).map((token) => token.id);
  const malformed = leftover.flatMap(findMalformedMergeTokens);
  if (unknown.length > 0 || malformed.length > 0) {
    const names = [...unknown.map((id) => `{{${id}}}`), ...malformed];
    return {
      ok: false,
      error: `This email has merge fields that don't exist (${names.slice(0, 3).join(", ")}). Fix or remove them before sending.`,
    };
  }
  return { ok: true, content: resolved };
}
