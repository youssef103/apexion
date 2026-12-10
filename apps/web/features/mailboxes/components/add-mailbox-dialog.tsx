"use client";

import {
  connectImapMailboxSchema,
  connectResendMailboxSchema,
  connectSmtpMailboxSchema,
  isLocationFeatureEnabled,
  type LocationFeatureId,
  type MailboxProvider,
} from "@systemcraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Label,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import {
  connectionFailureReason,
  MailboxProviderMark,
  OAUTH_START,
} from "./mailbox-parts";

type Step = "provider" | "imap" | "smtp" | "resend";

export type ReconnectTarget = {
  provider: MailboxProvider;
  address: string;
  displayName: string | null;
};

function TextField({
  label,
  description,
  ...input
}: {
  label: string;
  description?: string;
} & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} {...input} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

type Server = { host: string; port: string; secure: boolean };

function ServerFields({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: Server;
  onChange: (next: Server) => void;
  disabled: boolean;
}) {
  const t = useTranslations("settings");
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <TextField
          label={t("mailboxes.host")}
          value={value.host}
          onChange={(event) => onChange({ ...value, host: event.target.value })}
          placeholder="mail.example.com"
          autoComplete="off"
          required
          disabled={disabled}
        />
        <TextField
          label={t("mailboxes.port")}
          value={value.port}
          inputMode="numeric"
          onChange={(event) => onChange({ ...value, port: event.target.value })}
          required
          disabled={disabled}
        />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={value.secure}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onChange({ ...value, secure: checked === true })
          }
        />
        <Label htmlFor={id} className="font-normal">
          {t("mailboxes.implicitTls")}
        </Label>
      </div>
    </fieldset>
  );
}

function ProviderRow({
  provider,
  title,
  description,
  href,
  disabled,
  onClick,
}: {
  provider: MailboxProvider;
  title: string;
  description: ReactNode;
  href?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const body = (
    <>
      <MailboxProviderMark provider={provider} />
      <span className="flex min-w-0 flex-1 flex-col text-start">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
      <ChevronRightIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
      />
    </>
  );
  const className =
    "flex w-full items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring aria-disabled:pointer-events-none aria-disabled:opacity-50";
  return href && !disabled ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <button
      type="button"
      className={className}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {body}
    </button>
  );
}

function port(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function AddMailboxDialog({
  open,
  onOpenChange,
  outlookConfigured,
  googleConfigured,
  yahooConfigured,
  reconnect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  outlookConfigured: boolean;
  googleConfigured: boolean;
  yahooConfigured: boolean;
  /** Opens straight on the form for a mailbox that needs its login again. */
  reconnect: ReconnectTarget | null;
}) {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const { data: features } = useQuery(orpc.features.get.queryOptions());
  // The server enforces these too; until the flags load, every option shows.
  const providerOn = (id: LocationFeatureId) =>
    !features || isLocationFeatureEnabled(features, id);
  const initialStep: Step =
    reconnect?.provider === "imap" ||
    reconnect?.provider === "smtp" ||
    reconnect?.provider === "resend"
      ? reconnect.provider
      : "provider";
  const [step, setStep] = useState<Step>(initialStep);
  const [address, setAddress] = useState(reconnect?.address ?? "");
  const [displayName, setDisplayName] = useState(reconnect?.displayName ?? "");
  const [username, setUsername] = useState(reconnect?.address ?? "");
  // The login is usually the address itself: mirror it until it's edited.
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [imap, setImap] = useState<Server>({
    host: "",
    port: "993",
    secure: true,
  });
  const [smtp, setSmtp] = useState<Server>({
    host: "",
    port: "465",
    secure: true,
  });
  const [formError, setFormError] = useState<string | null>(null);

  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: orpc.mailboxes.key() });
    toast.success(t("mailboxes.connectedToast"));
    onOpenChange(false);
  };
  const failed = (error: unknown) => {
    const reason = connectionFailureReason(error);
    setFormError(
      reason ? t(`mailboxes.failure.${reason}`) : t("mailboxes.connectFailed"),
    );
  };
  const connect = useMutation({
    mutationFn: async (kind: Exclude<Step, "provider">) => {
      const base = {
        address,
        ...(displayName.trim() ? { displayName } : {}),
      };
      if (kind === "imap") {
        const input = connectImapMailboxSchema.safeParse({
          ...base,
          username,
          password,
          imap: { host: imap.host, port: port(imap.port), secure: imap.secure },
          smtp: { host: smtp.host, port: port(smtp.port), secure: smtp.secure },
        });
        if (!input.success) throw new Error("invalid");
        return client.mailboxes.connectImap(input.data);
      }
      if (kind === "smtp") {
        const input = connectSmtpMailboxSchema.safeParse({
          ...base,
          username,
          password,
          smtp: { host: smtp.host, port: port(smtp.port), secure: smtp.secure },
        });
        if (!input.success) throw new Error("invalid");
        return client.mailboxes.connectSmtp(input.data);
      }
      const input = connectResendMailboxSchema.safeParse({
        ...base,
        apiKey,
        webhookSecret,
      });
      if (!input.success) throw new Error("invalid");
      return client.mailboxes.connectResend(input.data);
    },
    onSuccess: done,
    onError: (error) =>
      error instanceof Error && error.message === "invalid"
        ? setFormError(t("mailboxes.checkDetails"))
        : failed(error),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "provider") return;
    setFormError(null);
    connect.mutate(step);
  }

  const pending = connect.isPending;
  const titles: Record<Step, string> = {
    provider: t("mailboxes.addTitle"),
    imap: t("mailboxes.imapTitle"),
    smtp: t("mailboxes.smtpTitle"),
    resend: t("mailboxes.resendTitle"),
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{titles[step]}</DialogTitle>
          <DialogDescription>
            {step === "provider"
              ? t("mailboxes.addDescription")
              : t("mailboxes.formDescription")}
          </DialogDescription>
        </DialogHeader>

        {step === "provider" ? (
          <div className="flex flex-col gap-2">
            {providerOn("mailboxOutlook") ? (
              <ProviderRow
                provider="outlook"
                title={t("mailboxes.providerOutlook")}
                description={
                  outlookConfigured
                    ? t("mailboxes.providerOutlookDescription")
                    : t("mailboxes.notConfigured")
                }
                href={OAUTH_START.outlook}
                disabled={!outlookConfigured}
              />
            ) : null}
            {providerOn("mailboxGoogle") ? (
              <ProviderRow
                provider="google"
                title={t("mailboxes.providerGoogle")}
                description={
                  googleConfigured
                    ? t("mailboxes.providerGoogleDescription")
                    : t("mailboxes.notConfigured")
                }
                href={OAUTH_START.google}
                disabled={!googleConfigured}
              />
            ) : null}
            {providerOn("mailboxYahoo") ? (
              <ProviderRow
                provider="yahoo"
                title={t("mailboxes.providerYahoo")}
                description={
                  yahooConfigured
                    ? t("mailboxes.providerYahooDescription")
                    : t("mailboxes.notConfigured")
                }
                href={OAUTH_START.yahoo}
                disabled={!yahooConfigured}
              />
            ) : null}
            {providerOn("mailboxImap") ? (
              <ProviderRow
                provider="imap"
                title={t("mailboxes.providerImap")}
                description={t("mailboxes.providerImapDescription")}
                onClick={() => setStep("imap")}
              />
            ) : null}
            {providerOn("mailboxSmtp") ? (
              <ProviderRow
                provider="smtp"
                title={t("mailboxes.providerSmtp")}
                description={t("mailboxes.providerSmtpDescription")}
                onClick={() => setStep("smtp")}
              />
            ) : null}
            {providerOn("mailboxResend") ? (
              <ProviderRow
                provider="resend"
                title={t("mailboxes.providerResend")}
                description={t("mailboxes.providerResendDescription")}
                onClick={() => setStep("resend")}
              />
            ) : null}
          </div>
        ) : (
          <form
            id="add-mailbox-form"
            onSubmit={submit}
            className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pe-1"
          >
            <TextField
              label={t("mailboxes.address")}
              type="email"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                if (!usernameEdited) setUsername(event.target.value);
              }}
              placeholder="support@example.com"
              autoComplete="off"
              required
              disabled={pending || reconnect !== null}
            />
            <TextField
              label={t("mailboxes.senderName")}
              description={t("mailboxes.senderNameDescription")}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              disabled={pending}
            />
            {step === "resend" ? (
              <>
                <TextField
                  label={t("mailboxes.apiKey")}
                  type="password"
                  autoComplete="off"
                  placeholder="re_..."
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  required
                  disabled={pending}
                />
                <TextField
                  label={t("mailboxes.webhookSecret")}
                  description={t("mailboxes.webhookSecretDescription")}
                  type="password"
                  autoComplete="off"
                  value={webhookSecret}
                  onChange={(event) => setWebhookSecret(event.target.value)}
                  required
                  disabled={pending}
                />
              </>
            ) : (
              <>
                <TextField
                  label={t("mailboxes.username")}
                  description={t("mailboxes.usernameDescription")}
                  value={username}
                  onChange={(event) => {
                    setUsernameEdited(true);
                    setUsername(event.target.value);
                  }}
                  autoComplete="off"
                  required
                  disabled={pending}
                />
                <TextField
                  label={t("mailboxes.password")}
                  description={t("mailboxes.passwordDescription")}
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  disabled={pending}
                />
                {step === "imap" ? (
                  <ServerFields
                    label={t("mailboxes.imapServer")}
                    value={imap}
                    onChange={setImap}
                    disabled={pending}
                  />
                ) : null}
                <ServerFields
                  label={t("mailboxes.smtpServer")}
                  value={smtp}
                  onChange={setSmtp}
                  disabled={pending}
                />
              </>
            )}
            {formError ? (
              <FieldError role="alert" className="break-words">
                {formError}
              </FieldError>
            ) : null}
          </form>
        )}

        <DialogFooter className="sm:justify-between">
          {step !== "provider" && reconnect === null ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setFormError(null);
                setStep("provider");
              }}
              disabled={pending}
            >
              <ChevronLeftIcon aria-hidden className="rtl:rotate-180" />
              {t("mailboxes.back")}
            </Button>
          ) : (
            <span />
          )}
          {step !== "provider" ? (
            <Button type="submit" form="add-mailbox-form" disabled={pending}>
              {pending ? t("mailboxes.checking") : t("mailboxes.connect")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
