import { getDb } from "../client";
import { isUniqueViolation } from "../errors";

export type MarketingSettingsRecord = {
  adsActivated: boolean;
};

async function readSettings(
  workspaceId: string,
): Promise<MarketingSettingsRecord | null> {
  const row = await getDb()
    .orm.public.MarketingSettings.select("adsActivated")
    .where({ workspaceId })
    .first();
  return row ? { adsActivated: row.adsActivated } : null;
}

/** Creates the row on first access; racing inserts converge on the unique key. */
export async function getMarketingSettings(
  workspaceId: string,
): Promise<MarketingSettingsRecord> {
  const existing = await readSettings(workspaceId);
  if (existing) return existing;
  try {
    await getDb()
      .orm.public.MarketingSettings.select("id")
      .create({ workspaceId });
  } catch (error) {
    if (!isUniqueViolation(error, "marketing_settings_workspace_id_key")) {
      throw error;
    }
  }
  const result = await readSettings(workspaceId);
  if (!result) throw new Error("The marketing settings row is gone.");
  return result;
}

export async function activateAds(
  workspaceId: string,
): Promise<MarketingSettingsRecord> {
  await getMarketingSettings(workspaceId);
  const row = await getDb()
    .orm.public.MarketingSettings.select("adsActivated")
    .where({ workspaceId })
    .update({ adsActivated: true });
  if (!row) throw new Error("The marketing settings row is gone.");
  return { adsActivated: row.adsActivated };
}
