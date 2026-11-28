import "server-only";
import { fakeSocialConnector } from "../fake";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "../registry";
import type { ConnectorCapabilities, SocialConnector } from "../types";
import { createLinkedInSocialConnector } from "./linkedin";
import { createMetaSocialConnector } from "./meta";
import { createTikTokSocialConnector } from "./tiktok";
import { createYouTubeSocialConnector } from "./youtube";

const NONE: ConnectorCapabilities = {
  supportsSchedule: false,
  supportsMedia: false,
  supportsInsights: false,
};

const CONNECTORS: Record<
  string,
  (auth: Parameters<typeof createMetaSocialConnector>[0]) => SocialConnector
> = {
  facebook: createMetaSocialConnector,
  instagram: createMetaSocialConnector,
  linkedin: createLinkedInSocialConnector,
  tiktok: createTikTokSocialConnector,
  youtube: createYouTubeSocialConnector,
};

const CAPABILITIES: Record<string, ConnectorCapabilities> = {
  facebook: {
    supportsSchedule: true,
    supportsMedia: true,
    supportsInsights: true,
  },
  instagram: {
    supportsSchedule: false,
    supportsMedia: true,
    supportsInsights: true,
  },
  linkedin: {
    supportsSchedule: false,
    supportsMedia: true,
    supportsInsights: false,
  },
  tiktok: {
    supportsSchedule: false,
    supportsMedia: true,
    supportsInsights: false,
  },
  youtube: {
    supportsSchedule: false,
    supportsMedia: true,
    supportsInsights: false,
  },
};

export function socialCapabilitiesFor(platform: string): ConnectorCapabilities {
  return CAPABILITIES[platform] ?? NONE;
}

export async function getSocialConnector(
  workspaceId: string,
  platform: string,
): Promise<SocialConnector> {
  const factory = CONNECTORS[platform];
  if (!factory) return fakeSocialConnector;
  const auth = await resolveConnectorAuth(
    workspaceId,
    platform,
    CREDENTIAL_KIND.social,
  );
  if (!auth) return fakeSocialConnector;
  return factory(auth);
}
