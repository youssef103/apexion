"use client";

import type {
  BookableType,
  BookingAvailability,
  BookingResult,
  PublicCalendarWidgetConfig,
} from "@systemcraft/shared";
import { Button } from "@systemcraft/design-system/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { bookingIssue } from "./booking-issue";
import { CalendarConfirmation } from "./calendar-confirmation";
import {
  CalendarDetailsStep,
  type CalendarBookingDraft,
  EMPTY_DRAFT,
} from "./calendar-details-step";
import {
  CalendarErrorState,
  CalendarLoadingState,
  CalendarUnavailableState,
} from "./calendar-embed-states";
import { CalendarSlotStep } from "./calendar-slot-step";
import { CalendarTypeStep } from "./calendar-type-step";
import {
  calendarEmbedKeys,
  useCalendarBookingApi,
} from "./use-calendar-booking-api";

type Step = "type" | "slot" | "details" | "done";

const STEP_TITLES = {
  type: "steps.type",
  slot: "steps.slot",
  details: "steps.details",
  done: "steps.done",
} as const satisfies Record<Step, string>;

/**
 * The booking steps shared by the floating panel and the inline embed:
 * appointment type (when offered), slot, details, confirmation.
 */
export function CalendarBookingFlow({
  config,
}: {
  config: PublicCalendarWidgetConfig;
}) {
  const t = useTranslations("calendarEmbed");
  const api = useCalendarBookingApi(config.id);
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("type");
  const [chosenType, setChosenType] = useState<BookableType | null>(null);
  const [override, setOverride] = useState<BookingAvailability | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<CalendarBookingDraft>(EMPTY_DRAFT);
  const [result, setResult] = useState<BookingResult | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const movedRef = useRef(false);

  const typesQuery = useQuery({
    queryKey: calendarEmbedKeys.types(config.id),
    queryFn: api.listTypes,
  });

  // Focus follows the visitor's own step changes only: focusing on load would
  // scroll the host page to an inline embed.
  useEffect(() => {
    if (!movedRef.current) return;
    headingRef.current?.focus();
  }, [step]);

  if (unavailable) return <CalendarUnavailableState />;
  if (typesQuery.isPending) return <CalendarLoadingState />;
  if (typesQuery.isError) {
    return bookingIssue(typesQuery.error) === "unavailable" ? (
      <CalendarUnavailableState />
    ) : (
      <CalendarErrorState onRetry={() => void typesQuery.refetch()} />
    );
  }

  const types = typesQuery.data.types;
  if (types.length === 0) {
    return (
      <p
        role="status"
        className="py-6 text-center text-sm text-muted-foreground"
      >
        {t("type.empty")}
      </p>
    );
  }

  const skipTypeStep = !config.features.typeStep || types.length === 1;
  const type = chosenType ?? (skipTypeStep ? (types[0] ?? null) : null);
  const activeStep: Step = step === "type" && type !== null ? "slot" : step;
  const steps: readonly Step[] = skipTypeStep
    ? ["slot", "details"]
    : ["type", "slot", "details"];
  const stepIndex = steps.indexOf(activeStep);

  function go(next: Step) {
    movedRef.current = true;
    setStep(next);
  }

  function chooseType(next: BookableType) {
    setChosenType(next);
    setOverride(null);
    setStart(null);
    setNotice(null);
    go("slot");
  }

  function back() {
    if (activeStep === "details") {
      go("slot");
      return;
    }
    if (activeStep === "slot" && !skipTypeStep) {
      setChosenType(null);
      setStart(null);
      setNotice(null);
      go("type");
    }
  }

  function slotTaken(refreshed: BookingAvailability | null) {
    if (!type) return;
    setNotice(t("slot.taken"));
    setOverride(refreshed);
    if (!refreshed) {
      void queryClient.invalidateQueries({
        queryKey: calendarEmbedKeys.availability(config.id, type.id),
      });
    }
    setStart(null);
    go("slot");
  }

  function bookAnother() {
    if (type) {
      void queryClient.invalidateQueries({
        queryKey: calendarEmbedKeys.availability(config.id, type.id),
      });
    }
    setResult(null);
    setChosenType(null);
    setOverride(null);
    setStart(null);
    setNotice(null);
    setDraft((current) => ({ ...current, notes: "" }));
    go("type");
  }

  const canGoBack =
    activeStep === "details" || (activeStep === "slot" && !skipTypeStep);

  return (
    <div className="flex flex-col gap-4">
      <div
        className={
          activeStep === "done" ? "sr-only" : "flex min-h-8 items-center gap-1"
        }
      >
        {canGoBack ? (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={back}
            aria-label={t("panel.back")}
            className="-ms-1.5"
          >
            <ArrowLeftIcon className="rtl:rotate-180" aria-hidden />
          </Button>
        ) : null}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-sm font-medium outline-none"
        >
          {t(STEP_TITLES[activeStep])}
        </h2>
        {stepIndex >= 0 ? (
          <p className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {t("panel.progress", {
              current: stepIndex + 1,
              total: steps.length,
            })}
          </p>
        ) : null}
      </div>
      {activeStep === "type" ? (
        <CalendarTypeStep types={types} onSelect={chooseType} />
      ) : activeStep === "slot" && type ? (
        <CalendarSlotStep
          api={api}
          widgetId={config.id}
          typeId={type.id}
          override={override}
          value={start}
          notice={notice}
          onSelect={(next) => {
            setStart(next);
            setNotice(null);
          }}
          onContinue={() => go("details")}
        />
      ) : activeStep === "details" && type && start ? (
        <CalendarDetailsStep
          api={api}
          type={type}
          start={start}
          notesEnabled={config.features.notes}
          draft={draft}
          onDraftChange={setDraft}
          onChangeTime={() => go("slot")}
          onBooked={(booked) => {
            setResult(booked);
            go("done");
          }}
          onSlotTaken={slotTaken}
          onUnavailable={() => setUnavailable(true)}
        />
      ) : activeStep === "done" && result ? (
        <CalendarConfirmation
          result={result}
          features={config.features}
          confirmationMessage={config.confirmationMessage}
          onBookAnother={bookAnother}
        />
      ) : null}
    </div>
  );
}
