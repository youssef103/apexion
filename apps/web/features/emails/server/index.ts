import * as emailHandlers from "./emails-handler";
import {
  campaignOps,
  deliverability,
  dispatchOps,
  folders,
  templateOps,
} from "./emails-ops-handler";
export { emailPreviewDeps } from "./marketing/email-preview-deps";
export { handleEmailPreviewRequest } from "./marketing/email-preview-route";
export { processMailboxCampaigns } from "./marketing/mailbox-campaigns";
export { runEmailDispatch } from "./marketing/dispatch/runtime";

export const emails = {
  statistics: emailHandlers.statistics,
  sendTest: emailHandlers.sendTest,
  templates: { ...emailHandlers.templates, ...templateOps },
  campaigns: { ...emailHandlers.campaigns, ...campaignOps, ...dispatchOps },
  folders,
  deliverability,
};

export { loadWorkspaceMergeContext } from "./marketing/merge-context";
