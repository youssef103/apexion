"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@systemcraft/design-system/components";
import { CircleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";

/** Inline, assertive error banner used across the marketing screens. */
export function ErrorNote({ message }: { message: string }) {
  return (
    <p
      className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
      role="alert"
    >
      <CircleAlertIcon className="size-4 shrink-0" aria-hidden /> {message}
    </p>
  );
}

/** Turns a thrown value into a user-facing message. */
export function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string =>
    error instanceof Error && error.message
      ? error.message
      : t("common.somethingWrong");
}

/** Medium date (and optionally time) for an ISO string; "—" when invalid. */
export function formatDate(
  value: string,
  locale: string,
  withTime = false,
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return withTime
    ? date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })
    : date.toLocaleDateString(locale, { dateStyle: "medium" });
}

type ConfirmOptions = {
  /** Name of the thing being deleted, or a count for bulk deletes. */
  name?: string;
  count?: number;
  title?: string;
  description?: string;
  confirmLabel?: string;
};

/**
 * Promise-based destructive-action confirmation:
 * `if (!(await confirm({ name }))) return;` and render `dialog` once.
 */
export function useConfirm(): {
  confirm: (options?: ConfirmOptions) => Promise<boolean>;
  dialog: ReactNode;
} {
  const t = useTranslations("marketing.common");
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  function settle(value: boolean) {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }

  function confirm(next: ConfirmOptions = {}): Promise<boolean> {
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOptions(next);
    });
  }

  const description =
    options?.description ??
    (options?.count !== undefined
      ? t("confirmDeleteMany", { count: options.count })
      : t("confirmDeleteDescription", { name: options?.name ?? "" }));

  const dialog = (
    <Dialog open={options !== null} onOpenChange={(open) => !open && settle(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{options?.title ?? t("confirmTitle")}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => settle(false)}>
            {t("cancel")}
          </Button>
          <Button variant="destructive" onClick={() => settle(true)}>
            {options?.confirmLabel ?? t("delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { confirm, dialog };
}

/** Currency formatter for amounts in minor units, in the active app locale. */
export function useMoney(): (minor: number, currency: string) => string {
  const locale = useLocale();
  return (minor, currency) => {
    const value = minor / 100;
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
    } catch {
      return `${value.toFixed(2)} ${currency}`;
    }
  };
}
