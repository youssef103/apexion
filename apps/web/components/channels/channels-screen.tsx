"use client";

import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type { ChannelAccount, ChannelCredentials } from "@systemcraft/shared";
import {
  Badge,
  Button,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  SettingsRow,
  SettingsSection,
} from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";

type Channel = "telegram" | "whatsapp" | "messenger" | "sms" | "email";
type Values = Record<string, string>;

type Field = {
  name: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
  help?: string;
};

function CredentialField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: Field;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`channel-${field.name}`} className="text-sm font-medium">
        {field.label}
      </label>
      <Input
        id={`channel-${field.name}`}
        type={field.secret ? "password" : "text"}
        autoComplete="off"
        placeholder={disabled && field.secret ? "••••••••" : field.placeholder}
        value={disabled ? "" : value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={!disabled}
      />
      {field.help && !disabled ? (
        <p className="text-sm text-muted-foreground">{field.help}</p>
      ) : null}
    </div>
  );
}

function ChannelForm({
  channel,
  fields,
  account,
  connect,
  setEnabled,
  disconnect,
  pending,
}: {
  channel: Channel;
  fields: readonly Field[];
  account?: ChannelAccount;
  connect: (credentials: ChannelCredentials) => void;
  setEnabled: (enabled: boolean) => void;
  disconnect: () => void;
  pending: boolean;
}) {
  const t = useTranslations("channels");
  const [values, setValues] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const formId = `channel-form-${channel}`;
  const title = t(`${channel}.title`);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const credentials = { channel, ...values };
    try {
      connect(credentials as ChannelCredentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("saveFailed"));
    }
  }

  return (
    <SettingsSection
      title={title}
      description={t(`${channel}.description`)}
      action={
        <Button
          type="submit"
          form={formId}
          size="sm"
          disabled={pending || !!account}
          className="shrink-0"
        >
          {account ? t("connected") : t("connect")}
        </Button>
      }
    >
      <SettingsRow
        label={t(`${channel}.configLabel`)}
        description={t(`${channel}.configDescription`)}
      >
        <div className="flex items-center justify-end gap-3">
          {account ? (
            <Badge variant="outline">
              {account.enabled ? t("active") : t("paused")}
            </Badge>
          ) : null}
          <span className="text-sm text-muted-foreground">{t("enabled")}</span>
          <Switch
            checked={account?.enabled ?? false}
            onCheckedChange={setEnabled}
            disabled={!account || pending}
            aria-label={t("enabledLabel", { name: title })}
          />
        </div>
      </SettingsRow>
      {account ? (
        <>
          <SettingsRow
            label={t("webhookUrl")}
            description={t("webhookUrlHelp")}
          >
            <code className="block rounded-md bg-muted px-3 py-2 text-xs break-all">
              {account.webhookUrl}
            </code>
          </SettingsRow>
          <SettingsRow
            label={t("verifyToken")}
            description={t("verifyTokenHelp")}
          >
            <Badge variant="outline">{t("set")}</Badge>
          </SettingsRow>
          <SettingsRow
            label={t("disconnect")}
            description={t("disconnectHelp")}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={disconnect}
            >
              {t("disconnectAction", { name: title })}
            </Button>
          </SettingsRow>
        </>
      ) : null}
      <form id={formId} onSubmit={onSubmit}>
        <div className="grid gap-4 p-4 @2xl:grid-cols-2 @2xl:gap-5 @2xl:p-5">
          {fields.map((field) => (
            <CredentialField
              key={field.name}
              field={field}
              value={values[field.name] ?? ""}
              onChange={(value) =>
                setValues((current) => ({ ...current, [field.name]: value }))
              }
              disabled={!!account}
            />
          ))}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {account?.warning ? (
            <p
              role="status"
              className="rounded-md bg-warning/10 px-3 py-2 text-sm text-warning-text"
            >
              {account.warning}
            </p>
          ) : null}
        </div>
      </form>
    </SettingsSection>
  );
}

export function ChannelsScreen() {
  const t = useTranslations("channels");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(orpc.channels.list.queryOptions());
  const accounts = new Map(
    data.accounts.map((account) => [account.channel, account]),
  );

  const mutation = useMutation({
    mutationFn: (input: ChannelCredentials) => client.channels.connect(input),
  });
  const toggle = useMutation({
    mutationFn: (input: { channel: Channel; enabled: boolean }) =>
      client.channels.setEnabled(input),
  });
  const removal = useMutation({
    mutationFn: (channel: Channel) => client.channels.disconnect({ channel }),
  });

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: orpc.channels.list.key() });
  }

  function connect(credentials: ChannelCredentials) {
    mutation.mutate(credentials, { onSuccess: refresh });
  }

  const pending = mutation.isPending || toggle.isPending || removal.isPending;
  const error = mutation.error ?? toggle.error ?? removal.error;

  return (
    <div className="flex flex-col gap-8 px-4 py-6 lg:px-6 lg:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error instanceof Error ? error.message : t("saveFailed")}
        </p>
      ) : null}
      <ChannelForm
        channel="telegram"
        fields={[
          {
            name: "botToken",
            label: t("telegram.botToken"),
            secret: true,
            placeholder: t("telegram.botTokenPlaceholder"),
            help: t("telegram.botTokenHelp"),
          },
        ]}
        account={accounts.get("telegram")}
        connect={connect}
        setEnabled={(enabled) =>
          toggle.mutate(
            { channel: "telegram", enabled },
            { onSuccess: refresh },
          )
        }
        disconnect={() => removal.mutate("telegram", { onSuccess: refresh })}
        pending={pending}
      />
      <ChannelForm
        channel="whatsapp"
        fields={[
          { name: "phoneNumberId", label: t("whatsapp.phoneNumberId") },
          {
            name: "accessToken",
            label: t("whatsapp.accessToken"),
            secret: true,
            help: t("whatsapp.accessTokenHelp"),
          },
          {
            name: "appSecret",
            label: t("whatsapp.appSecret"),
            secret: true,
          },
          {
            name: "verifyToken",
            label: t("whatsapp.verifyToken"),
            secret: true,
          },
        ]}
        account={accounts.get("whatsapp")}
        connect={connect}
        setEnabled={(enabled) =>
          toggle.mutate(
            { channel: "whatsapp", enabled },
            { onSuccess: refresh },
          )
        }
        disconnect={() => removal.mutate("whatsapp", { onSuccess: refresh })}
        pending={pending}
      />
      <ChannelForm
        channel="messenger"
        fields={[
          { name: "pageId", label: t("messenger.pageId") },
          {
            name: "pageAccessToken",
            label: t("messenger.pageAccessToken"),
            secret: true,
            help: t("messenger.pageAccessTokenHelp"),
          },
          {
            name: "appSecret",
            label: t("messenger.appSecret"),
            secret: true,
          },
          {
            name: "verifyToken",
            label: t("messenger.verifyToken"),
            secret: true,
          },
        ]}
        account={accounts.get("messenger")}
        connect={connect}
        setEnabled={(enabled) =>
          toggle.mutate(
            { channel: "messenger", enabled },
            { onSuccess: refresh },
          )
        }
        disconnect={() => removal.mutate("messenger", { onSuccess: refresh })}
        pending={pending}
      />
      <ChannelForm
        channel="sms"
        fields={[
          { name: "accountSid", label: t("sms.accountSid") },
          { name: "authToken", label: t("sms.authToken"), secret: true },
          {
            name: "fromNumber",
            label: t("sms.fromNumber"),
            placeholder: t("sms.fromNumberPlaceholder"),
          },
        ]}
        account={accounts.get("sms")}
        connect={connect}
        setEnabled={(enabled) =>
          toggle.mutate({ channel: "sms", enabled }, { onSuccess: refresh })
        }
        disconnect={() => removal.mutate("sms", { onSuccess: refresh })}
        pending={pending}
      />
      <ChannelForm
        channel="email"
        fields={[
          { name: "apiKey", label: t("email.apiKey"), secret: true },
          {
            name: "fromEmail",
            label: t("email.fromEmail"),
            placeholder: t("email.fromEmailPlaceholder"),
          },
          {
            name: "webhookSecret",
            label: t("email.webhookSecret"),
            secret: true,
          },
        ]}
        account={accounts.get("email")}
        connect={connect}
        setEnabled={(enabled) =>
          toggle.mutate({ channel: "email", enabled }, { onSuccess: refresh })
        }
        disconnect={() => removal.mutate("email", { onSuccess: refresh })}
        pending={pending}
      />
    </div>
  );
}
