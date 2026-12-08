"use client";

import {
  WORKSPACE_CALENDAR_COLORS,
  WORKSPACE_CALENDAR_NAME_MAX,
  type WorkspaceCalendar,
} from "@systemcraft/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Switch,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { upcomingAppointmentCount } from "./calendar-errors";

function SettingRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-[13px] text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

export function CalendarSettingsDialog({
  calendar,
  onOpenChange,
}: {
  calendar: WorkspaceCalendar;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const listKey = orpc.workspaceCalendars.list.queryKey();
  const [name, setName] = useState(calendar.name);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });
  const update = useMutation(
    orpc.workspaceCalendars.update.mutationOptions({
      onSuccess: refresh,
      onError: () => toast.error(t("calendars.saveFailed")),
    }),
  );
  const remove = useMutation(
    orpc.workspaceCalendars.remove.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onOpenChange(false);
      },
      onError: (error) => {
        const count = upcomingAppointmentCount(error);
        toast.error(
          count === null
            ? t("calendars.removeFailed")
            : t("calendars.hasAppointments", { count }),
        );
      },
    }),
  );

  const trimmed = name.trim();
  const nameChanged = trimmed !== calendar.name && trimmed.length > 0;

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{calendar.name}</DialogTitle>
          <DialogDescription>
            {t("calendars.settingsDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`calendar-name-${calendar.id}`}>
              {t("calendars.name")}
            </Label>
            <div className="flex gap-2">
              <Input
                id={`calendar-name-${calendar.id}`}
                value={name}
                maxLength={WORKSPACE_CALENDAR_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!nameChanged || update.isPending}
                onClick={() =>
                  update.mutate({ calendarId: calendar.id, name: trimmed })
                }
              >
                {t("calendars.saveName")}
              </Button>
            </div>
          </div>

          <div
            role="group"
            aria-label={t("calendars.color")}
            className="flex items-center gap-2"
          >
            {WORKSPACE_CALENDAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={calendar.color === color}
                onClick={() =>
                  update.mutate({ calendarId: calendar.id, color })
                }
                className="size-7 rounded-full ring-offset-2 ring-offset-card aria-pressed:ring-2 aria-pressed:ring-foreground"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>

          <div className="divide-y rounded-lg border px-4">
            <SettingRow
              title={t("calendars.showInSchedule")}
              hint={t("calendars.showInScheduleHint")}
            >
              <Switch
                checked={calendar.showInSchedule}
                aria-label={t("calendars.showInSchedule")}
                onCheckedChange={(checked) =>
                  update.mutate({
                    calendarId: calendar.id,
                    showInSchedule: checked,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title={t("calendars.blocksBusy")}
              hint={t("calendars.blocksBusyHint")}
            >
              <Switch
                checked={calendar.blocksBusy}
                aria-label={t("calendars.blocksBusy")}
                onCheckedChange={(checked) =>
                  update.mutate({
                    calendarId: calendar.id,
                    blocksBusy: checked,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title={t("calendars.receivesBookings")}
              hint={
                calendar.isDefault
                  ? t("calendars.isDefaultHint")
                  : t("calendars.makeDefaultHint")
              }
            >
              <Switch
                checked={calendar.isDefault}
                disabled={calendar.isDefault}
                aria-label={t("calendars.receivesBookings")}
                onCheckedChange={(checked) => {
                  if (checked) {
                    update.mutate({ calendarId: calendar.id, isDefault: true });
                  }
                }}
              />
            </SettingRow>
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          {confirmingRemove ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">
                {t("calendars.removeConfirm")}
              </span>
              <Button
                type="button"
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate({ calendarId: calendar.id })}
              >
                {t("calendars.remove")}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmingRemove(true)}
            >
              {t("calendars.remove")}
            </Button>
          )}
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("calendars.done")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
