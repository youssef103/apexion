import "server-only";
import {
  FeatureDisabledError,
  isLocationFeatureEnabled,
  LocationFeatureNotConfiguredError,
  locationFeatureSchema,
  messagingProviderFeatures,
  type Channel,
  type FeatureFlagId,
  type LocationFeatureId,
} from "@systemcraft/shared";
import type { WorkspaceFeaturesRecord } from "@systemcraft/db";

/**
 * Feature guards: procedures read the workspace's features from procedure
 * context (loaded once per call in `procedures.ts`) and reject with a shared
 * typed error when the area is switched off. Flags never delete data —
 * switching a feature back on restores it.
 */

/** Rejects the call when the workspace has this feature switched off. */
export function assertFeature(
  features: WorkspaceFeaturesRecord,
  flag: FeatureFlagId,
): void {
  assertLocationFeature(features, flag);
}

export function assertLocationFeature(features: WorkspaceFeaturesRecord, flag: LocationFeatureId): void {
  if (!isLocationFeatureEnabled(features, flag)) {
    throw new FeatureDisabledError({ data: { flag } });
  }
}

export function socialIntegrationEnabled(
  features: WorkspaceFeaturesRecord,
  platform: string,
): boolean {
  const parsed = locationFeatureSchema.safeParse(`social:${platform}`);
  return parsed.success && isLocationFeatureEnabled(features, parsed.data);
}

export function assertSocialIntegration(
  features: WorkspaceFeaturesRecord,
  platform: string,
): void {
  if (!socialIntegrationEnabled(features, platform)) {
    throw new FeatureDisabledError({ data: { flag: "socialPlanner" } });
  }
}

/**
 * Rejects when every listed feature is off — for surfaces owned by several
 * areas at once, like CRM settings (any CRM area keeps it usable).
 */
export function assertAnyFeature(
  features: WorkspaceFeaturesRecord,
  flags: readonly FeatureFlagId[],
): void {
  if (flags.every((flag) => !isLocationFeatureEnabled(features, flag))) {
    throw new FeatureDisabledError({ data: { flag: flags[0]! } });
  }
}

/** Rejects the call when this messaging channel is switched off (or blocked). */
export function assertChannelFeature(features: WorkspaceFeaturesRecord, channel: Channel): void {
  assertLocationFeature(features, messagingProviderFeatures[channel]);
}

/**
 * Rejects when any requested feature is an integration this server has no
 * keys for. Callers pass only features being turned ON; turning off is
 * always allowed.
 */
export function assertIntegrationsConfigured(
  enabling: readonly LocationFeatureId[],
  unconfigured: readonly LocationFeatureId[],
): void {
  const blocked = enabling.filter((feature) => unconfigured.includes(feature));
  if (blocked.length > 0) {
    throw new LocationFeatureNotConfiguredError({ data: { features: blocked } });
  }
}
