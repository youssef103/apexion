"use client";

import { useMutation } from "@tanstack/react-query";
import {
  channelCredentialsSchema,
  type ChannelAccount,
  type ChannelCredentials,
} from "@systemcraft/shared";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { client } from "@/lib/orpc/client";
import { CHANNEL_FIELDS, SECRET_FIELDS, type Channel } from "./channel-meta";
import { useChannelErrorText } from "./use-channel-error-text";

type Values = Record<string, string>;

export function ConnectForm({
  channel,
  onConnected,
}: {
  channel: Channel;
  onConnected: (account: ChannelAccount) => void;
}) {
  const t = useTranslations("channels");
  const errorText = useChannelErrorText();
  const [values, setValues] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const formId = `channel-form-${channel}`;

  const connect = useMutation({
    mutationFn: (credentials: ChannelCredentials) =>
      client.channels.connect(credentials),
    onSuccess: (connected) => {
      setValues({});
      setError(null);
      onConnected(connected);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    connect.reset();
    const parsed = channelCredentialsSchema.safeParse({ channel, ...values });
    if (!parsed.success) {
      setError(t("enterDetails"));
      return;
    }
    connect.mutate(parsed.data);
  }

  const message =
    error ??
    (connect.error ? errorText(connect.error, channel, "connectFailed") : null);

  return (
    <form id={formId} onSubmit={onSubmit}>
      <div className="grid gap-4 p-4 @2xl:grid-cols-2 @2xl:gap-5 @2xl:p-5">
        {t.has(`${channel}.configDescription`) ? (
          <p className="max-w-[65ch] text-sm text-muted-foreground @2xl:col-span-2">
            {t(`${channel}.configDescription`)}
          </p>
        ) : null}
        {CHANNEL_FIELDS[channel].map((name) => {
          const id = `${formId}-${name}`;
          const helpId = `${id}-help`;
          const hasHelp = t.has(`${channel}.${name}Help`);
          const secret = SECRET_FIELDS.has(name);
          return (
            <Field key={name}>
              <FieldLabel htmlFor={id}>{t(`${channel}.${name}`)}</FieldLabel>
              <Input
                id={id}
                dir="ltr"
                type={secret ? "password" : "text"}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-describedby={hasHelp ? helpId : undefined}
                placeholder={
                  t.has(`${channel}.${name}Placeholder`)
                    ? t(`${channel}.${name}Placeholder`)
                    : undefined
                }
                value={values[name] ?? ""}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    [name]: event.target.value,
                  }))
                }
                disabled={connect.isPending}
                required
              />
              {hasHelp ? (
                <FieldDescription id={helpId}>
                  {t(`${channel}.${name}Help`)}
                </FieldDescription>
              ) : null}
            </Field>
          );
        })}
        <div className="flex flex-col gap-3 @2xl:col-span-2">
          {message ? <FieldError role="alert">{message}</FieldError> : null}
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={connect.isPending}
              className="w-full @2xl:w-auto"
            >
              {connect.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}
              {t("connect")}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
