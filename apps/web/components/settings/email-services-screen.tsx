"use client";
import { useTranslations } from "next-intl";

import { Suspense } from "react";
import Link from "next/link";
import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { GlobeIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  emailCredentialsSchema,
  type ChannelCredentials,
} from "@systemcraft/shared";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";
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

function EmailChannelSection() {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.channels.list.queryOptions());
  const account = data.accounts.find((entry) => entry.channel === "email");
  const [apiKey, setApiKey] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: orpc.channels.list.key() });

  const connect = useMutation({
    mutationFn: async (input: ChannelCredentials) => {
      const [mutationError, result] = await safe(
        client.channels.connect(input),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: () => {
      setError(null);
      setApiKey("");
      setFromEmail("");
      setWebhookSecret("");
      void refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      client.channels.setEnabled({ channel: "email", enabled }),
    onSuccess: refresh,
  });
  const removal = useMutation({
    mutationFn: () => client.channels.disconnect({ channel: "email" }),
    onSuccess: refresh,
  });

  const pending = connect.isPending || toggle.isPending || removal.isPending;
  const mutationError = connect.error ?? toggle.error ?? removal.error;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = emailCredentialsSchema.safeParse({
      channel: "email",
      apiKey,
      fromEmail,
      webhookSecret,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? t("emailServices.enterDetails"),
      );
      return;
    }
    connect.mutate(parsed.data);
  }

  return (
    <SettingsSection
      title={t("emailServices.channelTitle")}
      description={t("emailServices.channelDescription")}
      action={
        <Button
          type="submit"
          form="settings-email-form"
          size="sm"
          disabled={pending || !!account}
          className="shrink-0"
        >
          {account
            ? t("emailServices.connected")
            : t("emailServices.connectEmail")}
        </Button>
      }
    >
      <SettingsRow
        label={t("emailServices.status")}
        description={t("emailServices.statusDescription")}
      >
        <div className="flex items-center justify-end gap-3">
          <Badge variant="outline">
            {!account
              ? t("integrations.notConnected")
              : account.enabled
                ? t("emailServices.active")
                : t("emailServices.paused")}
          </Badge>
          <span className="text-sm text-muted-foreground">
            {t("emailServices.enabled")}
          </span>
          <Switch
            checked={account?.enabled ?? false}
            onCheckedChange={(enabled) => toggle.mutate(enabled)}
            disabled={!account || pending}
            aria-label={t("emailServices.enabledLabel")}
          />
        </div>
      </SettingsRow>
      {account ? (
        <>
          <SettingsRow
            label={t("emailServices.supportAddress")}
            description={t("emailServices.addressDescription")}
          >
            <span className="text-sm">{account.identifier}</span>
          </SettingsRow>
          <SettingsRow
            label={t("emailServices.webhookUrl")}
            description={t("emailServices.webhookDescription")}
          >
            <code className="block rounded-md bg-muted px-3 py-2 text-xs break-all">
              {account.webhookUrl}
            </code>
          </SettingsRow>
          <SettingsRow
            label={t("emailServices.disconnect")}
            description={t("emailServices.disconnectDescription")}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => removal.mutate()}
            >
              {t("emailServices.disconnectButton")}
            </Button>
          </SettingsRow>
        </>
      ) : null}
      <form id="settings-email-form" onSubmit={onSubmit}>
        <div className="grid gap-4 p-4 @2xl:grid-cols-2 @2xl:gap-5 @2xl:p-5">
          <Field>
            <FieldLabel htmlFor="settings-email-api-key">
              {t("emailServices.apiKey")}
            </FieldLabel>
            <Input
              id="settings-email-api-key"
              type="password"
              autoComplete="off"
              placeholder="re_..."
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              disabled={!!account || pending}
              required={!account}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="settings-email-from">
              {t("emailServices.supportAddress")}
            </FieldLabel>
            <Input
              id="settings-email-from"
              type="email"
              autoComplete="off"
              placeholder="support@example.com"
              value={fromEmail}
              onChange={(event) => setFromEmail(event.target.value)}
              disabled={!!account || pending}
              required={!account}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="settings-email-webhook-secret">
              {t("emailServices.webhookSecret")}
            </FieldLabel>
            <Input
              id="settings-email-webhook-secret"
              type="password"
              autoComplete="off"
              value={webhookSecret}
              onChange={(event) => setWebhookSecret(event.target.value)}
              disabled={!!account || pending}
              required={!account}
            />
          </Field>
          {error ? (
            <FieldError className="break-words">{error}</FieldError>
          ) : null}
          {mutationError ? (
            <FieldError className="break-words">
              {mutationError instanceof Error
                ? mutationError.message
                : t("emailServices.saveFailed")}
            </FieldError>
          ) : null}
          {account?.warning ? (
            <p
              role="status"
              className="rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400"
            >
              {account.warning}
            </p>
          ) : null}
        </div>
      </form>
    </SettingsSection>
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
 * Settings view for the existing email channel. The connect, enable and
 * disconnect actions are the same procedures the Channels page uses; domain
 * verification has no backend in this workspace and is shown as read-only.
 */
export function EmailServicesScreen() {
  const t = useTranslations("settings");
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl tracking-[-0.04em]">
          {t("emailServices.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("emailServices.description")}
        </p>
      </header>
      <Tabs defaultValue="inbox" className="gap-5">
        <TabsList>
          <TabsTrigger value="inbox">{t("emailServices.tabInbox")}</TabsTrigger>
          <TabsTrigger value="domain">
            {t("emailServices.tabDomain")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="flex flex-col gap-5">
          <Suspense fallback={<SectionLoading />}>
            <EmailChannelSection />
          </Suspense>
        </TabsContent>
        <TabsContent value="domain" className="flex flex-col gap-5">
          <SendingDomainCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
