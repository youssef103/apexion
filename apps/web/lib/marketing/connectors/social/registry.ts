import "server-only";
import { marketingSocialPlatformSchema } from "@systemcraft/shared";
import { fakeSocialConnector } from "../fake";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "../registry";
import type {
  ConnectorCapabilities,
  SocialConnector,
  SocialConnectorFactory,
} from "../types";
import { createLinkedInSocialConnector } from "./linkedin";
import { createMetaSocialConnector } from "./meta";
import { createTikTokSocialConnector } from "./tiktok";
import { createYouTubeSocialConnector } from "./youtube";

const NONE: ConnectorCapabilities = {
  supportsSchedule: false,
  supportsMedia: false,
  supportsInsights: false,
};

type SocialProvider = {
  create: SocialConnectorFactory;
  capabilities: ConnectorCapabilities;
};

const CONNECTORS: Partial<
  Record<(typeof marketingSocialPlatformSchema.options)[number], SocialProvider>
> = {
  facebook: {
    create: createMetaSocialConnector,
    capabilities: {
      supportsSchedule: true,
      supportsMedia: true,
      supportsInsights: true,
    },
  },
  instagram: {
    create: createMetaSocialConnector,
    capabilities: {
      supportsSchedule: false,
      supportsMedia: true,
      supportsInsights: true,
    },
  },
  linkedin: {
    create: createLinkedInSocialConnector,
    capabilities: {
      supportsSchedule: false,
      supportsMedia: true,
      supportsInsights: false,
    },
  },
  tiktok: {
    create: createTikTokSocialConnector,
    capabilities: {
      supportsSchedule: false,
      supportsMedia: true,
      supportsInsights: false,
    },
  },
  youtube: {
    create: createYouTubeSocialConnector,
    capabilities: {
      supportsSchedule: false,
      supportsMedia: true,
      supportsInsights: false,
    },
  },
};

function socialProviderFor(platform: string): SocialProvider | undefined {
  const supported = marketingSocialPlatformSchema.safeParse(platform);
  return supported.success ? CONNECTORS[supported.data] : undefined;
}

export function socialCapabilitiesFor(platform: string): ConnectorCapabilities {
  return socialProviderFor(platform)?.capabilities ?? NONE;
}

export async function getSocialConnector(
  workspaceId: string,
  platform: string,
): Promise<SocialConnector> {
  const provider = socialProviderFor(platform);
  if (!provider) return fakeSocialConnector;
  const auth = await resolveConnectorAuth(
    workspaceId,
    platform,
    CREDENTIAL_KIND.social,
  );
  if (!auth) return fakeSocialConnector;
  return provider.create(auth);
}
