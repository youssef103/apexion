import { getTranslations } from "next-intl/server";
import { AgentConfigSkeleton } from "@/features/agent-config";

export default async function Loading() {
  const t = await getTranslations("agentConfig");
  return <AgentConfigSkeleton label={t("config.loading")} />;
}
