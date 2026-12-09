import type { MailboxSendPurpose } from "@systemcraft/shared";

export type BudgetSettings = {
  dailySendLimit: number;
  campaignSharePercent: number;
};
export type BudgetUsage = { total: number; campaign: number };

/** Campaign messages a full day allows; the rest stays for 1:1 mail. */
export function campaignDailyCap(settings: BudgetSettings): number {
  const share = Math.min(Math.max(settings.campaignSharePercent, 0), 95);
  return Math.floor((settings.dailySendLimit * share) / 100);
}

/**
 * How many more messages of this purpose the mailbox may send in the current
 * rolling 24 hours. Campaign mail is held to its share, so a campaign never
 * uses up the room customer replies and booking emails need.
 */
export function remainingFor(
  purpose: MailboxSendPurpose,
  settings: BudgetSettings,
  usage: BudgetUsage,
): number {
  const overall = settings.dailySendLimit - usage.total;
  if (purpose !== "campaign") return Math.max(0, overall);
  const campaign = campaignDailyCap(settings) - usage.campaign;
  return Math.max(0, Math.min(campaign, overall));
}

export type CampaignPlan = {
  recipients: number;
  availableNow: number;
  perDay: number;
  days: number;
  throttled: boolean;
};

/** How a campaign of `recipients` will be paced through the mailbox. */
export function planCampaign(
  recipients: number,
  settings: BudgetSettings,
  usage: BudgetUsage,
): CampaignPlan {
  const availableNow = remainingFor("campaign", settings, usage);
  const perDay = campaignDailyCap(settings);
  if (recipients <= availableNow) {
    return { recipients, availableNow, perDay, days: 1, throttled: false };
  }
  const later = recipients - availableNow;
  const days = perDay > 0 ? 1 + Math.ceil(later / perDay) : 0;
  return { recipients, availableNow, perDay, days, throttled: true };
}

/** Campaign messages to send in one scheduled run (the run happens once a minute). */
export function campaignBatchSize(
  settings: BudgetSettings,
  usage: BudgetUsage,
  perMinute: number,
): number {
  return Math.max(
    0,
    Math.min(remainingFor("campaign", settings, usage), perMinute),
  );
}
