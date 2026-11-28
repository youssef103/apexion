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
        type={disabled ? "password" : "text"}
        autoComplete="off"
        placeholder={disabled ? "••••••••" : field.placeholder}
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
  title,
  description,
  configLabel,
  configDescription,
  fields,
  account,
  connect,
  setEnabled,
  disconnect,
  pending,
}: {
  channel: Channel;
  title: string;
  description: string;
  configLabel: string;
  configDescription: string;
  fields: readonly Field[];
  account?: ChannelAccount;
  connect: (credentials: ChannelCredentials) => void;
  setEnabled: (enabled: boolean) => void;
  disconnect: () => void;
  pending: boolean;
}) {
  const [values, setValues] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const formId = `channel-form-${channel}`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const credentials = { channel, ...values };
    try {
      connect(credentials as ChannelCredentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect");
    }
  }

  return (
    <SettingsSection
      title={title}
      description={description}
      action={
        <Button
          type="submit"
          form={formId}
          size="sm"
          disabled={pending || !!account}
          className="shrink-0"
        >
          {account ? "Connected" : "Connect"}
        </Button>
      }
    >
      <SettingsRow label={configLabel} description={configDescription}>
        <div className="flex items-center justify-end gap-3">
          {account ? (
            <Badge variant="outline">
              {account.enabled ? "Active" : "Paused"}
            </Badge>
          ) : null}
          <span className="text-sm text-muted-foreground">Enabled</span>
          <Switch
            checked={account?.enabled ?? false}
            onCheckedChange={setEnabled}
            disabled={!account || pending}
            aria-label={`${title} enabled`}
          />
        </div>
      </SettingsRow>
      {account ? (
        <>
          <SettingsRow
            label="Webhook URL"
            description="Use this in your provider's app settings."
          >
            <code className="block rounded-md bg-muted px-3 py-2 text-xs break-all">
              {account.webhookUrl}
            </code>
          </SettingsRow>
          <SettingsRow
            label="Verify token"
            description="Configured (not shown for security). Delete and reconnect to change it."
          >
            <Badge variant="outline">Set</Badge>
          </SettingsRow>
          <SettingsRow
            label="Disconnect"
            description="Removes the saved credentials. Messages can no longer reach this channel."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={disconnect}
            >
              Disconnect {title}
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

export function ChannelsScreen() {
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
          Channels
        </h1>
        <p className="text-sm text-muted-foreground">
          Let visitors reach you where they already are. Replies from you and
          the agent go back through the same channel.
        </p>
      </header>
      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error instanceof Error
            ? error.message
            : "Could not save the channel. Try again."}
        </p>
      ) : null}
      <ChannelForm
        channel="telegram"
        title="Telegram"
        description="The bot your visitors talk to on Telegram. Their messages and your replies stay in the same chat."
        configLabel="Bot"
        configDescription="Create a bot with @BotFather in Telegram and paste its token here."
        fields={[
          {
            name: "botToken",
            label: "Bot token",
            secret: true,
            placeholder: "123456789:AA...",
            help: "The token is verified with Telegram when you save, so a wrong one is refused here rather than failing silently later.",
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
        title="WhatsApp"
        description="The WhatsApp Business number visitors message. Replies from you and the agent go back to the same conversation."
        configLabel="Phone number"
        configDescription="Use the phone number id, access token, app secret and verify token from your Meta app."
        fields={[
          { name: "phoneNumberId", label: "Phone number id" },
          {
            name: "accessToken",
            label: "Access token",
            secret: true,
            help: "Checked with Meta when you save so a wrong value is caught right away.",
          },
          { name: "appSecret", label: "App secret", secret: true },
          { name: "verifyToken", label: "Verify token", secret: true },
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
        title="Messenger"
        description="The Facebook Page visitors message. Replies from you and the agent go back to the same conversation."
        configLabel="Page"
        configDescription="Create a Meta app for your Page and paste its credentials here."
        fields={[
          { name: "pageId", label: "Page id" },
          {
            name: "pageAccessToken",
            label: "Page access token",
            secret: true,
            help: "Checked with Meta when you save so a wrong value is caught right away.",
          },
          { name: "appSecret", label: "App secret", secret: true },
          { name: "verifyToken", label: "Verify token", secret: true },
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
        title="SMS"
        description="The Twilio number visitors text. Replies and photos go back to the same phone conversation."
        configLabel="Phone number"
        configDescription="Use a Twilio phone number and its account credentials. Point the number's messaging webhook at the URL below."
        fields={[
          { name: "accountSid", label: "Account SID" },
          { name: "authToken", label: "Auth token", secret: true },
          {
            name: "fromNumber",
            label: "Twilio number",
            placeholder: "+15551234567",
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
        title="Email"
        description="The support address visitors email. Replies go back in the same subject thread."
        configLabel="Inbox"
        configDescription="Use a Resend API key, your verified sending address, and the webhook secret. Subscribe to email.received in Resend."
        fields={[
          { name: "apiKey", label: "API key", secret: true },
          {
            name: "fromEmail",
            label: "Support address",
            placeholder: "support@example.com",
          },
          { name: "webhookSecret", label: "Webhook secret", secret: true },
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
