import "server-only";
import type { MarketingEmailProvider } from "@systemcraft/shared";
import type {
  ConnectorAuth,
  CreateCampaignInput,
  EmailProviderConnector,
  EmailStatsResult,
  SendCampaignInput,
  SendTestEmailInput,
  SendTestEmailResult,
  UpsertContactInput,
} from "@/lib/marketing/connectors/types";

export {
  asNumber,
  asRecord,
  asString,
  jsonRequest,
} from "@/lib/marketing/connectors/types";
export {
  EmailProviderOutcomeUnknownError,
  EmailProviderUnsupportedError,
} from "@/lib/marketing/connectors/types";
export type {
  CampaignAudience,
  ProviderCampaignStatus,
  ProviderEmailContact,
} from "@/lib/marketing/connectors/types";
export type { EmailProviderFieldSource } from "@systemcraft/shared";

import { EmailProviderUnsupportedError } from "@/lib/marketing/connectors/types";

function unsupported(): never {
  throw new EmailProviderUnsupportedError();
}

export const unsupportedEmailOperations: Pick<
  EmailProviderConnector,
  | "listContactFields"
  | "findOrCreateCampaignAudience"
  | "findCampaignAudienceByAttemptId"
  | "findCampaignByAttemptId"
  | "getCampaignStatus"
  | "deleteCampaignAudience"
  | "renderCampaignToken"
> = {
  async listContactFields() {
    return unsupported();
  },
  async findOrCreateCampaignAudience() {
    return unsupported();
  },
  async findCampaignAudienceByAttemptId() {
    return unsupported();
  },
  async findCampaignByAttemptId() {
    return unsupported();
  },
  async getCampaignStatus() {
    return unsupported();
  },
  async deleteCampaignAudience() {
    return unsupported();
  },
  renderCampaignToken() {
    return unsupported();
  },
};

export type EmailProviderId = MarketingEmailProvider;
export type EmailConnectorFactory = (
  auth: ConnectorAuth,
) => EmailProviderConnector;

export type {
  ConnectorAuth,
  CreateCampaignInput,
  EmailProviderConnector,
  EmailStatsResult,
  SendCampaignInput,
  SendTestEmailInput,
  SendTestEmailResult,
  UpsertContactInput,
};
