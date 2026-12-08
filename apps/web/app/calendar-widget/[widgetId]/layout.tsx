import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import "../calendar-widget.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendarEmbed");
  return {
    title: t("metadataTitle"),
    robots: { index: false, follow: false },
  };
}

export default function CalendarWidgetLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
