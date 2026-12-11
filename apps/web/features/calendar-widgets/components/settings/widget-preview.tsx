"use client";

import type {
  CalendarWidgetFeatures,
  CalendarWidgetMode,
  CalendarWidgetPosition,
  WidgetColor,
} from "@systemcraft/shared";
import { CalendarCheckIcon, CalendarDaysIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Button,
  ToggleGroup,
  ToggleGroupItem,
} from "@systemcraft/design-system/components";
import { widgetThemeStyle } from "@/components/widget/widget-theme";
import { RichTextContent } from "@/components/ui/rich-text/rich-text-content";
import { cn } from "@/lib/utils";

export type CalendarWidgetPreviewState = {
  mode: CalendarWidgetMode;
  position: CalendarWidgetPosition;
  color: WidgetColor;
  title: string;
  buttonLabel: string;
  confirmationMessage: string;
  features: CalendarWidgetFeatures;
};

const STEPS = ["booking", "confirmation"] as const;
type Step = (typeof STEPS)[number];
const MODES = ["floating", "inline"] as const;

const LIVE_TIMEOUT_MS = 10_000;
const SAMPLE_DAYS = Array.from({ length: 14 }, (_, index) => index + 8);
const SAMPLE_SELECTED_DAY = 14;
const SAMPLE_UNAVAILABLE_DAYS = new Set([9, 10, 16, 17]);
const SAMPLE_TIMES = ["09:00", "10:30", "13:00", "15:30"] as const;

function BrowserFrame({
  domain,
  children,
}: {
  domain: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-[min(640px,calc(100svh-var(--header-height,3rem)-9rem))] min-h-[520px] flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex shrink-0 items-center gap-3 border-b bg-muted/40 px-3.5 py-2.5">
        <span aria-hidden className="flex items-center gap-1 ps-1">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className="size-[5px] rounded-full bg-foreground/25"
            />
          ))}
        </span>
        <p
          dir="ltr"
          className="min-w-0 flex-1 truncate rounded-md bg-background px-3 py-1 text-center text-xs text-muted-foreground ring-1 ring-foreground/10"
        >
          {domain}
        </p>
        <span className="w-6" aria-hidden />
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-(--widget-accent)/[0.05]">
        {children}
      </div>
    </div>
  );
}

function PageBlocks({ short = false }: { short?: boolean }) {
  return (
    <div aria-hidden className="flex flex-col gap-3 opacity-70">
      <div className="h-4 w-2/5 rounded-md bg-foreground/8" />
      <div className="flex flex-col gap-2">
        <div className="h-2 w-full rounded-full bg-foreground/6" />
        <div className="h-2 w-11/12 rounded-full bg-foreground/6" />
        {short ? null : (
          <div className="h-2 w-3/4 rounded-full bg-foreground/6" />
        )}
      </div>
      {short ? null : (
        <div className="grid grid-cols-3 gap-3">
          <div className="h-16 rounded-lg bg-foreground/6" />
          <div className="h-16 rounded-lg bg-foreground/6" />
          <div className="h-16 rounded-lg bg-foreground/6" />
        </div>
      )}
    </div>
  );
}

function AccentButton({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-8 items-center justify-center truncate rounded-lg bg-(--widget-accent) px-3 text-xs font-medium text-(--widget-accent-foreground)",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A static booking card drawn from the current settings; it never calls the API. */
function BookingCard({
  state,
  step,
  className,
}: {
  state: CalendarWidgetPreviewState;
  step: Step;
  className?: string;
}) {
  const t = useTranslations("calendarWidgets");
  const title = state.title.trim() || t("defaults.title");
  const customConfirmation = state.confirmationMessage.trim();

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-soft ring-1 ring-foreground/10",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 border-b px-4 py-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-(--widget-accent) text-(--widget-accent-foreground)">
          <CalendarDaysIcon className="size-4" aria-hidden />
        </span>
        <p className="min-w-0 truncate text-sm font-semibold break-words">
          {title}
        </p>
      </div>

      {step === "booking" ? (
        <div className="flex min-h-0 flex-col gap-3 overflow-hidden p-4">
          {state.features.typeStep ? (
            <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ring-1 ring-foreground/10">
              <span className="truncate font-medium">
                {t("settings.preview.sampleType")}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {t("settings.preview.sampleDuration")}
              </span>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {t("settings.preview.dayLabel")}
            </p>
            <div className="grid grid-cols-7 gap-1">
              {SAMPLE_DAYS.map((day) => (
                <span
                  key={day}
                  className={cn(
                    "grid aspect-square place-items-center rounded-md text-[11px] tabular-nums",
                    day === SAMPLE_SELECTED_DAY
                      ? "bg-(--widget-accent) font-semibold text-(--widget-accent-foreground)"
                      : SAMPLE_UNAVAILABLE_DAYS.has(day)
                        ? "text-muted-foreground/60 line-through"
                        : "bg-muted/60",
                  )}
                >
                  {day}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {t("settings.preview.timesLabel")}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {SAMPLE_TIMES.map((time, index) => (
                <span
                  key={time}
                  dir="ltr"
                  className={cn(
                    "rounded-md px-2 py-1.5 text-center text-xs tabular-nums ring-1",
                    index === 1
                      ? "bg-(--widget-accent)/10 font-medium ring-(--widget-accent)"
                      : "ring-foreground/10",
                  )}
                >
                  {time}
                </span>
              ))}
            </div>
          </div>
          {state.features.notes ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {t("settings.preview.notesLabel")}
              </p>
              <span className="h-10 rounded-md bg-muted/60 ring-1 ring-foreground/5" />
            </div>
          ) : null}
          <AccentButton className="w-full">
            {t("settings.preview.confirm")}
          </AccentButton>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 p-5 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-(--widget-accent)/12 text-(--widget-accent)">
            <CalendarCheckIcon className="size-5" aria-hidden />
          </span>
          {customConfirmation ? (
            <RichTextContent
              html={customConfirmation}
              className="font-medium"
            />
          ) : (
            <p className="text-sm font-medium break-words">
              {t("defaults.confirmationMessage")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {t("settings.preview.sampleWhen")}
          </p>
          {state.features.meetingDetails ? (
            <p className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs ring-1 ring-foreground/10">
              <VideoIcon className="size-3.5 shrink-0" aria-hidden />
              {t("settings.preview.meetingDetails")}
            </p>
          ) : null}
          {state.features.manageLink ? (
            <span className="text-xs font-medium text-(--widget-accent) underline underline-offset-4">
              {t("settings.preview.manageLink")}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function SamplePage({
  state,
  mode,
  step,
}: {
  state: CalendarWidgetPreviewState;
  mode: CalendarWidgetMode;
  step: Step;
}) {
  const t = useTranslations("calendarWidgets");
  switch (mode) {
    case "floating": {
      const right = state.position === "bottom-right";
      return (
        <>
          <div className="p-5">
            <PageBlocks />
          </div>
          <div
            className={cn(
              "absolute inset-y-4 flex w-[min(320px,calc(100%-2rem))] flex-col justify-end gap-3",
              right ? "right-4 items-end" : "left-4 items-start",
            )}
          >
            <BookingCard state={state} step={step} className="min-h-0 w-full" />
            <span className="inline-flex h-11 max-w-full shrink-0 items-center gap-2 truncate rounded-full bg-(--widget-accent) px-4 text-sm font-medium text-(--widget-accent-foreground) shadow-soft">
              <CalendarDaysIcon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">
                {state.buttonLabel.trim() || t("defaults.buttonLabel")}
              </span>
            </span>
          </div>
        </>
      );
    }
    case "inline":
      return (
        <div className="flex h-full flex-col gap-4 overflow-hidden p-5">
          <PageBlocks short />
          <BookingCard
            state={state}
            step={step}
            className="mx-auto w-full max-w-[320px]"
          />
          <PageBlocks short />
        </div>
      );
    default: {
      const unhandled: never = mode;
      return unhandled;
    }
  }
}

type LiveStatus = "loading" | "ready" | "failed";

/** The real embed page, framed. It shows saved settings, and falls back to the sample if it can't load. */
function LivePage({ src, onFail }: { src: string; onFail: () => void }) {
  const t = useTranslations("calendarWidgets");
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<LiveStatus>("loading");
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);

  useEffect(() => {
    if (status !== "loading") return;
    const timeout = window.setTimeout(() => failRef.current(), LIVE_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [status]);

  function onLoad() {
    const iframe = frame.current;
    if (!iframe) return;
    // A blocked or failed same-origin page loads as an empty document.
    if (new URL(src, window.location.href).origin === window.location.origin) {
      try {
        const body = iframe.contentDocument?.body;
        if (!body || body.childElementCount === 0) {
          failRef.current();
          return;
        }
      } catch {
        failRef.current();
        return;
      }
    }
    setStatus("ready");
  }

  return (
    <>
      <iframe
        ref={frame}
        src={src}
        title={t("settings.preview.liveTitle")}
        onLoad={onLoad}
        onError={() => failRef.current()}
        className={cn("size-full border-0", status !== "ready" && "invisible")}
      />
      {status === "loading" ? (
        <p
          role="status"
          className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"
        >
          {t("settings.preview.loading")}
        </p>
      ) : null}
    </>
  );
}

export function CalendarWidgetPreview({
  state,
  domain,
  liveUrl,
  liveVersion,
  className,
}: {
  state: CalendarWidgetPreviewState;
  domain: string;
  liveUrl: string;
  liveVersion: string;
  className?: string;
}) {
  const t = useTranslations("calendarWidgets");
  const [modeChoice, setModeChoice] = useState<{
    forMode: CalendarWidgetMode;
    value: CalendarWidgetMode;
  } | null>(null);
  const mode =
    modeChoice && modeChoice.forMode === state.mode
      ? modeChoice.value
      : state.mode;
  const [step, setStep] = useState<Step>("booking");
  const [source, setSource] = useState<"sample" | "live">("sample");
  const [liveFailed, setLiveFailed] = useState(false);

  return (
    <section
      aria-labelledby="calendar-widget-preview-title"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <h2
          id="calendar-widget-preview-title"
          className="text-base font-semibold tracking-[-0.01em]"
        >
          {t("settings.preview.title")}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={source === "live"}
          onClick={() => {
            setLiveFailed(false);
            setSource(source === "live" ? "sample" : "live");
          }}
        >
          {source === "live"
            ? t("settings.preview.showSample")
            : t("settings.preview.showLive")}
        </Button>
      </div>

      {source === "sample" ? (
        <div className="flex flex-wrap items-center gap-2 px-0.5">
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[mode]}
            onValueChange={(value) => {
              const next = MODES.find((option) => option === value[0]);
              if (next) setModeChoice({ forMode: state.mode, value: next });
            }}
            aria-label={t("settings.preview.typeLabel")}
          >
            {MODES.map((option) => (
              <ToggleGroupItem key={option} value={option}>
                {t(`modes.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[step]}
            onValueChange={(value) => {
              const next = STEPS.find((option) => option === value[0]);
              if (next) setStep(next);
            }}
            aria-label={t("settings.preview.stepLabel")}
          >
            {STEPS.map((option) => (
              <ToggleGroupItem key={option} value={option}>
                {t(`settings.preview.steps.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}

      <div style={widgetThemeStyle(state.color)}>
        <BrowserFrame domain={domain}>
          {source === "live" ? (
            <LivePage
              key={liveVersion}
              src={liveUrl}
              onFail={() => {
                setLiveFailed(true);
                setSource("sample");
              }}
            />
          ) : (
            <div inert className="size-full">
              <SamplePage state={state} mode={mode} step={step} />
            </div>
          )}
        </BrowserFrame>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="px-0.5 text-xs text-muted-foreground"
      >
        {liveFailed
          ? t("settings.preview.liveUnavailable")
          : source === "live"
            ? t("settings.preview.liveNote")
            : t("settings.preview.note")}
      </p>
    </section>
  );
}
