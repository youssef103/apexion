"use client";

import { safe } from "@orpc/client";
import {
  CALENDAR_WIDGET_NAME_MAX,
  type CalendarWidgetSummary,
} from "@systemcraft/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

type NameDialogProps =
  | {
      kind: "create";
      widget?: undefined;
      onClose: () => void;
      onDone: (widget: CalendarWidgetSummary) => void;
    }
  | {
      kind: "rename";
      widget: CalendarWidgetSummary;
      onClose: () => void;
      onDone?: (widget: CalendarWidgetSummary) => void;
    };

/** Creates a calendar widget or renames one. Mounted only while open. */
export function WidgetNameDialog(props: NameDialogProps) {
  const { kind, widget, onClose } = props;
  const t = useTranslations("calendarWidgets");
  const queryClient = useQueryClient();
  const [name, setName] = useState(widget?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const failedMessage =
    kind === "create" ? t("dialogs.createFailed") : t("dialogs.renameFailed");

  const save = useMutation({
    mutationFn: async (trimmed: string) => {
      const [err, result] = await safe(
        kind === "create"
          ? client.calendarWidgets.create({ name: trimmed })
          : client.calendarWidgets.rename({
              widgetId: props.widget.id,
              name: trimmed,
            }),
      );
      if (!result) throw err ?? new Error(failedMessage);
      return result;
    },
    onSuccess: (result) => {
      queryClient.setQueryData(
        orpc.calendarWidgets.get.queryKey({ input: { widgetId: result.id } }),
        (current) => (current ? { ...current, widget: result } : current),
      );
      void queryClient.invalidateQueries({
        queryKey: orpc.calendarWidgets.list.key(),
      });
      props.onDone?.(result);
      onClose();
    },
    onError: () => setError(failedMessage),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("dialogs.nameRequired"));
      return;
    }
    setError(null);
    save.mutate(trimmed);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {kind === "create"
                ? t("dialogs.createTitle")
                : t("dialogs.renameTitle")}
            </DialogTitle>
            <DialogDescription>
              {kind === "create"
                ? t("dialogs.createDescription")
                : t("dialogs.renameDescription")}
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="calendar-widget-name">
              {t("dialogs.nameLabel")}
            </FieldLabel>
            <Input
              id="calendar-widget-name"
              autoFocus
              autoComplete="off"
              maxLength={CALENDAR_WIDGET_NAME_MAX}
              placeholder={t("dialogs.namePlaceholder")}
              aria-invalid={!!error}
              aria-describedby={
                error ? "calendar-widget-name-error" : undefined
              }
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {error ? (
              <FieldError id="calendar-widget-name-error">{error}</FieldError>
            ) : null}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={save.isPending}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {kind === "create"
                ? save.isPending
                  ? t("dialogs.creating")
                  : t("dialogs.create")
                : save.isPending
                  ? t("dialogs.saving")
                  : t("dialogs.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms before a calendar widget is removed. Mounted only while open. */
export function DeleteWidgetDialog({
  widget,
  onClose,
  onDeleted,
}: {
  widget: CalendarWidgetSummary;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("calendarWidgets");
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: async () => {
      const [err, result] = await safe(
        client.calendarWidgets.delete({ widgetId: widget.id }),
      );
      if (!result?.success) throw err ?? new Error(t("dialogs.deleteFailed"));
      return result;
    },
    onSuccess: () => {
      queryClient.setQueryData(
        orpc.calendarWidgets.list.queryKey(),
        (current) => current?.filter((item) => item.id !== widget.id),
      );
      void queryClient.invalidateQueries({
        queryKey: orpc.calendarWidgets.list.key(),
      });
      onDeleted();
    },
    onError: () => setError(t("dialogs.deleteFailed")),
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !remove.isPending && onClose()}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dialogs.deleteTitle")}</DialogTitle>
          <DialogDescription>
            {t("dialogs.deleteDescription", { name: widget.name })}
          </DialogDescription>
        </DialogHeader>
        {error ? <FieldError>{error}</FieldError> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={remove.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
          >
            {remove.isPending ? t("dialogs.deleting") : t("dialogs.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
