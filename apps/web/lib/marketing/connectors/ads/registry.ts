import "server-only";
import { fakeAdConnector } from "../fake";
import { CREDENTIAL_KIND, resolveConnectorAuth } from "../registry";
import type { AdConnector } from "../types";
import { createGoogleAdConnector } from "./google";
import { createLinkedInAdConnector } from "./linkedin";
import { createMetaAdConnector } from "./meta";

const CONNECTORS: Record<
  string,
  (auth: Parameters<typeof createMetaAdConnector>[0]) => AdConnector
> = {
  meta: createMetaAdConnector,
  google: createGoogleAdConnector,
  linkedin: createLinkedInAdConnector,
};

export async function getAdConnector(
  workspaceId: string,
  platform: string,
): Promise<AdConnector> {
  const factory = CONNECTORS[platform];
  if (!factory) return fakeAdConnector;
  const auth = await resolveConnectorAuth(
    workspaceId,
    platform,
    CREDENTIAL_KIND.ads,
  );
  if (!auth) return fakeAdConnector;
  return factory(auth);
}
