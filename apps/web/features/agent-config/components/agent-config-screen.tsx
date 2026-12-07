"use client";

import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AgentConfigSkeleton } from "./agent-config-skeleton";
import { LoadError } from "@/components/loading/load-error";
import { orpc } from "@/lib/orpc/client";
import {
  useAgentConfigForm,
  useAgentConfigCatalog,
  useAgentConfigMutations,
  deriveAgentConfigState,
} from "@/features/agent-config/lib/agent-config-state";
import { AgentConfigView } from "./agent-config-view";

export function AgentConfigScreen() {
  const t = useTranslations("agentConfig");
  const queryClient = useQueryClient();
  const {
    data: saved,
    isPending,
    refetch,
  } = useQuery(orpc.agentConfig.get.queryOptions());

  const form = useAgentConfigForm(saved);
  const catalog = useAgentConfigCatalog({
    provider: form.provider,
    baseUrl: form.baseUrl,
    apiKey: form.apiKey,
    seeded: form.seeded,
    setManualModel: form.setManualModel,
    setManualEffort: form.setManualEffort,
  });
  const mutations = useAgentConfigMutations({
    queryClient,
    saved,
    form,
    catalog,
  });

  if (isPending) return <AgentConfigSkeleton label={t("config.loading")} />;
  if (!saved)
    return (
      <div className="w-full max-w-5xl px-4 py-6 lg:px-6 lg:py-8">
        <LoadError onRetry={() => void refetch()} />
      </div>
    );

  const derived = deriveAgentConfigState({
    saved,
    form,
    catalog,
    t,
  });

  return (
    <AgentConfigView config={{ saved, form, catalog, mutations, derived }} />
  );
}
