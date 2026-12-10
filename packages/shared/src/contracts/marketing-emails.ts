import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { featureDisabledErrors } from "../errors";
import {
  marketingEmailCampaignSchema,
  marketingEmailTemplateListInputSchema,
  marketingEmailTemplateSchema,
  marketingPageResultSchema,
} from "../schemas/marketing";
import {
  autosaveEmailCampaignSchema,
  autosaveEmailTemplateSchema,
  createEmailFolderSchema,
  deliverabilityInputSchema,
  deliverabilityReportSchema,
  listEmailFoldersInputSchema,
  listEmailVersionsInputSchema,
  marketingEmailCampaignSettingsSchema,
  marketingEmailFolderSchema,
  marketingEmailVersionSchema,
  moveToEmailFolderSchema,
  renameEmailFolderSchema,
  resendEmailToUnopenedSchema,
  restoreEmailVersionSchema,
  saveEmailAbTestSchema,
  saveEmailResendSettingsSchema,
  saveEmailSendScheduleSchema,
  senderDomainsSchema,
} from "../schemas/marketing-email-ops";
import {
  activateEmailCampaignSchema,
  emailDispatchQuerySchema,
  marketingEmailDispatchSchema,
} from "../schemas/marketing-email-dispatch";

const tag = "Marketing";
const errors = featureDisabledErrors;
const id = z.object({ id: z.uuid() });
const ok = z.object({ success: z.boolean() });

function route<TIn extends z.ZodType, TOut extends z.ZodType>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: `/${string}`,
  summary: string,
  input: TIn,
  output: TOut,
) {
  return oc
    .errors(errors)
    .meta(openapi({ method, path, summary, tags: [tag] }))
    .input(input)
    .output(output);
}

function autosaveResult<T extends z.ZodType>(record: T) {
  return z.discriminatedUnion("status", [
    z.object({
      status: z.literal("saved"),
      record,
      versionNumber: z.number().int().positive().nullable(),
    }),
    z.object({ status: z.literal("conflict"), record }),
  ]);
}

/** Folders shared by the campaign and template lists (scope says which). */
export const emailFoldersContract = {
  list: route(
    "GET",
    "/marketing/emails/folders",
    "List email campaign or template folders",
    listEmailFoldersInputSchema,
    z.array(marketingEmailFolderSchema),
  ),
  create: route(
    "POST",
    "/marketing/emails/folders",
    "Create an email folder",
    createEmailFolderSchema,
    marketingEmailFolderSchema,
  ),
  rename: route(
    "PUT",
    "/marketing/emails/folders/{id}",
    "Rename an email folder",
    renameEmailFolderSchema,
    marketingEmailFolderSchema,
  ),
  remove: route(
    "DELETE",
    "/marketing/emails/folders/{id}",
    "Delete an email folder (its items move out of it)",
    id,
    ok,
  ),
  move: route(
    "POST",
    "/marketing/emails/folders/move",
    "Move email campaigns or templates into a folder",
    moveToEmailFolderSchema,
    z.object({ moved: z.number().int().nonnegative() }),
  ),
};

export const emailCampaignOpsContract = {
  autosave: route(
    "POST",
    "/marketing/emails/campaigns/{id}/autosave",
    "Autosave campaign content with conflict detection",
    autosaveEmailCampaignSchema,
    autosaveResult(marketingEmailCampaignSchema),
  ),
  listVersions: route(
    "GET",
    "/marketing/emails/campaigns/{id}/versions",
    "List a campaign's content versions",
    listEmailVersionsInputSchema,
    z.array(marketingEmailVersionSchema),
  ),
  restoreVersion: route(
    "POST",
    "/marketing/emails/campaigns/{id}/versions/{versionId}/restore",
    "Restore a campaign content version",
    restoreEmailVersionSchema,
    marketingEmailCampaignSchema,
  ),
  getSettings: route(
    "GET",
    "/marketing/emails/campaigns/{id}/settings",
    "Send-mode, A/B and resend settings of a campaign",
    id,
    marketingEmailCampaignSettingsSchema,
  ),
  saveSchedule: route(
    "PUT",
    "/marketing/emails/campaigns/{id}/schedule",
    "Save validated send-mode settings (at, batch, RSS, Smart Send)",
    saveEmailSendScheduleSchema,
    marketingEmailCampaignSettingsSchema,
  ),
  saveAbTest: route(
    "PUT",
    "/marketing/emails/campaigns/{id}/ab-test",
    "Save A/B test settings and variants",
    saveEmailAbTestSchema,
    marketingEmailCampaignSettingsSchema,
  ),
  saveResend: route(
    "PUT",
    "/marketing/emails/campaigns/{id}/resend-settings",
    "Save resend-to-unopened settings",
    saveEmailResendSettingsSchema,
    marketingEmailCampaignSettingsSchema,
  ),
  resendUnopened: route(
    "POST",
    "/marketing/emails/campaigns/{id}/resend-unopened",
    "Resend a sent campaign to recipients who did not open it",
    resendEmailToUnopenedSchema,
    marketingEmailCampaignSchema,
  ),
  activate: route(
    "POST",
    "/marketing/emails/campaigns/{id}/activate",
    "Start sending with the saved batch, RSS, Smart Send or A/B settings",
    activateEmailCampaignSchema,
    marketingEmailDispatchSchema,
  ),
  pause: route(
    "POST",
    "/marketing/emails/campaigns/{id}/pause",
    "Pause an activated batch, RSS, Smart Send or A/B campaign",
    id,
    marketingEmailDispatchSchema,
  ),
  resume: route(
    "POST",
    "/marketing/emails/campaigns/{id}/resume",
    "Resume a paused campaign",
    id,
    marketingEmailDispatchSchema,
  ),
  getDispatch: route(
    "GET",
    "/marketing/emails/campaigns/{id}/dispatch",
    "Sending progress of an activated campaign",
    emailDispatchQuerySchema,
    marketingEmailDispatchSchema.nullable(),
  ),
};

export const emailTemplateOpsContract = {
  list: route(
    "GET",
    "/marketing/emails/templates",
    "List email templates",
    marketingEmailTemplateListInputSchema,
    marketingPageResultSchema(marketingEmailTemplateSchema),
  ),
  autosave: route(
    "POST",
    "/marketing/emails/templates/{id}/autosave",
    "Autosave template content with conflict detection",
    autosaveEmailTemplateSchema,
    autosaveResult(marketingEmailTemplateSchema),
  ),
  listVersions: route(
    "GET",
    "/marketing/emails/templates/{id}/versions",
    "List a template's content versions",
    listEmailVersionsInputSchema,
    z.array(marketingEmailVersionSchema),
  ),
  restoreVersion: route(
    "POST",
    "/marketing/emails/templates/{id}/versions/{versionId}/restore",
    "Restore a template content version",
    restoreEmailVersionSchema,
    marketingEmailTemplateSchema,
  ),
};

export const emailDeliverabilityContract = {
  getReport: route(
    "GET",
    "/marketing/emails/deliverability",
    "Check SPF, DKIM, DMARC and provider verification for a sending domain",
    deliverabilityInputSchema,
    deliverabilityReportSchema,
  ),
  listSenderDomains: route(
    "GET",
    "/marketing/emails/deliverability/domains",
    "Sender domains used by this workspace's campaigns",
    z.object({}),
    senderDomainsSchema,
  ),
};
