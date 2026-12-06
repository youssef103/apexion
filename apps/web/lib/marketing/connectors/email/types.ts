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
