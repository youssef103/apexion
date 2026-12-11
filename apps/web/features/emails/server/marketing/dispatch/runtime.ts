import "server-only";
import { listCustomFields, listCustomValues } from "@systemcraft/db";
import { withPreheader } from "@systemcraft/shared";
import { htmlToPlainText } from "@/features/mailboxes/send";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "@/lib/marketing/connectors/registry";
import { parseFeed } from "@/lib/marketing/social/rss";
import { safeFetchText } from "@/lib/marketing/social/safe-fetch";
import { campaignHasMergeTokens, resolveCampaignMerge } from "../campaign-merge";
import { personalizeCampaignContent } from "../campaign-personalize";
import { mailchimpResendToNonOpeners } from "../provider-capabilities";
import { dispatchChannel } from "./channels";
import { runEmailDispatchTick, type DispatchTickReport } from "./engine";
import { dispatchStore } from "./store";
import type { DispatchDeps } from "./types";

/**
 * Checks merge fields (every token must exist), adds the preheader and the
 * plain-text part. Recipient fields stay as written: `personalize` fills them
 * in for each recipient at send time.
 */
export async function prepareDispatchContent(
  workspaceId: string,
  content: { subject: string; html: string; text: string | null; previewText: string | null },
): Promise<{ ok: true; content: { subject: string; html: string; text: string } } | { ok: false; error: string }> {
  let merged = { subject: content.subject, html: content.html, text: content.text };
  if (campaignHasMergeTokens(merged)) {
    const [customValues, customFields] = await Promise.all([listCustomValues(workspaceId), listCustomFields(workspaceId)]);
    const result = resolveCampaignMerge(merged, customValues, { recipient: { customFields } });
    if (!result.ok) return result;
    merged = result.content;
  }
  return {
    ok: true,
    content: {
      subject: merged.subject,
      html: withPreheader(merged.html, content.previewText),
      text: merged.text?.trim() ? merged.text : htmlToPlainText(merged.html),
    },
  };
}

/** Feed items through the SSRF-safe fetcher (public addresses only). */
export async function fetchEmailFeed(url: string) {
  return parseFeed(await safeFetchText(url), 20);
}

const deps: DispatchDeps = {
  store: dispatchStore,
  channelFor: dispatchChannel,
  prepareContent: prepareDispatchContent,
  personalize: (workspaceId, recipient, content) => personalizeCampaignContent(workspaceId, recipient, content),
  fetchFeed: fetchEmailFeed,
  async providerResend(workspaceId, campaign, subject) {
    if (campaign.provider !== "mailchimp" || !campaign.providerCampaignId) {
      throw new Error("Resending to non-openers needs a campaign sent through Mailchimp.");
    }
    const auth = await resolveConnectorAuth(workspaceId, "mailchimp", CREDENTIAL_KIND.email);
    if (!auth) throw new Error("Reconnect Mailchimp in Settings to resend this campaign.");
    return mailchimpResendToNonOpeners(auth, {
      providerCampaignId: campaign.providerCampaignId,
      subject,
    });
  },
  now: () => Date.now(),
  log: (event, data) => console.error(JSON.stringify({ event, ...data })),
};

/** The scheduled email send tick (called by the Neon `email-dispatch` schedule). */
export function runEmailDispatch(): Promise<DispatchTickReport> {
  return runEmailDispatchTick(deps);
}
