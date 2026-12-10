import "server-only";
import crypto from "node:crypto";
import type { SocialConnector, SocialConnectorFactory } from "../types";

const CAPS = { supportsSchedule: true, supportsMedia: true, supportsInsights: false };

/**
 * Workspace-internal target: there is no external network to call. A
 * "published" community post is the post row itself, shown in the planner's
 * community feed, so publishing succeeds locally with a stable internal id.
 */
export const createCommunitySocialConnector: SocialConnectorFactory = (): SocialConnector => ({
  simulated: false,
  capabilities: CAPS,
  async listAccounts() {
    return [{ externalId: "workspace-community", name: "Workspace community", capabilities: CAPS, raw: {} }];
  },
  async publishPost() {
    return {
      simulated: false,
      providerPostId: `community:${crypto.randomUUID()}`,
      scheduled: false,
      raw: { internal: true },
    };
  },
  async getInsights() {
    return { simulated: false, impressions: 0, clicks: 0, spend: 0, raw: {} };
  },
});
