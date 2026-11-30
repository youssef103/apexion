import "server-only";
import { marketingAdPlatformSchema } from "@systemcraft/shared";
import { fakeAdConnector } from "../fake";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "../registry";
import type { AdConnector, AdConnectorFactory } from "../types";
import { createGoogleAdConnector } from "./google";
import { createLinkedInAdConnector } from "./linkedin";
import { createMetaAdConnector } from "./meta";

const CONNECTORS = {
  meta: createMetaAdConnector,
  google: createGoogleAdConnector,
  linkedin: createLinkedInAdConnector,
} satisfies Record<
  (typeof marketingAdPlatformSchema.options)[number],
  AdConnectorFactory
>;

export async function getAdConnector(
  workspaceId: string,
  platform: string,
): Promise<AdConnector> {
  const supported = marketingAdPlatformSchema.safeParse(platform);
  if (!supported.success) return fakeAdConnector;
  const auth = await resolveConnectorAuth(
    workspaceId,
    platform,
    CREDENTIAL_KIND.ads,
  );
  if (!auth) return fakeAdConnector;
  return CONNECTORS[supported.data](auth);
}
