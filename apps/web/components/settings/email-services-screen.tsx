"use client";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { GlobeIcon } from "lucide-react";
import {
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { MailboxesSection } from "@/features/mailboxes";
import { Link } from "@/i18n/navigation";
import { routes } from "@/lib/routes";
import { EmailSignaturesScreen } from "./email-signatures-screen";

function SectionLoading() {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </Card>
  );
}

function SendingDomainCard() {
  const t = useTranslations("settings");
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-[-0.01em]">
          {t("emailServices.domainTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("emailServices.domainDescription")}
        </p>
      </div>
      <Empty className="py-8">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <GlobeIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("emailServices.domainEmptyTitle")}</EmptyTitle>
          <EmptyDescription>
            {t("emailServices.domainEmptyDescription")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
      <div>
        <Button
          nativeButton={false}
          render={<Link href={routes.channels} />}
          variant="outline"
          size="sm"
        >
          {t("emailServices.openChannelSetup")}
        </Button>
      </div>
    </Card>
  );
}

/**
 * Settings → Email: the workspace's connected mailboxes (Outlook, Google,
 * IMAP/SMTP, SMTP services and Resend). Domain verification has no backend in
 * this workspace and is shown as read-only.
 */
export function EmailServicesScreen() {
  const t = useTranslations("settings");
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("emailServices.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("emailServices.description")}
        </p>
      </header>
      <Tabs defaultValue="inbox" className="gap-5">
        <TabsList>
          <TabsTrigger value="inbox">{t("emailServices.tabInbox")}</TabsTrigger>
          <TabsTrigger value="signatures">{t("emailSignatures.title")}</TabsTrigger>
          <TabsTrigger value="domain">
            {t("emailServices.tabDomain")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <MailboxesSection />
          </Suspense>
        </TabsContent>
        <TabsContent value="signatures">
          <Suspense fallback={<SectionLoading />}>
            <EmailSignaturesScreen />
          </Suspense>
        </TabsContent>
        <TabsContent value="domain" className="flex flex-col gap-5">
          <SendingDomainCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
