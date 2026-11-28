import "server-only";
import { FeatureDisabledError, type FeatureFlagId } from "@systemcraft/shared";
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
  if (!features[flag]) {
    throw new FeatureDisabledError({ data: { flag } });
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
  if (flags.every((flag) => !features[flag])) {
    throw new FeatureDisabledError({ data: { flag: flags[0]! } });
  }
}
