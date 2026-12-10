"use client";

import { useLocale, useTranslations } from "next-intl";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Toaster,
} from "@systemcraft/design-system/components";
import {
  COUNTDOWN_EXPIRED_ACTIONS,
  COUNTDOWN_TEMPLATES,
  countdownImageUrlSchema,
  type CountdownSettings,
  createMarketingCountdownTimerSchema,
  type MarketingCountdownTimer,
} from "@systemcraft/shared";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CodeIcon,
  EllipsisIcon,
  ImageIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { COUNTDOWN_LABELS, localizeDigits } from "@/lib/marketing/countdown/labels";
import {
  brandBoardCountdownColors,
  countdownShades,
  resolveCountdownColors,
  type CountdownColorSet,
} from "@/lib/marketing/countdown/palette";
import { readCountdownSettings } from "@/lib/marketing/countdown/settings";
import { cn } from "@/lib/utils";

type TemplateId = (typeof COUNTDOWN_TEMPLATES)[number]["id"];
type Editor = MarketingCountdownTimer | "new" | null;

const subscribeToMotionPreference = (onChange: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const getMotionPreference = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useReducedMotion() {
  return useSyncExternalStore(subscribeToMotionPreference, getMotionPreference, () => false);
}

const subscribeToClock = (onChange: () => void) => {
  const id = setInterval(onChange, 1000);
  return () => clearInterval(id);
};
const getClock = () => Math.floor(Date.now() / 1000) * 1000;
const getServerClock = () => 0;

/**
 * Preview clock. While paused (or reduced motion is on) the value is latched,
 * so unrelated re-renders can't advance the preview (WCAG 2.2.2).
 */
function usePreviewClock(paused: boolean): number {
  const reducedMotion = useReducedMotion();
  const frozen = paused || reducedMotion;
  const live = useSyncExternalStore(subscribeToClock, getClock, getServerClock);
  const [latched, setLatched] = useState<number | null>(null);
  if (frozen && (latched === null || latched === 0) && live !== 0) {
    setLatched(live);
  } else if (!frozen && latched !== null) {
    setLatched(null);
  }
  return frozen && latched !== null ? latched : live;
}

function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : "";
    if (!message) return t("common.somethingWrong");
    if (message.trimStart().startsWith("[")) {
      try {
        const issues = JSON.parse(message) as Array<{
          path?: string[];
          message?: string;
        }>;
        const labels: Record<string, string> = {
          name: t("countdown.nameRequired"),
          endsAt: t("countdown.endDateRequired"),
        };
        const unique = new Set(
          issues.map((issue) => labels[issue.path?.[0] ?? ""]).filter(Boolean),
        );
        if (unique.size > 0) return [...unique].join(" ");
      } catch {
        // Fall through to the raw message.
      }
    }
    return message;
  };
}

function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function toLocalInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function countdownParts(target: string, now: number) {
  const end = new Date(target).getTime();
  const remaining = Number.isNaN(end) ? 0 : Math.max(0, end - now);
  const seconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3_600),
    minutes: Math.floor((seconds % 3_600) / 60),
    seconds: seconds % 60,
    fraction: Math.min(1, remaining / 86_400_000),
  };
}

type PreviewLook = {
  language: "en" | "ar";
  digits: "latin" | "arabic";
  colors: CountdownColorSet | null;
};

/** CSS variables that re-theme a preview in the timer's own colours. */
function previewStyle(colors: CountdownColorSet | null): CSSProperties | undefined {
  if (!colors) return undefined;
  const shade = countdownShades(colors);
  return {
    "--primary": shade.accent,
    "--primary-foreground": shade.onAccent,
    "--muted-foreground": shade.label,
    "--card": shade.background,
    backgroundColor: shade.background,
    color: shade.text,
  } as CSSProperties;
}

/** Colours a timer renders with: its own, else the chosen (or default) brand board's. */
function useTimerColors(settings: CountdownSettings): CountdownColorSet & { source: string } {
  const boards = useQuery({
    ...orpc.marketing.brandBoards.list.queryOptions({ input: { page: 1, pageSize: 100 } }),
    retry: false,
  });
  const items = boards.data?.items ?? [];
  const board =
    (settings.brandBoardId ? items.find((item) => item.id === settings.brandBoardId) : undefined) ??
    items.find((item) => item.isDefault);
  return resolveCountdownColors({
    explicit: settings.colors,
    brand: board ? brandBoardCountdownColors(board.tokens.colors) : null,
  });
}

function CountdownPreview({
  t,
  template,
  endsAt,
  now,
  compact = false,
  look,
}: {
  template: TemplateId;
  endsAt: string;
  now: number;
  compact?: boolean;
  look?: PreviewLook;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const target = endsAt || new Date(now + 99_925_000).toISOString();
  const parts = countdownParts(target, now);
  const digits = look?.digits ?? "latin";
  const pad = (value: number) => localizeDigits(String(value).padStart(2, "0"), digits);
  // With a look, labels are the ones the email image draws, in its language.
  const labels = look
    ? COUNTDOWN_LABELS[look.language].units
    : [t("common.days"), t("common.hours"), t("common.minutes"), t("common.seconds")];
  const units = [
    { label: labels[0], value: parts.days },
    { label: labels[1], value: parts.hours },
    { label: labels[2], value: parts.minutes },
    { label: labels[3], value: parts.seconds },
  ];
  return (
    <div
      dir={look?.language === "ar" ? "rtl" : undefined}
      lang={look?.language}
      style={previewStyle(look?.colors ?? null)}
      className={cn("w-full rounded-lg", look?.colors && "px-2")}
    >
      <TemplatePreview
        template={template}
        parts={parts}
        pad={pad}
        units={units}
        compact={compact}
        t={t}
      />
    </div>
  );
}

function TemplatePreview({
  template,
  parts,
  pad,
  units,
  compact,
  t,
}: {
  template: TemplateId;
  parts: ReturnType<typeof countdownParts>;
  pad: (value: number) => string;
  units: { label: string; value: number }[];
  compact: boolean;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {

  if (template === "minimalist") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-end justify-center gap-5 text-primary",
          compact ? "py-2" : "py-6",
        )}
      >
        {units.map((unit) => (
          <div key={unit.label} className="flex flex-col items-center gap-0.5">
            <span
              className={cn(
                "font-semibold tabular-nums",
                compact ? "text-xl" : "text-4xl",
              )}
            >
              {pad(unit.value)}
            </span>
            <span
              className={cn(
                "text-muted-foreground",
                compact ? "text-[10px]" : "text-xs",
              )}
            >
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (template === "simple") {
    return (
      <div className={cn("flex justify-center", compact ? "py-2" : "py-6")}>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 font-mono text-primary-foreground tabular-nums",
            compact ? "text-xs" : "text-base",
          )}
        >
          {pad(parts.days)}d : {pad(parts.hours)}h : {pad(parts.minutes)}m :{" "}
          {pad(parts.seconds)}s
        </span>
      </div>
    );
  }

  if (template === "progress") {
    const maxima = [30, 24, 60, 60];
    const size = compact ? 44 : 84;
    const stroke = compact ? 3 : 5;
    const r = (size - stroke) / 2;
    const circumference = 2 * Math.PI * r;
    return (
      <div
        className={cn(
          "flex items-center justify-center",
          compact ? "flex-nowrap gap-1.5 py-2" : "flex-wrap gap-4 py-6",
        )}
      >
        {units.map((unit, index) => {
          const fraction = Math.min(1, unit.value / (maxima[index] ?? 60));
          return (
            <div
              key={unit.label}
              className="relative flex flex-col items-center justify-center text-primary"
              style={{ width: size, height: size }}
            >
              <svg
                className="absolute inset-0 -rotate-90"
                width={size}
                height={size}
                viewBox={`0 0 ${size} ${size}`}
                aria-hidden="true"
              >
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  strokeWidth={stroke}
                  className="stroke-primary/15"
                />
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - fraction)}
                  className="stroke-primary"
                />
              </svg>
              <span
                className={cn(
                  "relative font-semibold tabular-nums",
                  compact ? "text-xs" : "text-xl",
                )}
              >
                {pad(unit.value)}
              </span>
              <span
                className={cn(
                  "relative text-muted-foreground",
                  compact ? "text-[8px]" : "text-xs",
                )}
              >
                {unit.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  if (template === "wheel" || template === "deadline_dial") {
    const dial = template === "deadline_dial";
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    return (
      <div className={cn("flex items-center justify-center", compact ? "py-2" : "py-8")}>
        <div className={cn("relative", compact ? "size-24" : "size-48")}>
          <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
            {dial ? (
              Array.from({ length: 60 }, (_, index) => {
                const angle = (index / 60) * 2 * Math.PI;
                const lit = index < Math.round(parts.fraction * 60);
                return (
                  <line
                    key={index}
                    x1={Math.round(50 + Math.cos(angle) * 38)}
                    y1={Math.round(50 + Math.sin(angle) * 38)}
                    x2={Math.round(50 + Math.cos(angle) * 47)}
                    y2={Math.round(50 + Math.sin(angle) * 47)}
                    strokeWidth={2}
                    strokeLinecap="round"
                    className={lit ? "stroke-primary" : "stroke-primary/15"}
                  />
                );
              })
            ) : (
              <>
                <circle cx="50" cy="50" r={radius} fill="none" strokeWidth={8} className="stroke-primary/15" />
                <circle
                  cx="50" cy="50" r={radius} fill="none" strokeWidth={8}
                  strokeLinecap="round" className="stroke-primary"
                  strokeDasharray={`${circumference * parts.fraction} ${circumference}`}
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={cn("font-mono font-semibold tabular-nums", compact ? "text-xs" : "text-2xl")}>
              {pad(parts.hours)}:{pad(parts.minutes)}:{pad(parts.seconds)}
            </span>
            <span className={cn("text-muted-foreground", compact ? "text-[9px]" : "text-xs")}>
              {t("countdown.daysRemaining", { count: pad(parts.days) })}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (template === "round_grid" || template === "square_box" || template === "array_view") {
    const round = template === "round_grid";
    const array = template === "array_view";
    return (
      <div className={cn("grid grid-cols-4 justify-center gap-2", compact ? "py-2" : "mx-auto max-w-md py-6")}>
        {units.map((unit) => (
          <div
            key={unit.label}
            className={cn(
              "flex flex-col items-center justify-center border",
              round ? "aspect-square rounded-full border-primary/40 text-primary" : "",
              template === "square_box" ? "aspect-square rounded-md bg-primary text-primary-foreground" : "",
              array ? "rounded-sm border-dashed border-primary/50 py-2 text-primary" : "",
            )}
          >
            <span className={cn("font-semibold tabular-nums", compact ? "text-sm" : "text-2xl")}>{pad(unit.value)}</span>
            <span className={cn(template === "square_box" ? "opacity-80" : "text-muted-foreground", compact ? "text-[8px]" : "text-xs")}>
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center",
        compact ? "py-2" : "py-8",
      )}
    >
      <div
        className={cn(
          "relative flex items-center justify-center rounded-full border-[5px] border-primary/20",
          compact ? "size-24" : "size-48",
        )}
        style={{
          background: `conic-gradient(var(--primary) ${parts.fraction * 360}deg, transparent 0)`,
        }}
      >
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-full bg-card",
            compact ? "size-[4.5rem]" : "size-36",
          )}
        >
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              compact ? "text-xs" : "text-xl",
            )}
          >
            {pad(parts.hours)}:{pad(parts.minutes)}:{pad(parts.seconds)}
          </span>
          <span
            className={cn(
              "text-muted-foreground",
              compact ? "text-[9px]" : "text-xs",
            )}
          >
            {t("countdown.daysRemaining", { count: pad(parts.days) })}
          </span>
        </div>
      </div>
    </div>
  );
}

function ExpiredPreview({
  t,
  template,
  settings,
  look,
  imageUrlValid,
}: {
  t: (key: string, values?: Record<string, string | number>) => string;
  template: TemplateId;
  settings: CountdownSettings;
  look: PreviewLook;
  imageUrlValid: boolean;
}) {
  if (settings.expiredAction === "hide") {
    return (
      <p className="max-w-sm text-center text-sm text-muted-foreground">
        {t("countdown.expiredHiddenNote")}
      </p>
    );
  }
  const caption = settings.expiredText.trim();
  const style = previewStyle(look.colors);
  const dir = look.language === "ar" ? "rtl" : undefined;
  if (settings.expiredAction === "text") {
    return (
      <p dir={dir} style={style} className="max-w-md rounded-lg px-4 py-2 text-center text-lg font-medium">
        {caption || t("countdown.expiredTextPlaceholder")}
      </p>
    );
  }
  if (settings.expiredImageUrl && imageUrlValid) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- arbitrary external URL, previewed as-is
      <img
        src={settings.expiredImageUrl}
        alt={caption || t("countdown.expiredImageAlt")}
        className="max-h-64 max-w-full rounded-lg object-contain"
      />
    );
  }
  // No image: the email shows the timer's final, zeroed frame with the caption.
  return (
    <div className="flex flex-col items-center gap-2">
      <CountdownPreview t={t} template={template} endsAt="1970-01-01T00:00:00Z" now={1} look={look} />
      {caption ? (
        <p dir={dir} className="text-center font-medium">
          {caption}
        </p>
      ) : null}
      <p className="max-w-sm text-center text-xs text-muted-foreground">
        {t("countdown.expiredFrameNote")}
      </p>
    </div>
  );
}

const COLOR_KEYS = ["background", "text", "accent"] as const;

function ColorFields({
  settings,
  colors,
  onChange,
}: {
  settings: CountdownSettings;
  colors: CountdownColorSet & { source: string };
  onChange: (update: (value: CountdownSettings) => CountdownSettings) => void;
}) {
  const t = useTranslations("marketing");
  const boards = useQuery({
    ...orpc.marketing.brandBoards.list.queryOptions({ input: { page: 1, pageSize: 100 } }),
    retry: false,
  });
  const items = boards.data?.items ?? [];
  const labels = {
    background: t("countdown.colorBackground"),
    text: t("countdown.colorText"),
    accent: t("countdown.colorAccent"),
  };
  const boardValue = settings.brandBoardId ?? "default";
  return (
    <Field>
      <FieldLabel>{t("countdown.colors")}</FieldLabel>
      <Select
        value={boardValue}
        items={[
          { value: "default", label: t("countdown.brandBoardDefault") },
          ...items.map((item) => ({ value: item.id, label: item.name })),
        ]}
        onValueChange={(value) =>
          onChange((current) => ({
            ...current,
            brandBoardId: !value || value === "default" ? null : value,
          }))
        }
      >
        <SelectTrigger size="sm" aria-label={t("countdown.brandBoard")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">{t("countdown.brandBoardDefault")}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="grid grid-cols-3 gap-2">
        {COLOR_KEYS.map((key) => {
          const own = settings.colors[key];
          return (
            <div key={key} className="flex flex-col items-start gap-1">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="color"
                  className="size-7 cursor-pointer rounded border bg-transparent p-0.5"
                  value={(own ?? colors[key]).toLowerCase()}
                  onChange={(event) =>
                    onChange((current) => ({
                      ...current,
                      colors: { ...current.colors, [key]: event.target.value.toUpperCase() },
                    }))
                  }
                />
                {labels[key]}
              </label>
              {own ? (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline underline-offset-2"
                  onClick={() =>
                    onChange((current) => {
                      const next = { ...current.colors };
                      delete next[key];
                      return { ...current, colors: next };
                    })
                  }
                >
                  {t("countdown.useBrandColor")}
                </button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {colors.source === "default" ? t("countdown.colorFromDefault") : t("countdown.colorFromBrand")}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("countdown.colorsHint")}</p>
    </Field>
  );
}

function ListError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm font-medium">{t("countdown.loadError")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {readableError(error)}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}

function TimerDialog({
  timer,
  onClose,
}: {
  timer: MarketingCountdownTimer | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [template, setTemplate] = useState<TemplateId | null>(
    timer ? (timer.template as TemplateId) : null,
  );
  const [name, setName] = useState(timer?.name ?? "");
  const [endsAt, setEndsAt] = useState(toLocalInput(timer?.endsAt ?? ""));
  const [step, setStep] = useState<"template" | "details">(
    timer ? "details" : "template",
  );
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<CountdownSettings>(() =>
    readCountdownSettings(timer?.settings),
  );
  const colors = useTimerColors(settings);
  const look: PreviewLook = {
    language: settings.language,
    digits: settings.digits,
    colors,
  };
  const imageUrlValid = countdownImageUrlSchema.safeParse(settings.expiredImageUrl).success;
  const [paused, setPaused] = useState(false);
  const [showExpired, setShowExpired] = useState(false);
  const reducedMotion = useReducedMotion();
  const tick = usePreviewClock(paused);

  const isoEndsAt = toIso(endsAt);
  const parsed = createMarketingCountdownTimerSchema.safeParse({
    name,
    template: template ?? "minimalist",
    endsAt: isoEndsAt,
    settings,
  });
  const valid = template !== null && parsed.success && imageUrlValid;

  const save = useMutation({
    mutationFn: async () => {
      const values = createMarketingCountdownTimerSchema.parse({
        name,
        template: template ?? "minimalist",
        endsAt: isoEndsAt,
        settings,
      });
      return timer
        ? client.marketing.countdownTimers.update({ id: timer.id, ...values })
        : client.marketing.countdownTimers.create(values);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.countdownTimers.key(),
      });
      toast.success(timer ? t("countdown.updated") : t("countdown.created"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  const canSave = template !== null && valid && !save.isPending;
  const closeOrBack = () => {
    if (step === "details" && !timer) setStep("template");
    else onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 rounded-none p-0 sm:max-w-none"
      >
        <DialogHeader className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b px-4 py-3">
          <div className="flex justify-start">
            <Button
              variant="ghost"
              size="sm"
              onClick={closeOrBack}
              aria-label={t("countdown.backToTemplates")}
            >
              <ArrowLeftIcon className="size-4" /> {t("common.back")}
            </Button>
          </div>
          <DialogTitle className="text-center text-sm font-medium sm:text-base">
            {step === "template"
              ? t("countdown.pickerTitle")
              : t("countdown.customizeTitle")}
          </DialogTitle>
          <div className="flex justify-end">
            <Button disabled={!canSave} onClick={() => save.mutate()}>
              {save.isPending ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 md:grid-cols-[260px_1fr]">
          <div className="flex min-h-0 flex-col border-b bg-muted/30 md:border-e md:border-b-0">
            <h2 className="shrink-0 border-b px-4 py-3 text-sm font-medium">
              {t("countdown.selectTemplate")}
            </h2>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 max-md:max-h-56">
              <div className="flex flex-col gap-4 max-md:flex-row max-md:overflow-x-auto">
                {COUNTDOWN_TEMPLATES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={template === entry.id}
                    onClick={() => setTemplate(entry.id)}
                    className={cn(
                      "flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-3 shadow-soft transition-colors duration-150 ease-out-expo outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none max-md:w-56",
                      template === entry.id
                        ? "border-primary ring-1 ring-primary"
                        : "border-border",
                    )}
                  >
                    <div
                      className="pointer-events-none flex h-24 items-center justify-center overflow-hidden rounded-md"
                      aria-hidden="true"
                    >
                      <CountdownPreview
                        t={t}
                        template={entry.id}
                        endsAt=""
                        now={tick}
                        compact
                        look={look}
                      />
                    </div>
                    <span className="text-center text-xs font-medium">
                      {entry.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {step === "template" ? (
              <div className="shrink-0 border-t bg-background/80 p-3 backdrop-blur">
                <Button
                  className="w-full"
                  disabled={!template}
                  onClick={() => setStep("details")}
                >
                  {t("countdown.continueTemplate")}
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid min-h-0 min-w-0 overflow-y-auto lg:grid-cols-[1fr_340px]">
            <div className="flex min-w-0 flex-col gap-4 p-5">
              {template ? (
                <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
                  <div className="flex flex-1 items-center justify-center px-4 py-10">
                    {showExpired ? (
                      <ExpiredPreview
                        t={t}
                        template={template}
                        settings={settings}
                        look={look}
                        imageUrlValid={imageUrlValid}
                      />
                    ) : (
                      <CountdownPreview
                        t={t}
                        template={template}
                        endsAt={endsAt ? isoEndsAt : ""}
                        now={tick}
                        look={look}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
                    <span>
                      {showExpired
                        ? t("countdown.expiredPreview")
                        : reducedMotion
                          ? t("countdown.reducedMotion")
                          : t("countdown.livePreview")}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={showExpired}
                        onClick={() => setShowExpired((value) => !value)}
                      >
                        {showExpired
                          ? t("countdown.showLive")
                          : t("countdown.showExpired")}
                      </Button>
                      {reducedMotion || showExpired ? null : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPaused((value) => !value)}
                        >
                          {paused
                            ? t("countdown.resumePreview")
                            : t("countdown.pausePreview")}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-64 flex-1 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
                  {t("countdown.chooseTemplate")}
                </div>
              )}
              {error ? <FieldError>{error}</FieldError> : null}
            </div>

            {step === "details" && template ? (
              <aside
                aria-label={t("countdown.settings")}
                className="flex flex-col gap-4 border-t p-5 lg:border-s lg:border-t-0"
              >
                <h2 className="text-sm font-medium">
                  {t("countdown.settings")}
                </h2>
                <Field>
                  <FieldLabel>{t("common.name")}</FieldLabel>
                  <Input
                    value={name}
                    maxLength={160}
                    placeholder={t("countdown.saleExample")}
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("countdown.mode")}</FieldLabel>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label={t("countdown.mode")}
                  >
                    {(["fixed", "evergreen"] as const).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={settings.mode === mode}
                        variant={settings.mode === mode ? "default" : "outline"}
                        size="sm"
                        onClick={() =>
                          setSettings((value) => ({ ...value, mode }))
                        }
                      >
                        {t(
                          mode === "fixed"
                            ? "countdown.modeFixed"
                            : "countdown.modeEvergreen",
                        )}
                      </Button>
                    ))}
                  </div>
                </Field>
                {settings.mode === "evergreen" ? (
                  <Field>
                    <FieldLabel>{t("countdown.evergreenHours")}</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      max={2160}
                      value={settings.evergreenHours}
                      onChange={(event) =>
                        setSettings((value) => ({
                          ...value,
                          evergreenHours: Math.max(
                            1,
                            Math.min(2160, Number(event.target.value) || 1),
                          ),
                        }))
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      {t("countdown.evergreenHint")}
                    </p>
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel>{t("countdown.endDate")}</FieldLabel>
                  <Input
                    type="datetime-local"
                    value={endsAt}
                    onChange={(event) => setEndsAt(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("countdown.expiredAction")}</FieldLabel>
                  <div
                    className="grid grid-cols-3 gap-2"
                    role="radiogroup"
                    aria-label={t("countdown.expiredAction")}
                  >
                    {COUNTDOWN_EXPIRED_ACTIONS.map((expiredAction) => (
                      <Button
                        key={expiredAction}
                        type="button"
                        role="radio"
                        aria-checked={settings.expiredAction === expiredAction}
                        variant={
                          settings.expiredAction === expiredAction
                            ? "default"
                            : "outline"
                        }
                        size="sm"
                        onClick={() =>
                          setSettings((value) => ({ ...value, expiredAction }))
                        }
                      >
                        {t(
                          expiredAction === "hide"
                            ? "countdown.expiredHide"
                            : expiredAction === "text"
                              ? "countdown.expiredText"
                              : "countdown.expiredImage",
                        )}
                      </Button>
                    ))}
                  </div>
                  {settings.expiredAction === "image" ? (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <Input
                        type="url"
                        inputMode="url"
                        maxLength={2048}
                        value={settings.expiredImageUrl}
                        placeholder="https://"
                        aria-label={t("countdown.expiredImageUrl")}
                        aria-invalid={!imageUrlValid || undefined}
                        aria-describedby="countdown-image-hint"
                        onChange={(event) =>
                          setSettings((value) => ({
                            ...value,
                            expiredImageUrl: event.target.value,
                          }))
                        }
                      />
                      <p id="countdown-image-hint" className="text-xs text-muted-foreground">
                        {imageUrlValid
                          ? t("countdown.expiredImageHint")
                          : t("countdown.expiredImageInvalid")}
                      </p>
                    </div>
                  ) : null}
                  {settings.expiredAction !== "hide" ? (
                    <Input
                      className="mt-2"
                      maxLength={200}
                      value={settings.expiredText}
                      aria-label={
                        settings.expiredAction === "image"
                          ? t("countdown.expiredCaption")
                          : t("countdown.expiredText")
                      }
                      placeholder={
                        settings.expiredAction === "image"
                          ? t("countdown.expiredCaptionPlaceholder")
                          : t("countdown.expiredTextPlaceholder")
                      }
                      onChange={(event) =>
                        setSettings((value) => ({
                          ...value,
                          expiredText: event.target.value,
                        }))
                      }
                    />
                  ) : null}
                </Field>
                <ColorFields settings={settings} colors={colors} onChange={setSettings} />
                <Field>
                  <FieldLabel>{t("countdown.language")}</FieldLabel>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label={t("countdown.language")}
                  >
                    {(["en", "ar"] as const).map((language) => (
                      <Button
                        key={language}
                        type="button"
                        role="radio"
                        aria-checked={settings.language === language}
                        variant={settings.language === language ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSettings((value) => ({ ...value, language }))}
                      >
                        {t(language === "en" ? "countdown.languageEn" : "countdown.languageAr")}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("countdown.languageHint")}
                  </p>
                </Field>
                <Field>
                  <FieldLabel>{t("countdown.digits")}</FieldLabel>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label={t("countdown.digits")}
                  >
                    {(["latin", "arabic"] as const).map((digits) => (
                      <Button
                        key={digits}
                        type="button"
                        role="radio"
                        aria-checked={settings.digits === digits}
                        variant={settings.digits === digits ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSettings((value) => ({ ...value, digits }))}
                      >
                        {t(digits === "latin" ? "countdown.digitsLatin" : "countdown.digitsArabic")}
                      </Button>
                    ))}
                  </div>
                </Field>
              </aside>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TimerCardPreview({
  t,
  timer,
  template,
  now,
}: {
  t: (key: string, values?: Record<string, string | number>) => string;
  timer: MarketingCountdownTimer;
  template: TemplateId;
  now: number;
}) {
  const settings = readCountdownSettings(timer.settings);
  const colors = useTimerColors(settings);
  return (
    <CountdownPreview
      t={t}
      template={template}
      endsAt={timer.endsAt}
      now={now}
      compact
      look={{ language: settings.language, digits: settings.digits, colors }}
    />
  );
}

/** Public URL of a timer's animated GIF for emails (see app/api/marketing/countdown). */
export function countdownGifUrl(origin: string, id: string): string {
  return `${origin}/api/marketing/countdown/${encodeURIComponent(id)}/gif`;
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function CountdownTimersScreen() {
  const t = useTranslations("marketing");
  const locale = useLocale();
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Editor>(null);
  const [paused, setPaused] = useState(false);
  // The server snapshot is 0 so markup matches on hydration; the real clock
  // is read after mount. Previews freeze when paused or on reduced motion.
  const reducedMotion = useReducedMotion();
  const tick = usePreviewClock(paused);

  const term = search.trim();
  const listInput = term
    ? { page, pageSize, search: term }
    : { page, pageSize };
  const list = useQuery({
    ...orpc.marketing.countdownTimers.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const remove = useMutation({
    mutationFn: (id: string) => client.marketing.countdownTimers.remove({ id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.countdownTimers.key(),
      });
      toast.success(t("countdown.deleted"));
    },
    onError: (error) => toast.error(readableError(error)),
  });

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Toaster position="top-center" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("countdown.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("countdown.subtitle")}
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon className="size-4" /> {t("countdown.newTimer")}
        </Button>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
          <p className="max-w-prose text-xs text-muted-foreground">
            {t("countdown.usageHint")}
          </p>
          <div className="flex items-center gap-2">
            {reducedMotion ? null : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPaused((value) => !value)}
              >
                {paused
                  ? t("countdown.resumeAllPreviews")
                  : t("countdown.pauseAllPreviews")}
              </Button>
            )}
          <div className="relative w-64 max-w-full">
            <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-9 ps-8"
              placeholder={t("common.search")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          </div>
        </div>

        {list.isPending ? (
          <div className="grid gap-4 p-4 @xl:grid-cols-2 @4xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-44 w-full rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <ListError error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          <Empty className="border-0">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ClockIcon />
              </EmptyMedia>
              <EmptyTitle>{t("countdown.noTimers")}</EmptyTitle>
              <EmptyDescription>
                {t("countdown.noTimersDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setEditing("new")}>
                <PlusIcon className="size-4" /> {t("countdown.newTimer")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul className="grid gap-4 p-4 @xl:grid-cols-2 @4xl:grid-cols-3">
            {items.map((timer) => {
              const end = new Date(timer.endsAt).getTime();
              const ended = tick > 0 && end <= tick;
              const known = COUNTDOWN_TEMPLATES.find(
                (entry) => entry.id === timer.template,
              );
              const remainingMs = tick > 0 ? Math.max(0, end - tick) : 0;
              const remainingDays = Math.floor(remainingMs / 86_400_000);
              const remainingHours = Math.floor(
                (remainingMs % 86_400_000) / 3_600_000,
              );
              return (
                <li
                  key={timer.id}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-soft transition-shadow duration-150 ease-out-expo focus-within:ring-3 focus-within:ring-ring/50 hover:shadow-md motion-reduce:transition-none"
                >
                  <button
                    type="button"
                    className="flex flex-1 flex-col gap-3 p-4 text-start outline-none"
                    onClick={() => setEditing(timer)}
                    aria-label={t("common.edit") + ": " + timer.name}
                  >
                    <div
                      className={cn(
                        "flex min-h-24 items-center justify-center rounded-lg bg-muted/40 px-2",
                        ended && "opacity-60",
                      )}
                      aria-hidden="true"
                    >
                      <TimerCardPreview
                        t={t}
                        timer={timer}
                        template={known ? known.id : "minimalist"}
                        now={tick > 0 ? tick : end}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium">
                          {timer.name}
                        </span>
                        <Badge variant={ended ? "outline" : "default"}>
                          {ended ? t("countdown.ended") : t("common.active")}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {known?.label ?? timer.template}
                        {" · "}
                        {ended
                          ? t("countdown.endedOn", {
                              date: formatDate(timer.endsAt, locale),
                            })
                          : t("countdown.endsIn", {
                              days: remainingDays,
                              hours: remainingHours,
                            })}
                      </span>
                    </div>
                  </button>
                  <div className="absolute end-2 top-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("common.optionsFor", {
                              name: timer.name,
                            })}
                          />
                        }
                      >
                        <EllipsisIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(timer)}>
                          <PencilIcon className="size-4" /> {t("common.edit")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={async () => {
                            const url = countdownGifUrl(window.location.origin, timer.id);
                            if (await copyText(url)) toast.success(t("countdown.gifUrlCopied"));
                            else toast.error(t("countdown.copyFailed"));
                          }}
                        >
                          <ImageIcon className="size-4" />{" "}
                          {t("countdown.copyGifUrl")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={async () => {
                            const url = countdownGifUrl(window.location.origin, timer.id);
                            const html = `<img src="${url}" alt="${timer.name.replace(/[&"<>]/g, "")}" width="410" style="display:block;max-width:100%;height:auto;border:0" />`;
                            if (await copyText(html)) toast.success(t("countdown.gifHtmlCopied"));
                            else toast.error(t("countdown.copyFailed"));
                          }}
                        >
                          <CodeIcon className="size-4" />{" "}
                          {t("countdown.copyGifHtml")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => remove.mutate(timer.id)}
                        >
                          <Trash2Icon className="size-4" />{" "}
                          {t("common.delete")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>{t("common.rowsPerPage")}</span>
            <Select
              value={String(pageSize)}
              items={[10, 20, 50].map((value) => ({
                value: String(value),
                label: String(value),
              }))}
              onValueChange={(value) => {
                if (value) {
                  setPageSize(Number(value));
                  setPage(1);
                }
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-14"
                aria-label={t("common.rowsPerPageNoColon")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              {t("common.countOfTotal", { count: items.length, total })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeftIcon className="size-4" /> {t("common.previous")}
            </Button>
            <span className="flex size-8 items-center justify-center rounded-md border text-sm tabular-nums">
              {page}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
            >
              {t("common.next")} <ChevronRightIcon className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {editing ? (
        <TimerDialog
          timer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
