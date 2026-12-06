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
} from "../types";

export { asNumber, asRecord, asString, jsonRequest } from "../types";
export {
  EmailProviderOutcomeUnknownError,
  EmailProviderUnsupportedError,
} from "../types";
export type {
  CampaignAudience,
  ProviderCampaignStatus,
  ProviderEmailContact,
} from "../types";
export type { EmailProviderFieldSource } from "@systemcraft/shared";

import { EmailProviderUnsupportedError } from "../types";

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
