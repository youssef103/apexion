import type { Metadata } from "next";

import { AgentConfigScreen } from "@/components/agent-config/agent-config-screen";
import { requireFeature } from "@/lib/features/require-feature";

export const metadata: Metadata = {
  title: "AI agent · systemcraft",
};

export default async function AgentConfigPage() {
  await requireFeature("agent");
  return <AgentConfigScreen />;
}
