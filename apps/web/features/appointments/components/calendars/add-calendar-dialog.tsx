"use client";

import {
  CONNECTION_CALENDAR_PROVIDERS,
  type AvailableCalendar,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import { isDefinedError } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ChevronLeftIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Badge,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Skeleton,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { CalendarProviderIcon } from "@/components/ui/calendar-provider-icon";
import { CalendarDot } from "./calendar-scope";
import { ProviderMark } from "./provider-mark";

type Provider = WorkspaceCalendar["provider"];
type Step = "provider" | "select" | "icloud" | "ics";
/** Which account the calendar list is read from. */
type Target = { provider: Provider; connectionId?: string };

const OAUTH_START: Partial<Record<Provider, string>> = {
  google: "/auth/google-calendar/start",
  microsoft: "/auth/microsoft-calendar/start",
};

function failureReason(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, data } = error as { code?: unknown; data?: unknown };
  if (code !== "CALENDAR_CONNECTION_FAILED") return null;
  if (typeof data !== "object" || data === null) return null;
  const { reason } = data as { reason?: unknown };
  return typeof reason === "string" ? reason : null;
}

function CheckRow({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="mt-0.5 after:inset-0"
      />
      <Label
        htmlFor={id}
        className="block min-h-6 cursor-pointer leading-5 font-normal"
      >
        {children}
      </Label>
    </div>
  );
}

function SelectStep({
  target,
  onDone,
  onReconnectForm,
}: {
  target: Target;
  onDone: () => void;
  onReconnectForm: () => void;
}) {
  const t = useTranslations("appointments");
  const id = useId();
  const queryClient = useQueryClient();
  const available = useQuery(
    orpc.workspaceCalendars.discover.queryOptions({
      input: { provider: target.provider, connectionId: target.connectionId },
      retry: false,
    }),
  );
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showInSchedule, setShowInSchedule] = useState(true);
  const [blocksBusy, setBlocksBusy] = useState(true);
  const [makeDefault, setMakeDefault] = useState(false);
  const { data: existing } = useSuspenseQuery(
    orpc.workspaceCalendars.list.queryOptions(),
  );
  const currentDefault = existing.find((calendar) => calendar.isDefault);

  const add = useMutation(
    orpc.workspaceCalendars.add.mutationOptions({
      onSuccess: async (calendars) => {
        await queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.key(),
        });
        toast.success(t("calendars.addedToast"));
        onDone();
        return calendars;
      },
      onError: () => toast.error(t("calendars.addFailed")),
    }),
  );

  if (available.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3 px-5 pb-5 sm:px-6">
        <span className="sr-only">{t("calendars.loadingAvailable")}</span>
        {[1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (available.isError) {
    const needsReconnect =
      isDefinedError(available.error) &&
      available.error.code === "CALENDAR_NOT_CONNECTED";
    return (
      <div className="flex flex-col gap-3 px-5 pb-5 sm:px-6">
        <FieldError>
          {needsReconnect
            ? t("calendars.reconnectNeeded")
            : t("calendars.loadFailed")}
        </FieldError>
        {needsReconnect && OAUTH_START[target.provider] ? (
          <Button
            type="button"
            variant="form-secondary"
            nativeButton={false}
            className="self-start"
            render={<a href={OAUTH_START[target.provider]} />}
          >
            {t("calendars.reconnect")}
          </Button>
        ) : needsReconnect ? (
          <Button
            type="button"
            variant="form-secondary"
            className="self-start"
            onClick={onReconnectForm}
          >
            {t("calendars.reconnect")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => void available.refetch()}
          >
            {t("calendars.retry")}
          </Button>
        )}
      </div>
    );
  }

  const calendars: AvailableCalendar[] = available.data;
  const selectable = calendars.filter((calendar) => !calendar.added);
  const addedColors = new Map(
    existing.map((calendar) => [calendar.externalId, calendar.color]),
  );
  const pickedWritable = [...picked].some(
    (id) => !calendars.find((c) => c.externalId === id)?.readOnly,
  );

  function toggle(externalId: string, on: boolean) {
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(externalId);
      else next.delete(externalId);
      return next;
    });
  }

  return (
    <>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pb-5 sm:px-6">
        <ul className="divide-y border-y">
          {calendars.map((calendar) => (
            <li
              key={calendar.externalId}
              className="flex items-center gap-3 px-1 py-3.5"
            >
              <Checkbox
                id={`${id}-${calendar.externalId}`}
                checked={calendar.added || picked.has(calendar.externalId)}
                disabled={calendar.added}
                onCheckedChange={(checked) =>
                  toggle(calendar.externalId, checked)
                }
                className="after:inset-0"
              />
              <Label
                htmlFor={`${id}-${calendar.externalId}`}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 font-normal"
              >
                <CalendarDot
                  color={
                    addedColors.get(calendar.externalId) ??
                    "var(--muted-foreground)"
                  }
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold wrap-anywhere">
                    {calendar.name}
                  </span>
                  <span className="block text-[13px] wrap-anywhere text-muted-foreground">
                    {calendar.readOnly
                      ? t("calendars.readOnlyBadge")
                      : (calendar.timezone ?? calendar.externalId)}
                  </span>
                </span>
              </Label>
              {calendar.added ? (
                <span className="text-xs text-muted-foreground">
                  {t("calendars.alreadyAdded")}
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        {selectable.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("calendars.nothingToAdd")}
          </p>
        ) : (
          <fieldset className="min-w-0 rounded-lg bg-muted/60 px-4 pb-3.5">
            <legend className="sr-only">{t("calendars.forAdded")}</legend>
            <p aria-hidden className="pt-3.5 pb-3 text-sm font-semibold">
              {t("calendars.forAdded")}
            </p>
            <div className="flex flex-col gap-2">
              <CheckRow checked={showInSchedule} onChange={setShowInSchedule}>
                {t("calendars.showInSchedule")}
              </CheckRow>
              <CheckRow checked={blocksBusy} onChange={setBlocksBusy}>
                {t("calendars.blocksBusy")}
              </CheckRow>
              <CheckRow
                checked={makeDefault && pickedWritable}
                disabled={!pickedWritable}
                onChange={setMakeDefault}
              >
                {t("calendars.receivesBookings")}
                {currentDefault ? (
                  <span className="text-muted-foreground">
                    {" "}
                    {t("calendars.replacesDefault", {
                      name: currentDefault.name,
                    })}
                  </span>
                ) : null}
              </CheckRow>
            </div>
          </fieldset>
        )}
      </div>

      <DialogFooter className="m-0 flex-row flex-wrap items-center justify-between bg-transparent px-5 sm:justify-between sm:px-6">
        <p role="status" className="text-[13px] text-muted-foreground">
          {t("calendars.selectedCount", { count: picked.size })}
        </p>
        <div className="ms-auto flex items-center gap-2">
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("common.cancel")}
          </DialogClose>
          <Button
            type="button"
            disabled={picked.size === 0 || add.isPending}
            onClick={() =>
              add.mutate({
                provider: target.provider,
                connectionId: target.connectionId,
                calendars: [...picked].map((externalId) => ({ externalId })),
                showInSchedule,
                blocksBusy,
                makeDefault: makeDefault && pickedWritable,
              })
            }
          >
            {add.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}
            {t("calendars.addCount", { count: picked.size })}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

function IcloudForm({ onConnected }: { onConnected: (id: string) => void }) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const [appleId, setAppleId] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const emailId = useId();
  const passwordId = useId();
  const connect = useMutation(
    orpc.workspaceCalendars.connectIcloud.mutationOptions({
      onSuccess: async (connection) => {
        await queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.key(),
        });
        onConnected(connection.id);
      },
    }),
  );
  const reason = connect.isError ? failureReason(connect.error) : null;
  return (
    <form
      className="flex min-h-0 flex-col gap-4 px-5 pb-5 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        connect.mutate({ appleId, appPassword });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={emailId}>{t("calendars.icloud.appleId")}</Label>
        <Input
          id={emailId}
          type="email"
          autoComplete="off"
          required
          value={appleId}
          onChange={(event) => setAppleId(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={passwordId}>{t("calendars.icloud.appPassword")}</Label>
        <Input
          id={passwordId}
          type="password"
          autoComplete="off"
          required
          minLength={8}
          value={appPassword}
          onChange={(event) => setAppPassword(event.target.value)}
          aria-describedby={`${passwordId}-hint`}
        />
        <p
          id={`${passwordId}-hint`}
          className="text-[13px] text-muted-foreground"
        >
          {t("calendars.icloud.hint")}
        </p>
      </div>
      {connect.isError ? (
        <FieldError>
          {reason === "apple_rejected"
            ? t("calendars.icloud.rejected")
            : t("calendars.icloud.unreachable")}
        </FieldError>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>
          {t("common.cancel")}
        </DialogClose>
        <Button type="submit" disabled={connect.isPending}>
          {connect.isPending ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          {t("calendars.icloud.connect")}
        </Button>
      </div>
    </form>
  );
}

function IcsForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const urlId = useId();
  const nameId = useId();
  const connect = useMutation(
    orpc.workspaceCalendars.connectIcs.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: orpc.workspaceCalendars.key(),
        });
        toast.success(t("calendars.addedToast"));
        onDone();
      },
    }),
  );
  const reason = connect.isError ? failureReason(connect.error) : null;
  return (
    <form
      className="flex min-h-0 flex-col gap-4 px-5 pb-5 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        connect.mutate({ url, name: name.trim() || undefined });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={urlId}>{t("calendars.ics.url")}</Label>
        <Input
          id={urlId}
          type="url"
          inputMode="url"
          dir="ltr"
          autoComplete="off"
          required
          placeholder="https://"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>{t("calendars.ics.name")}</Label>
        <Input
          id={nameId}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <p className="text-[13px] text-muted-foreground">
        {t("calendars.ics.note")}
      </p>
      {connect.isError ? (
        <FieldError>
          {reason === "link_invalid"
            ? t("calendars.ics.invalid")
            : t("calendars.ics.unreachable")}
        </FieldError>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>
          {t("common.cancel")}
        </DialogClose>
        <Button type="submit" disabled={connect.isPending}>
          {connect.isPending ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          {t("calendars.ics.connect")}
        </Button>
      </div>
    </form>
  );
}

function ProviderRow({
  provider,
  badge,
  href,
  onClick,
  disabled,
}: {
  provider: Provider;
  badge: { label: string; positive: boolean };
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations("appointments");
  return (
    <li>
      <Button
        type="button"
        variant="outline"
        nativeButton={!href}
        render={href ? <a href={href} /> : undefined}
        onClick={onClick}
        disabled={disabled}
        className="flex h-auto min-h-17 w-full justify-start gap-3.5 rounded-xl px-3 py-3 text-start whitespace-normal sm:px-4"
      >
        <ProviderMark provider={provider} className="size-10" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {t(`calendars.provider.${provider}`)}
          </span>
          <span className="block text-[13px] text-muted-foreground">
            {t(`calendars.provider.${provider}About`)}
          </span>
        </span>
        <Badge
          variant={badge.positive ? "outline" : "secondary"}
          className={
            badge.positive
              ? "shrink-0 border-transparent bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
              : "shrink-0"
          }
        >
          {badge.label}
        </Badge>
      </Button>
    </li>
  );
}

export function AddCalendarDialog({
  onOpenChange,
  initialStep = "provider",
}: {
  onOpenChange: (open: boolean) => void;
  initialStep?: Step;
}) {
  const t = useTranslations("appointments");
  const [step, setStep] = useState<Step>(initialStep);
  const [target, setTarget] = useState<Target>({ provider: "google" });
  const { data: status } = useSuspenseQuery(
    orpc.calendarConnection.getStatus.queryOptions(),
  );
  const { data: accounts } = useSuspenseQuery(
    orpc.workspaceCalendars.connections.queryOptions(),
  );
  const canConnect = status.connected || status.oauthConfigured;
  const accountFor = (
    provider: (typeof CONNECTION_CALENDAR_PROVIDERS)[number],
  ) => accounts.items.find((item) => item.provider === provider);
  const microsoft = accountFor("microsoft");
  const icloud = accountFor("icloud");
  const available = { label: t("calendars.available"), positive: true };
  const connected = { label: t("calendars.connected"), positive: true };
  const unavailable = { label: t("calendars.unavailable"), positive: false };

  function choose(next: Target) {
    setTarget(next);
    setStep("select");
  }

  const heading: Record<Step, [string, string]> = {
    provider: [t("calendars.addTitle"), t("calendars.addDescription")],
    select: [t("calendars.chooseTitle"), t("calendars.chooseDescription")],
    icloud: [t("calendars.icloud.title"), t("calendars.icloud.description")],
    ics: [t("calendars.ics.title"), t("calendars.ics.description")],
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="px-5 pe-12 pt-5 pb-4 sm:px-6 sm:pe-14 sm:pt-6">
          {step !== "provider" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStep("provider")}
              className="-ms-2 self-start text-muted-foreground"
            >
              <ChevronLeftIcon
                data-icon="inline-start"
                className="rtl:rotate-180"
                aria-hidden
              />
              {t("calendars.providers")}
            </Button>
          ) : null}
          <DialogTitle
            key={step}
            ref={(title) => {
              if (step !== "provider") title?.focus();
            }}
            tabIndex={-1}
            className="flex items-center gap-2 text-xl leading-tight font-semibold"
          >
            {step !== "provider" ? (
              <CalendarProviderIcon
                provider={step === "select" ? target.provider : step}
              />
            ) : null}
            {heading[step][0]}
          </DialogTitle>
          <DialogDescription>{heading[step][1]}</DialogDescription>
        </DialogHeader>

        {step === "provider" ? (
          <ul className="flex min-h-0 flex-col gap-2.5 overflow-y-auto px-5 pb-5 sm:px-6">
            <ProviderRow
              provider="google"
              badge={
                status.connected
                  ? connected
                  : canConnect
                    ? available
                    : unavailable
              }
              href={
                canConnect && !status.connected
                  ? "/auth/google-calendar/start"
                  : undefined
              }
              onClick={
                status.connected
                  ? () => choose({ provider: "google" })
                  : undefined
              }
              disabled={!canConnect}
            />
            <ProviderRow
              provider="microsoft"
              badge={
                microsoft && !microsoft.needsReconnect
                  ? connected
                  : accounts.microsoftConfigured
                    ? available
                    : unavailable
              }
              href={
                accounts.microsoftConfigured &&
                (!microsoft || microsoft.needsReconnect)
                  ? "/auth/microsoft-calendar/start"
                  : undefined
              }
              onClick={
                microsoft && !microsoft.needsReconnect
                  ? () =>
                      choose({
                        provider: "microsoft",
                        connectionId: microsoft.id,
                      })
                  : undefined
              }
              disabled={!accounts.microsoftConfigured && !microsoft}
            />
            <ProviderRow
              provider="icloud"
              badge={icloud && !icloud.needsReconnect ? connected : available}
              onClick={
                icloud && !icloud.needsReconnect
                  ? () =>
                      choose({ provider: "icloud", connectionId: icloud.id })
                  : () => setStep("icloud")
              }
            />
            <ProviderRow
              provider="ics"
              badge={available}
              onClick={() => setStep("ics")}
            />
          </ul>
        ) : step === "select" ? (
          <SelectStep
            target={target}
            onDone={() => onOpenChange(false)}
            onReconnectForm={() =>
              setStep(target.provider === "icloud" ? "icloud" : "provider")
            }
          />
        ) : step === "icloud" ? (
          <IcloudForm
            onConnected={(connectionId) =>
              choose({ provider: "icloud", connectionId })
            }
          />
        ) : (
          <IcsForm onDone={() => onOpenChange(false)} />
        )}
        {step === "provider" ? (
          <DialogFooter className="m-0 flex-row flex-wrap items-center justify-between bg-transparent px-5 sm:justify-between sm:px-6">
            <p className="text-[13px] text-muted-foreground">
              {t("calendars.providerFootnote")}
            </p>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
