import "server-only";
import {
  NO_CREDENTIAL_MESSAGE,
  type AdConnector,
  type ConnectorCapabilities,
  type EmailProviderConnector,
  type InsightsResult,
  type SocialConnector,
} from "./types";

const NO_CAPABILITIES: ConnectorCapabilities = {
  supportsSchedule: false,
  supportsMedia: false,
  supportsInsights: false,
};

const EXPLANATION = { reason: NO_CREDENTIAL_MESSAGE, simulated: true };

/** Deterministic stand-ins. They never claim a real delivery or real stats. */
export const fakeSocialConnector: SocialConnector = {
  simulated: true,
  capabilities: NO_CAPABILITIES,
  async listAccounts() {
    return [];
  },
  async publishPost() {
    return {
      simulated: true,
      providerPostId: null,
      scheduled: false,
      raw: EXPLANATION,
    };
  },
  async getInsights(): Promise<InsightsResult> {
    return {
      simulated: true,
      impressions: 0,
      clicks: 0,
      spend: 0,
      raw: EXPLANATION,
    };
  },
};

export const fakeEmailConnector: EmailProviderConnector = {
  simulated: true,
  async findCampaignAudienceByAttemptId() {
    return null;
  },
  async listContactFields() {
    return { mode: "catalog", fields: [] };
  },
  async findOrCreateCampaignAudience({ attemptId }) {
    return { type: "resource", kind: "list", id: `simulated-${attemptId}` };
  },
  async findCampaignByAttemptId() {
    return null;
  },
  async getCampaignStatus() {
    return "unknown";
  },
  async deleteCampaignAudience() {},
  renderCampaignToken() {
    return null;
  },
  async sendTest() {
    return { simulated: true, status: "simulated", raw: EXPLANATION };
  },
  async upsertContact() {
    return { simulated: true, raw: EXPLANATION };
  },
  async createCampaign() {
    return {
      simulated: true,
      providerCampaignId: "",
      raw: EXPLANATION,
    };
  },
  async sendCampaign() {
    return { simulated: true, raw: EXPLANATION };
  },
  async getStats() {
    return {
      simulated: true,
      sent: 0,
      opens: 0,
      clicks: 0,
      raw: EXPLANATION,
    };
  },
};

export const fakeAdConnector: AdConnector = {
  simulated: true,
  async listAccounts() {
    return [];
  },
  async listCampaigns() {
    return [];
  },
  async getInsights(): Promise<InsightsResult> {
    return {
      simulated: true,
      impressions: 0,
      clicks: 0,
      spend: 0,
      raw: EXPLANATION,
    };
  },
};
