import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AgentConfigScreen } from "@/components/agent-config/agent-config-screen";
import { requireFeature } from "@/lib/features/require-feature";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("agentConfig");
  return { title: `${t("title")} · systemcraft` };
}

export default async function AgentConfigPage() {
  await requireFeature("agent");
  return <AgentConfigScreen />;
}
