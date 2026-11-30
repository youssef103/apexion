import { getTranslations } from "next-intl/server";
import { AgentConfigSkeleton } from "@/components/agent-config/agent-config-skeleton";

export default async function Loading() {
  const t = await getTranslations("agentConfig");
  return <AgentConfigSkeleton label={t("config.loading")} />;
}
