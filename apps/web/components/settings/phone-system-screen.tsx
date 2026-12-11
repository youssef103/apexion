"use client";
import { useTranslations } from "next-intl";

import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { PhoneNumberPanel } from "@/components/ui/voice-ai-call-panel";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";

function SectionLoading() {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </Card>
  );
}

function ProviderConfig() {
  const t = useTranslations("settings");
  const { data } = useSuspenseQuery(orpc.voiceAi.get.queryOptions());

  const rows: readonly { label: string; value: string }[] = [
    { label: t("phoneSystem.agentName"), value: data.agentName },
    { label: t("phoneSystem.voiceProvider"), value: data.voiceProvider },
    { label: t("phoneSystem.voice"), value: data.voiceId },
    { label: t("phoneSystem.speechModel"), value: data.voiceModel },
    { label: t("phoneSystem.languageModel"), value: data.model },
    {
      label: t("phoneSystem.languages"),
      value: data.languages.join(", ") || "—",
    },
    { label: t("phoneSystem.timeZone"), value: data.timezone },
  ];

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em]">
            <ProviderLogo provider="twilio" size={20} />
            {t("phoneSystem.configurationTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("phoneSystem.configurationDescription")}
          </p>
        </div>
        <Button
          nativeButton={false}
          render={<Link href={routes.agent} />}
          variant="outline"
          size="sm"
        >
          {t("phoneSystem.editVoiceAgent")}
        </Button>
      </div>
      <dl className="flex flex-col divide-y">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-wrap items-center justify-between gap-3 py-2.5"
          >
            <dt className="text-sm font-medium">{row.label}</dt>
            <dd className="text-sm text-muted-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {t("phoneSystem.twilioHint")}
      </p>
    </Card>
  );
}

/**
 * Settings view over the existing Voice AI phone-number and configuration
 * procedures. Numbers are bought and listed by the same panel the agent page
 * uses.
 */
export function PhoneSystemScreen() {
  const t = useTranslations("settings");
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("phoneSystem.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("phoneSystem.description")}
        </p>
      </header>
      <Tabs defaultValue="numbers" className="gap-5">
        <TabsList>
          <TabsTrigger value="numbers">{t("phoneSystem.numbers")}</TabsTrigger>
          <TabsTrigger value="provider">
            {t("phoneSystem.provider")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="numbers" className="flex flex-col gap-5">
          <PhoneNumberPanel />
        </TabsContent>
        <TabsContent value="provider" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <ProviderConfig />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}
