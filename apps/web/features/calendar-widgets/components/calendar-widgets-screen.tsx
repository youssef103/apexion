"use client";

import type {
  CalendarWidgetMode,
  CalendarWidgetSummary,
} from "@systemcraft/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  CalendarPlusIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";
import { useState } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Toaster,
} from "@systemcraft/design-system/components";
import { Link, useRouter } from "@/i18n/navigation";
import { orpc } from "@/lib/orpc/client";
import { calendarWidgetRoute } from "../lib/routes";
import {
  DeleteWidgetDialog,
  WidgetNameDialog,
} from "./settings/widget-dialogs";

type DialogState =
  | { kind: "create" }
  | { kind: "rename"; widget: CalendarWidgetSummary }
  | { kind: "delete"; widget: CalendarWidgetSummary }
  | null;

const modeLabelKeys: Record<
  CalendarWidgetMode,
  "modes.floating" | "modes.inline"
> = {
  floating: "modes.floating",
  inline: "modes.inline",
};

/** The workspace's calendar widgets: create, open, rename and delete. */
export function CalendarWidgetsScreen() {
  const t = useTranslations("calendarWidgets");
  const router = useRouter();
  const { data: widgets } = useSuspenseQuery(
    orpc.calendarWidgets.list.queryOptions(),
  );
  const cols = useTableColumns("calendar-widgets", [
    { id: "name", label: t("list.name"), locked: true },
    { id: "displayType", label: t("list.displayType") },
    { id: "actions", label: t("list.actions"), locked: true },
  ]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);

  const createButton = (
    <Button type="button" onClick={() => setDialog({ kind: "create" })}>
      <PlusIcon data-icon="inline-start" aria-hidden />
      {t("list.create")}
    </Button>
  );

  return (
    <div className="@container mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("list.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("list.description")}
          </p>
        </div>
        {widgets.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <ManageFieldsButton manager={cols.managerProps} />
            {createButton}
          </div>
        ) : null}
      </div>

      <Card className="py-0">
        {widgets.length === 0 ? (
          <Empty className="py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarPlusIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{t("list.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("list.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{createButton}</EmptyContent>
          </Empty>
        ) : (
          <Table aria-label={t("list.tableLabel")}>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("list.name")}</TableHead>
                {cols.isVisible("displayType") && (
                  <TableHead className="text-start">
                    {t("list.displayType")}
                  </TableHead>
                )}
                <TableHead className="w-0 text-end">
                  <span className="sr-only">{t("list.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {widgets.map((widget) => (
                <TableRow key={widget.id}>
                  <TableCell className="max-w-0 font-medium">
                    <Link
                      href={calendarWidgetRoute(widget.id)}
                      className="block truncate rounded-sm outline-none hover:underline hover:underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {widget.name}
                    </Link>
                  </TableCell>
                  {cols.isVisible("displayType") && (
                    <TableCell>
                      <Badge variant="secondary">
                        {t(modeLabelKeys[widget.mode])}
                      </Badge>
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("list.configure", { name: widget.name })}
                        nativeButton={false}
                        render={<Link href={calendarWidgetRoute(widget.id)} />}
                      >
                        <SettingsIcon aria-hidden />
                      </Button>
                      <IconButton
                        label={t("list.rename", { name: widget.name })}
                        onClick={() => setDialog({ kind: "rename", widget })}
                      >
                        <PencilIcon aria-hidden />
                      </IconButton>
                      <IconButton
                        label={t("list.delete", { name: widget.name })}
                        onClick={() => setDialog({ kind: "delete", widget })}
                      >
                        <Trash2Icon aria-hidden />
                      </IconButton>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {dialog?.kind === "create" ? (
        <WidgetNameDialog
          kind="create"
          onClose={close}
          onDone={(widget) => router.push(calendarWidgetRoute(widget.id))}
        />
      ) : null}
      {dialog?.kind === "rename" ? (
        <WidgetNameDialog
          kind="rename"
          widget={dialog.widget}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteWidgetDialog
          widget={dialog.widget}
          onClose={close}
          onDeleted={() => {
            close();
            toast.success(t("dialogs.deleted"));
          }}
        />
      ) : null}
      <Toaster position="top-center" />
    </div>
  );
}
