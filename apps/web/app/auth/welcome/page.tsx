import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { WelcomeForm } from "@/components/auth/welcome-form";
import { requireViewer } from "@/platform/auth/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("meta.welcome") };
}

export default async function WelcomePage() {
  await requireViewer(["needs-workspace"]);
  return <WelcomeForm />;
}
