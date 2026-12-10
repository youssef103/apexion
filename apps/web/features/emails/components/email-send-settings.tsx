"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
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
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  abTestIssue,
  EMAIL_VARIANT_HTML_MAX,
  EMAIL_VARIANT_LABELS,
  EMAIL_WEEKDAYS,
  emailDispatchChannelSchema,
  emailModeBlocker,
  emailSendScheduleSchema,
  evenVariantWeights,
  GENERIC_MERGE_CONTACT,
  isoToZonedWallTime,
  isValidIanaTimeZone,
  resolveMergeTokensInHtml,
  SMART_SEND_MIN_DELIVERED,
  variantHtmlIssue,
  zonedWallTimeToIso,
  type EmailDispatchMode,
  type EmailSendSchedule,
  type EmailWeekday,
  type MarketingEmailCampaign,
  type MarketingEmailCampaignSettings,
  type MarketingEmailDispatch,
} from "@systemcraft/shared";
import { InfoIcon, PauseIcon, PlayIcon, SendIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { EmailPreview } from "./email-preview";
import { ErrorNote, useReadableError } from "./emails-shared";

type SettingsMode = "batch" | "rss" | "smart";

/** Schedule fields with their own validation message. */
const SCHEDULE_FIELDS = [
  "start",
  "size",
  "everyHours",
  "days",
  "window",
  "feedUrl",
  "weekday",
  "time",
  "maxItems",
  "windowHours",
  "timezone",
] as const;

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function useCampaignSettings(id: string | null) {
  return useQuery({
    ...orpc.marketing.emails.campaigns.getSettings.queryOptions({
      input: { id: id ?? "" },
    }),
    enabled: id !== null,
  });
}

function useWorkspaceZone(): string {
  const profile = useQuery(orpc.workspace.get.queryOptions());
  const zone = profile.data?.timeZone;
  return zone && isValidIanaTimeZone(zone) ? zone : browserZone();
}

function editable(campaign: MarketingEmailCampaign) {
  return campaign.status === "draft" || campaign.status === "failed";
}

function InfoNote({ text, warning = false }: { text: string; warning?: boolean }) {
  const Icon = warning ? TriangleAlertIcon : InfoIcon;
  return (
    <p
      className={
        warning
          ? "flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          : "flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
      }
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** Feed fields an RSS campaign's subject and content can place. */
const RSS_TOKENS = ["{{rss.title}}", "{{rss.link}}", "{{rss.summary}}", "{{rss.image}}"] as const;

/** Why the chosen sender can't run a mode, as a translated sentence, or null. */
function useBlockerText() {
  const t = useTranslations("marketing");
  return (mode: EmailDispatchMode, channel: string | null): string | null => {
    const parsed = emailDispatchChannelSchema.safeParse(channel);
    if (!parsed.success) return null;
    const blocker = emailModeBlocker(mode, parsed.data);
    return blocker ? t(`emails.dispatch.blocker.${blocker}`) : null;
  };
}

/**
 * What happens when a batch / RSS / Smart Send campaign or an A/B test is
 * started from the send dialog, and why it can't be with the chosen sender.
 */
export function EmailActivationNote({
  abTest,
  mode,
  channel,
  contactsOnly,
}: {
  abTest: boolean;
  mode: SettingsMode | null;
  channel: string | null;
  contactsOnly: boolean;
}) {
  const t = useTranslations("marketing");
  const blockerText = useBlockerText();
  const blocked = abTest
    ? blockerText("ab", channel)
    : mode
      ? blockerText(mode, channel)
      : null;
  return (
    <div className="flex flex-col gap-2">
      {abTest ? <InfoNote text={t("emails.dispatch.abNote")} /> : null}
      {blocked ? <InfoNote warning text={blocked} /> : null}
      {contactsOnly ? <InfoNote warning text={t("emails.dispatch.contactsOnly")} /> : null}
    </div>
  );
}

function useCampaignDispatch(id: string | null) {
  return useQuery({
    ...orpc.marketing.emails.campaigns.getDispatch.queryOptions({
      input: { id: id ?? "" },
    }),
    enabled: id !== null,
    refetchInterval: (query) => {
      const phase = query.state.data?.phase;
      return phase && phase !== "done" && phase !== "failed" && phase !== "paused" ? 30_000 : false;
    },
  });
}

/** Progress of an activated campaign, with pause / resume. */
export function EmailDispatchStatus({ campaignId }: { campaignId: string }) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const dispatch = useCampaignDispatch(campaignId);
  const toggle = useMutation({
    mutationFn: async (action: "pause" | "resume") => {
      const call =
        action === "pause"
          ? client.marketing.emails.campaigns.pause({ id: campaignId })
          : client.marketing.emails.campaigns.resume({ id: campaignId });
      const [err, data] = await safe(call);
      if (err) throw err;
      return data;
    },
    onSuccess: async (_data, action) => {
      await queryClient.invalidateQueries({ queryKey: orpc.marketing.emails.campaigns.key() });
      toast.success(action === "pause" ? t("emails.dispatch.paused") : t("emails.dispatch.resumed"));
    },
  });
  const data: MarketingEmailDispatch | null | undefined = dispatch.data;
  if (!data || data.mode === "track") return null;
  const { progress } = data;
  const running = !["done", "failed", "paused"].includes(data.phase);
  return (
    <section
      aria-label={t("emails.dispatch.statusTitle")}
      className="flex flex-col gap-2 rounded-xl border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          {t("emails.dispatch.statusTitle")}{" "}
          <Badge variant="outline">{t(`emails.dispatch.phase.${data.phase}`)}</Badge>
        </p>
        {running || data.phase === "paused" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={toggle.isPending}
            onClick={() => toggle.mutate(data.phase === "paused" ? "resume" : "pause")}
          >
            {data.phase === "paused" ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}
            {data.phase === "paused" ? t("emails.dispatch.resume") : t("emails.dispatch.pause")}
          </Button>
        ) : null}
      </div>
      {data.mode !== "rss" ? (
        <p className="text-muted-foreground">
          {t("emails.dispatch.progress", {
            sent: progress.sent,
            total: progress.total - progress.skipped,
          })}
          {progress.failed + progress.unknown > 0
            ? ` · ${t("emails.dispatch.notDelivered", { count: progress.failed + progress.unknown })}`
            : ""}
          {progress.skipped > 0 ? ` · ${t("emails.dispatch.skipped", { count: progress.skipped })}` : ""}
        </p>
      ) : (
        <p className="text-muted-foreground">{t("emails.dispatch.rssRunning")}</p>
      )}
      {data.winner ? (
        <p className="text-muted-foreground">{t("emails.dispatch.winner", { label: data.winner })}</p>
      ) : null}
      {running && data.nextRunAt ? (
        <p className="text-muted-foreground">
          {t("emails.dispatch.nextRun", { time: new Date(data.nextRunAt).toLocaleString() })}
        </p>
      ) : null}
      {data.resendState !== "none" ? (
        <p className="text-muted-foreground">{t(`emails.dispatch.resend.${data.resendState}`)}</p>
      ) : null}
      {data.lastError ? <ErrorNote message={data.lastError} /> : null}
      {toggle.error ? <ErrorNote message={readableError(toggle.error)} /> : null}
    </section>
  );
}

type FormState = {
  start: string;
  size: string;
  everyHours: string;
  days: EmailWeekday[];
  useWindow: boolean;
  windowStart: string;
  windowEnd: string;
  feedUrl: string;
  frequency: "daily" | "weekly";
  weekday: EmailWeekday;
  time: string;
  maxItems: string;
  skipIfEmpty: boolean;
  windowHours: string;
  timezone: string;
};

function initialForm(schedule: EmailSendSchedule | null, zone: string): FormState {
  const timezone = schedule?.timezone ?? zone;
  const base: FormState = {
    start: "",
    size: "1000",
    everyHours: "4",
    days: ["MON", "TUE", "WED", "THU", "FRI"],
    useWindow: true,
    windowStart: "08:00",
    windowEnd: "17:00",
    feedUrl: "",
    frequency: "daily",
    weekday: "MON",
    time: "09:00",
    maxItems: "5",
    skipIfEmpty: true,
    windowHours: "24",
    timezone,
  };
  if (!schedule) return base;
  switch (schedule.mode) {
    case "batch":
      return {
        ...base,
        start: isoToZonedWallTime(schedule.start, timezone),
        size: String(schedule.size),
        everyHours: String(schedule.everyHours),
        days: schedule.days,
        useWindow: !!schedule.window,
        windowStart: schedule.window?.start ?? base.windowStart,
        windowEnd: schedule.window?.end ?? base.windowEnd,
      };
    case "rss":
      return {
        ...base,
        feedUrl: schedule.feedUrl,
        frequency: schedule.frequency,
        weekday: schedule.weekday ?? "MON",
        time: schedule.time,
        maxItems: String(schedule.maxItems),
        skipIfEmpty: schedule.skipIfEmpty,
      };
    case "smart":
      return {
        ...base,
        start: isoToZonedWallTime(schedule.start, timezone),
        windowHours: String(schedule.windowHours),
      };
    default:
      return base;
  }
}

function buildSchedule(mode: SettingsMode, form: FormState): unknown {
  const start = zonedWallTimeToIso(form.start, form.timezone) ?? "";
  switch (mode) {
    case "batch":
      return {
        mode,
        start,
        size: Number(form.size),
        everyHours: Number(form.everyHours),
        days: form.days,
        ...(form.useWindow
          ? { window: { start: form.windowStart, end: form.windowEnd } }
          : {}),
        timezone: form.timezone,
      };
    case "rss":
      return {
        mode,
        feedUrl: form.feedUrl.trim(),
        frequency: form.frequency,
        ...(form.frequency === "weekly" ? { weekday: form.weekday } : {}),
        time: form.time,
        maxItems: Number(form.maxItems),
        skipIfEmpty: form.skipIfEmpty,
        timezone: form.timezone,
      };
    case "smart":
      return {
        mode,
        start,
        windowHours: Number(form.windowHours),
        timezone: form.timezone,
      };
  }
}

/**
 * Batch / RSS / Smart Send settings. Saved with the campaign; the send dialog
 * starts sending with them, and the scheduled send tick does the rest.
 */
export function EmailModeSettings({
  campaign,
  mode,
  channel = null,
}: {
  campaign: MarketingEmailCampaign;
  mode: SettingsMode;
  /** The sender chosen in the dialog ("mailbox" or a provider), to say whether it can run the mode. */
  channel?: string | null;
}) {
  const t = useTranslations("marketing");
  const settings = useCampaignSettings(campaign.id);
  const zone = useWorkspaceZone();
  if (settings.isLoading) return <Skeleton className="h-48 w-full" />;
  if (settings.isError || !settings.data) {
    return <ErrorNote message={t("common.somethingWrong")} />;
  }
  const saved = settings.data.schedule?.mode === mode ? settings.data.schedule : null;
  return (
    <ModeSettingsForm
      key={`${campaign.id}:${mode}:${saved ? JSON.stringify(saved) : "new"}`}
      campaign={campaign}
      mode={mode}
      saved={saved}
      otherMode={
        settings.data.schedule && settings.data.schedule.mode !== mode
          ? settings.data.schedule.mode
          : null
      }
      zone={zone}
      channel={channel}
    />
  );
}

function ModeSettingsForm({
  campaign,
  mode,
  saved,
  otherMode,
  zone,
  channel,
}: {
  campaign: MarketingEmailCampaign;
  mode: SettingsMode;
  saved: EmailSendSchedule | null;
  otherMode: EmailSendSchedule["mode"] | null;
  zone: string;
  channel: string | null;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => initialForm(saved, zone));
  const [issue, setIssue] = useState<string | null>(null);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const canEdit = editable(campaign);

  const save = useMutation({
    mutationFn: async (schedule: EmailSendSchedule | null) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.saveSchedule({ id: campaign.id, schedule }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async (_data, schedule) => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.emails.campaigns.getSettings.key(),
      });
      toast.success(schedule ? t("emails.schedule.saved") : t("emails.schedule.cleared"));
    },
  });

  function submit() {
    setIssue(null);
    const parsed = emailSendScheduleSchema.safeParse(buildSchedule(mode, form));
    if (!parsed.success) {
      const field = String(parsed.error.issues[0]?.path[0] ?? "");
      setIssue(
        (SCHEDULE_FIELDS as readonly string[]).includes(field)
          ? t(`emails.schedule.issue.${field as (typeof SCHEDULE_FIELDS)[number]}`)
          : t("common.somethingWrong"),
      );
      return;
    }
    save.mutate(parsed.data);
  }

  const dayLabel = (day: EmailWeekday) => t(`emails.schedule.weekday.${day}`);
  const zoneValid = isValidIanaTimeZone(form.timezone);
  const blocked = useBlockerText()(mode, channel);

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? null : <EmailDispatchStatus campaignId={campaign.id} />}
      <InfoNote
        text={
          mode === "smart"
            ? t("emails.dispatch.modeHow.smart", { count: SMART_SEND_MIN_DELIVERED })
            : t(`emails.dispatch.modeHow.${mode}`)
        }
      />
      {blocked ? <InfoNote warning text={blocked} /> : null}
      {mode === "rss" ? (
        <p className="text-sm text-muted-foreground">
          {t("emails.dispatch.rssTokens")}{" "}
          {RSS_TOKENS.map((token) => (
            <code key={token} className="me-1 rounded bg-muted px-1 py-0.5 text-xs" dir="ltr">
              {token}
            </code>
          ))}
        </p>
      ) : null}
      {canEdit && !saved ? (
        <p className="text-sm text-muted-foreground">{t("emails.dispatch.saveFirst")}</p>
      ) : null}
      {otherMode ? (
        <p className="text-sm text-muted-foreground">
          {t("emails.schedule.replacesOther", { mode: t(`emails.schedule.mode.${otherMode}`) })}
        </p>
      ) : null}
      {!canEdit ? (
        <p className="text-sm text-muted-foreground">{t("emails.schedule.draftOnly")}</p>
      ) : null}
      {issue ? <ErrorNote message={issue} /> : null}
      {save.error ? <ErrorNote message={readableError(save.error)} /> : null}

      <fieldset disabled={!canEdit || save.isPending} className="grid gap-4 sm:grid-cols-2">
        {mode === "batch" || mode === "smart" ? (
          <Field>
            <FieldLabel htmlFor="email-mode-start">{t("emails.schedule.start")}</FieldLabel>
            <Input
              id="email-mode-start"
              type="datetime-local"
              value={form.start}
              onChange={(event) => set("start", event.target.value)}
            />
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="email-mode-zone">{t("emails.schedule.timezone")}</FieldLabel>
          <Input
            id="email-mode-zone"
            value={form.timezone}
            aria-invalid={!zoneValid}
            onChange={(event) => set("timezone", event.target.value.trim())}
          />
          {!zoneValid ? (
            <FieldDescription className="text-destructive">
              {t("emails.schedule.timezoneInvalid")}
            </FieldDescription>
          ) : null}
        </Field>

        {mode === "batch" ? (
          <>
            <Field>
              <FieldLabel htmlFor="email-batch-size">{t("emails.schedule.batchSize")}</FieldLabel>
              <Input
                id="email-batch-size"
                type="number"
                min={1}
                max={100000}
                value={form.size}
                onChange={(event) => set("size", event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="email-batch-every">{t("emails.schedule.everyHours")}</FieldLabel>
              <Input
                id="email-batch-every"
                type="number"
                min={1}
                max={168}
                value={form.everyHours}
                onChange={(event) => set("everyHours", event.target.value)}
              />
            </Field>
            <fieldset className="flex flex-col gap-2 sm:col-span-2">
              <legend className="text-sm font-medium">{t("emails.schedule.days")}</legend>
              <div className="flex flex-wrap gap-3">
                {EMAIL_WEEKDAYS.map((day) => (
                  <label key={day} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.days.includes(day)}
                      onCheckedChange={(checked) =>
                        set(
                          "days",
                          checked
                            ? EMAIL_WEEKDAYS.filter((d) => d === day || form.days.includes(d))
                            : form.days.filter((d) => d !== day),
                        )
                      }
                    />
                    {dayLabel(day)}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox
                checked={form.useWindow}
                onCheckedChange={(checked) => set("useWindow", checked === true)}
              />
              {t("emails.schedule.useWindow")}
            </label>
            {form.useWindow ? (
              <>
                <Field>
                  <FieldLabel htmlFor="email-window-start">{t("emails.schedule.windowStart")}</FieldLabel>
                  <Input
                    id="email-window-start"
                    type="time"
                    value={form.windowStart}
                    onChange={(event) => set("windowStart", event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="email-window-end">{t("emails.schedule.windowEnd")}</FieldLabel>
                  <Input
                    id="email-window-end"
                    type="time"
                    value={form.windowEnd}
                    onChange={(event) => set("windowEnd", event.target.value)}
                  />
                </Field>
              </>
            ) : null}
          </>
        ) : null}

        {mode === "rss" ? (
          <>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="email-rss-url">{t("emails.schedule.feedUrl")}</FieldLabel>
              <Input
                id="email-rss-url"
                type="url"
                placeholder="https://example.com/feed.xml"
                value={form.feedUrl}
                onChange={(event) => set("feedUrl", event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.schedule.frequency")}</FieldLabel>
              <Select
                value={form.frequency}
                items={[
                  { value: "daily", label: t("emails.schedule.daily") },
                  { value: "weekly", label: t("emails.schedule.weekly") },
                ]}
                onValueChange={(value) =>
                  value && set("frequency", value as FormState["frequency"])
                }
              >
                <SelectTrigger className="w-full" aria-label={t("emails.schedule.frequency")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">{t("emails.schedule.daily")}</SelectItem>
                  <SelectItem value="weekly">{t("emails.schedule.weekly")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {form.frequency === "weekly" ? (
              <Field>
                <FieldLabel>{t("emails.schedule.weekdayLabel")}</FieldLabel>
                <Select
                  value={form.weekday}
                  items={EMAIL_WEEKDAYS.map((day) => ({ value: day, label: dayLabel(day) }))}
                  onValueChange={(value) => value && set("weekday", value as EmailWeekday)}
                >
                  <SelectTrigger className="w-full" aria-label={t("emails.schedule.weekdayLabel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EMAIL_WEEKDAYS.map((day) => (
                      <SelectItem key={day} value={day}>
                        {dayLabel(day)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="email-rss-time">{t("emails.schedule.time")}</FieldLabel>
              <Input
                id="email-rss-time"
                type="time"
                value={form.time}
                onChange={(event) => set("time", event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="email-rss-items">{t("emails.schedule.maxItems")}</FieldLabel>
              <Input
                id="email-rss-items"
                type="number"
                min={1}
                max={20}
                value={form.maxItems}
                onChange={(event) => set("maxItems", event.target.value)}
              />
            </Field>
          </>
        ) : null}

        {mode === "smart" ? (
          <Field>
            <FieldLabel htmlFor="email-smart-window">{t("emails.schedule.smartWindow")}</FieldLabel>
            <Input
              id="email-smart-window"
              type="number"
              min={1}
              max={48}
              value={form.windowHours}
              onChange={(event) => set("windowHours", event.target.value)}
            />
          </Field>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap justify-end gap-2">
        {saved ? (
          <Button
            variant="outline"
            disabled={!canEdit || save.isPending}
            onClick={() => save.mutate(null)}
          >
            {t("emails.schedule.clear")}
          </Button>
        ) : null}
        <Button disabled={!canEdit || save.isPending} onClick={submit}>
          {t("emails.schedule.save")}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A/B test

type VariantDraft = {
  subject: string;
  previewText: string;
  percent: string;
  /** The variant sends its own body instead of the campaign's. */
  customBody: boolean;
  html: string;
};

export function EmailAbTestDialog({
  campaign,
  onClose,
}: {
  campaign: MarketingEmailCampaign | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const settings = useCampaignSettings(campaign?.id ?? null);
  return (
    <Dialog open={campaign !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("emails.abTest.title")}</DialogTitle>
          <DialogDescription>{t("emails.abTest.description")}</DialogDescription>
        </DialogHeader>
        {!campaign || settings.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : settings.isError || !settings.data ? (
          <ErrorNote message={t("common.somethingWrong")} />
        ) : (
          <AbTestForm
            key={campaign.id + JSON.stringify(settings.data.variants)}
            campaign={campaign}
            settings={settings.data}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AbTestForm({
  campaign,
  settings,
  onClose,
}: {
  campaign: MarketingEmailCampaign;
  settings: MarketingEmailCampaignSettings;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(settings.abTest !== null);
  const [testPercent, setTestPercent] = useState(String(settings.abTest?.testPercent ?? 20));
  const [windowHours, setWindowHours] = useState(String(settings.abTest?.windowHours ?? 4));
  const [metric, setMetric] = useState<"clicks" | "opens">(settings.abTest?.metric ?? "clicks");
  const [variants, setVariants] = useState<VariantDraft[]>(() =>
    settings.variants.length >= 2
      ? settings.variants.map((v) => ({
          subject: v.subject,
          previewText: v.previewText ?? "",
          percent: String(v.weightBp / 100),
          customBody: v.html !== null,
          html: v.html ?? "",
        }))
      : [
          {
            subject: campaign.subject,
            previewText: campaign.previewText ?? "",
            percent: "50",
            customBody: false,
            html: "",
          },
          { subject: "", previewText: "", percent: "50", customBody: false, html: "" },
        ],
  );
  const [issue, setIssue] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<number | null>(null);
  const canEdit = editable(campaign);
  const updateVariant = (index: number, patch: Partial<VariantDraft>) =>
    setVariants((list) => list.map((v, i) => (i === index ? { ...v, ...patch } : v)));

  const save = useMutation({
    mutationFn: async (input: Parameters<typeof client.marketing.emails.campaigns.saveAbTest>[0]) => {
      const [err, data] = await safe(client.marketing.emails.campaigns.saveAbTest(input));
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.emails.campaigns.getSettings.key(),
      });
      toast.success(t("emails.abTest.saved"));
      onClose();
    },
  });

  function evenSplit(count: number) {
    const weights = evenVariantWeights(count);
    return (list: VariantDraft[]) =>
      list.map((v, i) => ({ ...v, percent: String((weights[i] ?? 0) / 100) }));
  }

  function submit() {
    setIssue(null);
    if (!enabled) {
      save.mutate({ id: campaign.id, settings: null, variants: [] });
      return;
    }
    const drafted = variants.map((v, index) => ({
      label: EMAIL_VARIANT_LABELS[index] ?? "A",
      subject: v.subject.trim(),
      previewText: v.previewText.trim() || null,
      html: v.customBody ? v.html : null,
      text: null,
      weightBp: Math.round(Number(v.percent) * 100),
    }));
    if (drafted.some((v) => !v.subject)) {
      setIssue(t("emails.abTest.subjectRequired"));
      return;
    }
    for (const [index, variant] of drafted.entries()) {
      if (variant.html === null) continue;
      const label = EMAIL_VARIANT_LABELS[index] ?? "A";
      if (variant.html.length > EMAIL_VARIANT_HTML_MAX) {
        setIssue(t("emails.abTest.htmlTooLong", { label }));
        return;
      }
      const htmlIssue = variantHtmlIssue(variant.html);
      if (htmlIssue) {
        setIssue(t(`emails.abTest.htmlIssue.${htmlIssue}`, { label }));
        return;
      }
    }
    const abSettings = {
      testPercent: Number(testPercent),
      windowHours: Number(windowHours),
      metric,
    };
    if (
      ![abSettings.testPercent, abSettings.windowHours].every(Number.isInteger) ||
      abSettings.testPercent < 5 ||
      abSettings.testPercent > 50 ||
      abSettings.windowHours < 1 ||
      abSettings.windowHours > 72
    ) {
      setIssue(t("emails.abTest.rangeIssue"));
      return;
    }
    const problem = abTestIssue(abSettings, drafted);
    if (problem) {
      setIssue(t(`emails.abTest.issue.${problem}`));
      return;
    }
    save.mutate({ id: campaign.id, settings: abSettings, variants: drafted });
  }

  return (
    <div className="flex flex-col gap-4">
      {!canEdit ? <EmailDispatchStatus campaignId={campaign.id} /> : null}
      <InfoNote text={t("emails.abTest.howItWorks")} />
      {!canEdit ? (
        <p className="text-sm text-muted-foreground">{t("emails.abTest.draftOnly")}</p>
      ) : null}
      {issue ? <ErrorNote message={issue} /> : null}
      {save.error ? <ErrorNote message={readableError(save.error)} /> : null}
      <fieldset disabled={!canEdit || save.isPending} className="flex flex-col gap-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />
          {t("emails.abTest.enable")}
        </label>
        {enabled ? (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="ab-test-percent">{t("emails.abTest.testPercent")}</FieldLabel>
                <Input
                  id="ab-test-percent"
                  type="number"
                  min={5}
                  max={50}
                  value={testPercent}
                  onChange={(event) => setTestPercent(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="ab-window">{t("emails.abTest.windowHours")}</FieldLabel>
                <Input
                  id="ab-window"
                  type="number"
                  min={1}
                  max={72}
                  value={windowHours}
                  onChange={(event) => setWindowHours(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("emails.abTest.metric")}</FieldLabel>
                <Select
                  value={metric}
                  items={[
                    { value: "clicks", label: t("emails.abTest.metricClicks") },
                    { value: "opens", label: t("emails.abTest.metricOpens") },
                  ]}
                  onValueChange={(value) => value && setMetric(value as "clicks" | "opens")}
                >
                  <SelectTrigger className="w-full" aria-label={t("emails.abTest.metric")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clicks">{t("emails.abTest.metricClicks")}</SelectItem>
                    <SelectItem value="opens">{t("emails.abTest.metricOpens")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <ol className="flex flex-col gap-3">
              {variants.map((variant, index) => (
                <li key={index} className="flex flex-col gap-3 rounded-xl border p-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">
                      {t("emails.abTest.variant", { label: EMAIL_VARIANT_LABELS[index] ?? "" })}
                    </Badge>
                    {variants.length > 2 && index === variants.length - 1 ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setVariants((list) => evenSplit(list.length - 1)(list.slice(0, -1)))}
                      >
                        {t("emails.abTest.removeVariant")}
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_6rem]">
                    <Field>
                      <FieldLabel htmlFor={`ab-subject-${index}`}>{t("emails.subjectLine")}</FieldLabel>
                      <Input
                        id={`ab-subject-${index}`}
                        maxLength={300}
                        value={variant.subject}
                        onChange={(event) => updateVariant(index, { subject: event.target.value })}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`ab-preview-${index}`}>{t("emails.previewText")}</FieldLabel>
                      <Input
                        id={`ab-preview-${index}`}
                        maxLength={300}
                        value={variant.previewText}
                        onChange={(event) =>
                          setVariants((list) =>
                            list.map((v, i) => (i === index ? { ...v, previewText: event.target.value } : v)),
                          )
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`ab-weight-${index}`}>{t("emails.abTest.weight")}</FieldLabel>
                      <Input
                        id={`ab-weight-${index}`}
                        type="number"
                        min={0.01}
                        max={100}
                        step={0.01}
                        value={variant.percent}
                        onChange={(event) =>
                          setVariants((list) =>
                            list.map((v, i) => (i === index ? { ...v, percent: event.target.value } : v)),
                          )
                        }
                      />
                    </Field>
                  </div>
                  <VariantBodyEditor
                    index={index}
                    variant={variant}
                    campaignHtml={campaign.html}
                    previewing={previewing === index}
                    onPreview={(open) => setPreviewing(open ? index : null)}
                    onChange={(patch) => updateVariant(index, patch)}
                  />
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              {variants.length < EMAIL_VARIANT_LABELS.length ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setVariants((list) =>
                      evenSplit(list.length + 1)([
                        ...list,
                        { subject: "", previewText: "", percent: "0", customBody: false, html: "" },
                      ]),
                    )
                  }
                >
                  {t("emails.abTest.addVariant")}
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={() => setVariants(evenSplit(variants.length))}>
                {t("emails.abTest.evenSplit")}
              </Button>
            </div>
          </>
        ) : null}
      </fieldset>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button disabled={!canEdit || save.isPending} onClick={submit}>
          {t("emails.abTest.save")}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * A variant's own email body: off sends the campaign's body with the
 * variant's subject; on edits HTML for this variant only, with a preview that
 * fills merge fields with a sample contact.
 */
function VariantBodyEditor({
  index,
  variant,
  campaignHtml,
  previewing,
  onPreview,
  onChange,
}: {
  index: number;
  variant: VariantDraft;
  campaignHtml: string;
  previewing: boolean;
  onPreview: (open: boolean) => void;
  onChange: (patch: Partial<VariantDraft>) => void;
}) {
  const t = useTranslations("marketing");
  const label = EMAIL_VARIANT_LABELS[index] ?? "A";
  const issue = variant.customBody ? variantHtmlIssue(variant.html) : null;
  const html = variant.customBody ? variant.html : campaignHtml;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={variant.customBody}
          onCheckedChange={(checked) =>
            onChange({
              customBody: checked === true,
              // Start from the campaign's body so only the differences need editing.
              html: checked === true && !variant.html.trim() ? campaignHtml : variant.html,
            })
          }
        />
        {t("emails.abTest.customBody")}
      </label>
      {variant.customBody ? (
        <Field>
          <FieldLabel htmlFor={`ab-html-${index}`}>{t("emails.abTest.bodyHtml", { label })}</FieldLabel>
          <Textarea
            id={`ab-html-${index}`}
            dir="ltr"
            spellCheck={false}
            rows={8}
            maxLength={EMAIL_VARIANT_HTML_MAX}
            className="font-mono text-xs"
            aria-invalid={issue !== null}
            value={variant.html}
            onChange={(event) => onChange({ html: event.target.value })}
          />
          {issue ? (
            <p className="text-sm text-destructive">{t(`emails.abTest.htmlIssue.${issue}`, { label })}</p>
          ) : (
            <FieldDescription>{t("emails.abTest.bodyHint")}</FieldDescription>
          )}
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {variant.customBody ? (
          <Button size="sm" variant="ghost" onClick={() => onChange({ html: campaignHtml })}>
            {t("emails.abTest.copyCampaignBody")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" aria-expanded={previewing} onClick={() => onPreview(!previewing)}>
          {previewing ? t("emails.abTest.hidePreview") : t("emails.abTest.showPreview", { label })}
        </Button>
      </div>
      {previewing ? (
        <EmailPreview html={resolveMergeTokensInHtml(html, { contact: GENERIC_MERGE_CONTACT })} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resend to unopened

export function EmailResendDialog({
  campaign,
  onClose,
}: {
  campaign: MarketingEmailCampaign | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const settings = useCampaignSettings(campaign?.id ?? null);
  return (
    <Dialog open={campaign !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("emails.resend.title")}</DialogTitle>
          <DialogDescription>{t("emails.resend.description")}</DialogDescription>
        </DialogHeader>
        {!campaign || settings.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : settings.isError || !settings.data ? (
          <ErrorNote message={t("common.somethingWrong")} />
        ) : (
          <ResendForm
            key={campaign.id}
            campaign={campaign}
            settings={settings.data}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResendForm({
  campaign,
  settings,
  onClose,
}: {
  campaign: MarketingEmailCampaign;
  settings: MarketingEmailCampaignSettings;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(settings.resend?.enabled ?? false);
  const [afterHours, setAfterHours] = useState(String(settings.resend?.afterHours ?? 48));
  const [subject, setSubject] = useState(settings.resend?.subject ?? "");
  const [confirming, setConfirming] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.marketing.key() });

  const save = useMutation({
    mutationFn: async () => {
      const hours = Number(afterHours);
      if (!Number.isInteger(hours) || hours < 24 || hours > 168) {
        throw new Error(t("emails.resend.hoursRange"));
      }
      const [err, data] = await safe(
        client.marketing.emails.campaigns.saveResend({
          id: campaign.id,
          settings: { enabled, afterHours: hours, subject: subject.trim() || null },
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async () => {
      await invalidate();
      toast.success(t("emails.resend.saved"));
    },
    onError: (err) => setIssue(readableError(err)),
  });

  const resend = useMutation({
    mutationFn: async () => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.resendUnopened({
          id: campaign.id,
          subject: subject.trim() || null,
        }),
      );
      if (err) throw err;
      return data;
    },
    onSuccess: async (child) => {
      await invalidate();
      if (child.lastError) toast.error(child.lastError);
      else toast.success(t("emails.resend.sent"));
      onClose();
    },
    onError: (err) => setIssue(readableError(err)),
  });

  const blocker = settings.resendBlocker;

  return (
    <div className="flex flex-col gap-4">
      {issue ? <ErrorNote message={issue} /> : null}
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />
        {t("emails.resend.enable")}
      </label>
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Field>
          <FieldLabel htmlFor="resend-hours">{t("emails.resend.afterHours")}</FieldLabel>
          <Input
            id="resend-hours"
            type="number"
            min={24}
            max={168}
            value={afterHours}
            onChange={(event) => setAfterHours(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="resend-subject">{t("emails.resend.subject")}</FieldLabel>
          <Input
            id="resend-subject"
            maxLength={300}
            placeholder={campaign.subject}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </Field>
      </div>
      <InfoNote text={t("emails.resend.automaticNotice")} />
      <div className="flex flex-col gap-2 rounded-xl border p-3">
        <p className="text-sm font-medium">{t("emails.resend.nowTitle")}</p>
        <p className="text-sm text-muted-foreground">
          {blocker ? t(`emails.resend.blocker.${blocker}`) : t("emails.resend.nowReady")}
        </p>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{t("emails.resend.confirm")}</span>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button size="sm" disabled={resend.isPending} onClick={() => resend.mutate()}>
              <SendIcon className="size-4" /> {t("emails.resend.confirmButton")}
            </Button>
          </div>
        ) : (
          <div>
            <Button
              size="sm"
              variant="outline"
              disabled={blocker !== null}
              onClick={() => setConfirming(true)}
            >
              {t("emails.resend.now")}
            </Button>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {t("emails.resend.save")}
        </Button>
      </DialogFooter>
    </div>
  );
}
