import { Temporal } from "temporal-polyfill";
import { getDb } from "./client";
import { isUniqueViolation } from "./errors";
import type { AgentProviderValue } from "./agent-config";

export type AvailableAgentModel = {
  id: string;
  name: string;
  reasoningEfforts: string[];
  inputCostPerToken: string | null;
  outputCostPerToken: string | null;
  pricingSource: string | null;
  unavailableReason: string | null;
};

export type AgentModelCatalog = {
  models: AvailableAgentModel[];
  refreshedAt: string | null;
};

type ProviderRow = {
  id: string;
  refreshedAt: { toString(): string };
};

type ModelRow = {
  modelId: string;
  name: string;
  reasoningEfforts: readonly string[];
  inputCostPerToken: string | null;
  outputCostPerToken: string | null;
  pricingSource: string | null;
  unavailableReason: string | null;
};

const modelFields = [
  "modelId",
  "name",
  "reasoningEfforts",
  "inputCostPerToken",
  "outputCostPerToken",
  "pricingSource",
  "unavailableReason",
] as const;

async function findProvider(
  workspaceId: string,
  provider: AgentProviderValue,
  baseUrl: string,
): Promise<ProviderRow | null> {
  const row = await getDb()
    .orm.public.AgentProviderCatalog.select("id", "refreshedAt")
    .where({ workspaceId, provider, baseUrl })
    .first();
  return row as ProviderRow | null;
}

export async function getAgentModelCatalog(
  workspaceId: string,
  provider: AgentProviderValue,
  baseUrl: string,
): Promise<AgentModelCatalog> {
  const catalog = await findProvider(workspaceId, provider, baseUrl);
  if (!catalog) return { models: [], refreshedAt: null };

  const rows = (await getDb()
    .orm.public.AgentModelCatalog.select(...modelFields)
    .where({ providerId: catalog.id })
    .orderBy((model) => model.modelId.asc())
    .all()) as ModelRow[];

  return {
    models: rows.map((row) => ({
      id: row.modelId,
      name: row.name,
      reasoningEfforts: [...row.reasoningEfforts],
      inputCostPerToken: row.inputCostPerToken,
      outputCostPerToken: row.outputCostPerToken,
      pricingSource: row.pricingSource,
      unavailableReason: row.unavailableReason,
    })),
    refreshedAt: catalog.refreshedAt.toString(),
  };
}

export async function replaceAgentModelCatalog(
  workspaceId: string,
  provider: AgentProviderValue,
  baseUrl: string,
  models: readonly AvailableAgentModel[],
): Promise<AgentModelCatalog> {
  let catalog = await findProvider(workspaceId, provider, baseUrl);
  if (!catalog) {
    try {
      catalog = (await getDb()
        .orm.public.AgentProviderCatalog.select("id", "refreshedAt")
        .create({ workspaceId, provider, baseUrl })) as ProviderRow;
    } catch (error) {
      if (
        !isUniqueViolation(error, {
          prefix: "agent_providers_workspace_id_provider_base_url_key",
        })
      ) {
        throw error;
      }
      catalog = await findProvider(workspaceId, provider, baseUrl);
      if (!catalog) throw error;
    }
  }

  const refreshedAt = Temporal.Now.instant();
  await getDb().transaction(async (tx) => {
    // This update locks the scoped provider row so concurrent refreshes replace
    // the same model set atomically instead of interleaving deletes and inserts.
    const locked = await tx.orm.public.AgentProviderCatalog.select("id")
      .where({ id: catalog.id, workspaceId })
      .update({ refreshedAt });
    if (!locked) throw new Error("Provider catalog no longer exists");

    await tx.orm.public.AgentModelCatalog.where({
      providerId: catalog.id,
    }).deleteAll();

    for (const model of models) {
      await tx.orm.public.AgentModelCatalog.create({
        providerId: catalog.id,
        modelId: model.id,
        name: model.name,
        reasoningEfforts: model.reasoningEfforts,
        inputCostPerToken: model.inputCostPerToken,
        outputCostPerToken: model.outputCostPerToken,
        pricingSource: model.pricingSource,
        unavailableReason: model.unavailableReason,
      });
    }
  });

  return {
    models: [...models],
    refreshedAt: refreshedAt.toString(),
  };
}
