import "server-only";
import { marketingSocialPlatformSchema } from "@systemcraft/shared";
import { fakeSocialConnector } from "../fake";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "../registry";
import type {
  ConnectorAuth,
  ConnectorCapabilities,
  SocialConnector,
  SocialConnectorFactory,
} from "../types";
import { createBlueskySocialConnector } from "./bluesky";
import { createCommunitySocialConnector } from "./community";
import { createGbpSocialConnector } from "./gbp";
import { createInstagramSocialConnector } from "./instagram";
import { createLinkedInSocialConnector } from "./linkedin";
import { createMetaSocialConnector } from "./meta";
import { createPinterestSocialConnector } from "./pinterest";
import { createThreadsSocialConnector } from "./threads";
import { createTikTokSocialConnector } from "./tiktok";
import { createYouTubeSocialConnector } from "./youtube";
import { socialProvider } from "./providers";

const NONE: ConnectorCapabilities = {
  supportsSchedule: false,
  supportsMedia: false,
  supportsInsights: false,
};

type Platform = (typeof marketingSocialPlatformSchema.options)[number];

const FACTORIES: Record<Platform, SocialConnectorFactory> = {
  facebook: createMetaSocialConnector,
  instagram: createInstagramSocialConnector,
  linkedin: createLinkedInSocialConnector,
  tiktok: createTikTokSocialConnector,
  youtube: createYouTubeSocialConnector,
  pinterest: createPinterestSocialConnector,
  threads: createThreadsSocialConnector,
  bluesky: createBlueskySocialConnector,
  gbp: createGbpSocialConnector,
  community: createCommunitySocialConnector,
};

function factoryFor(platform: string): SocialConnectorFactory | undefined {
  const supported = marketingSocialPlatformSchema.safeParse(platform);
  return supported.success ? FACTORIES[supported.data] : undefined;
}

/** What the queue plus connector deliver for this network (single source: providers.ts). */
export function socialCapabilitiesFor(platform: string): ConnectorCapabilities {
  const def = socialProvider(platform);
  return def
    ? {
        supportsSchedule: def.supportsSchedule,
        supportsMedia: def.supportsMedia,
        supportsInsights: def.supportsInsights,
      }
    : NONE;
}

/** A connector built from already-resolved token material. */
export function getSocialConnectorForAuth(
  platform: string,
  auth: ConnectorAuth,
): SocialConnector {
  const factory = factoryFor(platform);
  return factory ? factory(auth) : fakeSocialConnector;
}

/** Legacy path: one workspace-wide credential per platform. */
export async function getSocialConnector(
  workspaceId: string,
  platform: string,
): Promise<SocialConnector> {
  const factory = factoryFor(platform);
  if (!factory) return fakeSocialConnector;
  if (platform === "community") return factory({ accessToken: "internal" });
  const auth = await resolveConnectorAuth(
    workspaceId,
    platform,
    CREDENTIAL_KIND.social,
  );
  if (!auth) return fakeSocialConnector;
  return factory(auth);
}
