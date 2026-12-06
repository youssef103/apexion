"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SiteAiUsage } from "@systemcraft/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { orpc } from "@/lib/orpc/client";
import { createRequestId, describeAiError, type AiErrorInfo } from "./ai-logic";

/** The signed-in workspace's AI usage this month. Cached; refreshed after every AI call. */
export function useAiUsage(enabled = true) {
  return useQuery({
    ...orpc.sites.getAiUsage.queryOptions(),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useInvalidateAiUsage(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: orpc.sites.getAiUsage.queryKey(),
      }),
    [queryClient],
  );
}

/** Formats a quota reset (an ISO instant) as a UTC calendar date. */
export function useAiResetDate(): (iso: string | undefined) => string {
  const format = useFormatter();
  return useCallback(
    (iso) => {
      const date = iso ? new Date(iso) : null;
      if (!date || Number.isNaN(date.getTime())) return "";
      return format.dateTime(date, { dateStyle: "medium", timeZone: "UTC" });
    },
    [format],
  );
}

/** Turns a mapped AI failure into a translated sentence. */
export function useAiErrorText(): (info: AiErrorInfo) => string {
  const t = useTranslations("sites");
  const resetDate = useAiResetDate();
  return useCallback(
    (info) => {
      switch (info.kind) {
        case "quota":
          return t("ai.errors.quota", {
            used: info.used ?? 0,
            limit: info.limit ?? 0,
            reset: resetDate(info.resetsAt) || "-",
          });
        case "rateLimited":
          return t("ai.errors.rateLimited", {
            seconds: info.retryAfterSeconds ?? 30,
          });
        default:
          return t(`ai.errors.${info.kind}`);
      }
    },
    [t, resetDate],
  );
}

/** Inputs are plain JSON (they are sent over oRPC), so compare by value. */
function sameInput(a: object, b: object): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export type AiActionState<R> =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "success"; data: R }
  | { status: "error"; info: AiErrorInfo; message: string };

/**
 * Owns the lifecycle of one AI call: the idempotency key, loading state, error
 * mapping and the usage refresh.
 *
 * - `start(input)` is a NEW user action (also "Regenerate"): a new request id.
 * - `retry()` repeats the last call with the SAME id after a failure, so a
 *   request that did run is never charged twice. After `duplicate_request` the
 *   id is replaced, because that id is already used up. Pass the CURRENT input
 *   to `retry(input)`: if it differs from what failed, the old input is
 *   dropped and the call starts fresh (new id) with the new input.
 * - A stale answer (a newer call or `reset()` happened meanwhile) is dropped.
 */
export function useAiAction<I extends object, R extends { usage: SiteAiUsage }>(
  call: (input: I & { requestId: string }) => Promise<R>,
) {
  const errorText = useAiErrorText();
  const invalidateUsage = useInvalidateAiUsage();
  const [state, setState] = useState<AiActionState<R>>({ status: "idle" });
  const callRef = useRef(call);
  const last = useRef<{ input: I; requestId: string } | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    callRef.current = call;
  });

  const run = useCallback(
    async (input: I, requestId: string): Promise<R | null> => {
      sequence.current += 1;
      const mine = sequence.current;
      last.current = { input, requestId };
      setState({ status: "pending" });
      try {
        const data = await callRef.current({ ...input, requestId });
        if (mine !== sequence.current) return null;
        setState({ status: "success", data });
        void invalidateUsage();
        return data;
      } catch (error) {
        if (mine !== sequence.current) return null;
        const info = describeAiError(error);
        if (info.freshId)
          last.current = { input, requestId: createRequestId() };
        if (info.kind === "quota") void invalidateUsage();
        setState({ status: "error", info, message: errorText(info) });
        return null;
      }
    },
    [errorText, invalidateUsage],
  );

  const start = useCallback((input: I) => run(input, createRequestId()), [run]);

  const retry = useCallback(
    (currentInput?: I) => {
      const previous = last.current;
      if (!previous) {
        return currentInput
          ? run(currentInput, createRequestId())
          : Promise.resolve(null);
      }
      if (currentInput && !sameInput(previous.input, currentInput)) {
        return run(currentInput, createRequestId());
      }
      return run(previous.input, previous.requestId);
    },
    [run],
  );

  const reset = useCallback(() => {
    sequence.current += 1;
    last.current = null;
    setState({ status: "idle" });
  }, []);

  return { state, start, retry, reset };
}
