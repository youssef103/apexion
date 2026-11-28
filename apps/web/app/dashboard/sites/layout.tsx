import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SitesShell } from "@/components/sites/sites-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sites");
  return { title: t("metadata.list") };
}

export default function SitesLayout({ children }: { children: ReactNode }) {
  return <SitesShell>{children}</SitesShell>;
}
