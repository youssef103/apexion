"use client";

import { useTranslations } from "next-intl";

import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CalendarDaysIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  LayoutListIcon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  Settings2Icon,
  Share2Icon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Separator,
} from "@systemcraft/design-system/components";
import type {
  DateRangeConfig,
  PageProperties,
  PermissionsConfig,
  ReportPage,
  ReportRecord,
  ScheduleConfig,
  Widget,
} from "@systemcraft/shared";
import { ConfirmDiscardDialog } from "@/components/reports/dialogs/confirm-discard-dialog";
import { DateRangeDialog } from "@/components/reports/dialogs/date-range-dialog";
import { DeleteReportDialog } from "@/components/reports/dialogs/delete-report-dialog";
import { DownloadDialog } from "@/components/reports/dialogs/download-dialog";
import { ManagePermissionsDialog } from "@/components/reports/dialogs/manage-permissions-dialog";
import { ReportSummaryDialog } from "@/components/reports/dialogs/report-summary-dialog";
import { SendScheduleDialog } from "@/components/reports/dialogs/send-schedule-dialog";
import {
  defaultWidgetConfig,
  loadReportSource,
  WIDGET_CATEGORIES,
  WidgetEditor,
  WidgetPicker,
  WidgetView,
  widgetDefinition,
  type ReportFilter,
  type ReportSourceData,
  type ReportWidget,
  type WidgetConfig,
  type WidgetType,
} from "@/lib/reports";
import { client, orpc } from "@/lib/orpc/client";
import { reportsTabRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";

const LIST_ROUTE = reportsTabRoute("custom-reports");

const getPresetLabels = (
  t: (key: string) => string,
): Record<DateRangeConfig["preset"], string> => ({
  last7: t("common.last7Days"),
  last30: t("common.last30Days"),
  last90: t("common.last90Days"),
  custom: t("common.customRange"),
});

const getSuggestions = (t: (key: string) => string) =>
  [
    { label: t("builder.opportunityStatus"), key: "opportunities.by-status" },
    {
      label: t("builder.opportunityValue"),
      key: "opportunities.pipeline-value",
    },
    { label: t("builder.conversionRate"), key: "analytics.conversion-rate" },
    { label: t("builder.funnel"), key: "general.conversion-funnel" },
    { label: t("builder.stagesDistribution"), key: "opportunities.by-stage" },
    { label: t("builder.tasks"), key: "general.tasks-due" },
  ] as const;

type Draft = {
  id: string;
  name: string;
  dateRange: DateRangeConfig;
  pageProperties: PageProperties;
  pages: ReportPage[];
  schedule: ScheduleConfig;
  permissions: PermissionsConfig;
  summary: string;
};

function makeId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  );
}

function initialDraft(report: ReportRecord, t: (key: string) => string): Draft {
  const pages = report.pages.length
    ? report.pages
    : [
        { id: "cover-page", name: t("common.coverPage"), widgets: [] },
        { id: "page-1", name: t("common.untitledPage"), widgets: [] },
      ];
  return {
    id: report.id,
    name: report.name,
    dateRange: report.dateRange,
    pageProperties: report.pageProperties,
    pages,
    schedule: report.schedule,
    permissions: report.permissions,
    summary: report.summary ?? "",
  };
}

function toReportWidget(widget: Widget): ReportWidget {
  return {
    id: widget.id,
    key: widget.key,
    title: widget.title,
    type: widget.type as WidgetType,
    config: widget.config as WidgetConfig,
    filters: widget.filters as unknown as ReportFilter[],
    theme: widget.theme,
  };
}

function toStoredWidget(widget: ReportWidget): Widget {
  return {
    id: widget.id,
    key: widget.key,
    title: widget.title,
    type: widget.type,
    config: { ...widget.config },
    filters: widget.filters.map((filter) => ({
      field: String(filter.field ?? ""),
      operator: String(filter.operator ?? ""),
      value: String(filter.value ?? ""),
    })),
    theme: widget.theme ?? "none",
  };
}

function savedKey(reportId: string): string {
  return `reports.saved.${reportId}`;
}

function hasSavedContent(report: ReportRecord): boolean {
  return (
    !!report.summary || report.pages.some((page) => page.widgets.length > 0)
  );
}

function rememberSaved(reportId: string, saved: boolean) {
  try {
    if (saved) window.sessionStorage.setItem(savedKey(reportId), "1");
    else window.sessionStorage.removeItem(savedKey(reportId));
  } catch {
    // Private browsing can block session storage; in-memory state still tracks the save.
  }
}

function widgetColor(key: string): string {
  for (const category of WIDGET_CATEGORIES) {
    if (category.widgets.some((item) => item.key === key)) {
      return "var(--primary)";
    }
  }
  return "var(--muted-foreground)";
}

export function ReportBuilder({
  reportId,
  createdNew = false,
}: {
  reportId: string;
  createdNew?: boolean;
}) {
  const t = useTranslations("reports");
  const router = useRouter();
  const queryClient = useQueryClient();
  const presetLabels = getPresetLabels(t);
  const SUGGESTIONS = getSuggestions(t);
  const { data: report } = useSuspenseQuery(
    orpc.reports.get.queryOptions({ input: { reportId } }),
  );

  const [draft, setDraft] = useState<Draft>(() => initialDraft(report, t));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(
    () =>
      hasSavedContent(report) ||
      (typeof window !== "undefined" &&
        window.sessionStorage.getItem(savedKey(report.id)) === "1"),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePageId, setActivePageId] = useState(() => {
    const pages = initialDraft(report, t).pages;
    return (
      (pages.find((page) => page.id !== "cover-page") ?? pages[0])?.id ?? ""
    );
  });
  const [showPages, setShowPages] = useState(true);
  const [showProperties, setShowProperties] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState<{
    pageId: string;
    widgetId: string;
  } | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [discardAction, setDiscardAction] = useState<"back" | "cancel" | null>(
    null,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [source, setSource] = useState<ReportSourceData | null>(null);

  const unsavedStub = createdNew && !saved;

  useEffect(() => {
    if (!dirty && !unsavedStub) return;
    function warnOnUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnOnUnload);
    return () => window.removeEventListener("beforeunload", warnOnUnload);
  }, [dirty, unsavedStub]);

  useEffect(() => {
    let live = true;
    void loadReportSource().then((data) => {
      if (live) setSource(data);
    });
    return () => {
      live = false;
    };
  }, []);

  const activePage =
    draft.pages.find((page) => page.id === activePageId) ?? draft.pages[0];
  const editingWidget = editing
    ? draft.pages
        .find((page) => page.id === editing.pageId)
        ?.widgets.find((widget) => widget.id === editing.widgetId)
    : undefined;
  const normalPages = draft.pages.filter((page) => page.id !== "cover-page");
  const visiblePages = draft.pageProperties.showCoverPage
    ? draft.pages
    : normalPages;

  function update(patch: Partial<Draft>, markDirty = true) {
    setDraft((current) => ({ ...current, ...patch }));
    if (markDirty) setDirty(true);
  }

  async function persist(patch: Partial<Draft>) {
    const updated = await client.reports.update({
      reportId: report.id,
      patch: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.dateRange !== undefined
          ? { dateRange: patch.dateRange }
          : {}),
        ...(patch.pageProperties !== undefined
          ? { pageProperties: patch.pageProperties }
          : {}),
        ...(patch.pages !== undefined ? { pages: patch.pages } : {}),
        ...(patch.schedule !== undefined ? { schedule: patch.schedule } : {}),
        ...(patch.permissions !== undefined
          ? { permissions: patch.permissions }
          : {}),
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      },
    });
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(true);
    rememberSaved(report.id, true);
    queryClient.setQueryData(
      orpc.reports.get.queryKey({ input: { reportId } }),
      updated,
    );
    await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
    return updated;
  }

  async function saveAll() {
    setSaving(true);
    setError(null);
    try {
      await persist({
        name: draft.name.trim() || t("common.unsavedTitle"),
        dateRange: draft.dateRange,
        pageProperties: draft.pageProperties,
        pages: draft.pages,
        schedule: draft.schedule,
        permissions: draft.permissions,
        summary: draft.summary,
      });
      setDirty(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t("builder.failedSave"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function leave() {
    if (unsavedStub) {
      try {
        await client.reports.delete({ reportId: report.id });
        rememberSaved(report.id, false);
        await queryClient.invalidateQueries({ queryKey: orpc.reports.key() });
      } catch {
        setError(t("builder.failedDelete"));
        return;
      }
    }
    router.push(LIST_ROUTE);
  }

  function requestLeave(action: "back" | "cancel") {
    if (dirty) setDiscardAction(action);
    else void leave();
  }

  function addWidget(key: string) {
    const definition = widgetDefinition(key);
    const suggestion = SUGGESTIONS.find((item) => item.key === key);
    const widget: Widget = {
      id: makeId(),
      key,
      title: suggestion?.label ?? definition?.label ?? t("common.widget"),
      type: (definition?.type ?? "numeric") as Widget["type"],
      config: defaultWidgetConfig(key),
      filters: [],
      theme: "none",
    };
    const pageId = activePage?.id;
    if (!pageId) return;
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((page) =>
        page.id === pageId
          ? { ...page, widgets: [...page.widgets, widget] }
          : page,
      ),
    }));
    setDirty(true);
    setPickerOpen(false);
    setEditing({ pageId, widgetId: widget.id });
  }

  function updateWidget(next: ReportWidget) {
    if (!editing) return;
    const stored = toStoredWidget(next);
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((page) =>
        page.id === editing.pageId
          ? {
              ...page,
              widgets: page.widgets.map((widget) =>
                widget.id === stored.id ? stored : widget,
              ),
            }
          : page,
      ),
    }));
    setDirty(true);
  }

  function removeWidget(widgetId: string) {
    if (!activePage) return;
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((page) =>
        page.id === activePage.id
          ? {
              ...page,
              widgets: page.widgets.filter((widget) => widget.id !== widgetId),
            }
          : page,
      ),
    }));
    setDirty(true);
  }

  function addPage() {
    const page: ReportPage = {
      id: makeId(),
      name: `${t("common.page")} ${normalPages.length + 1}`,
      widgets: [],
    };
    update({ pages: [...draft.pages, page] });
    setActivePageId(page.id);
  }

  function duplicatePage(page: ReportPage) {
    const copy: ReportPage = {
      id: makeId(),
      name: `${page.name} copy`,
      widgets: page.widgets.map((widget) => ({
        ...widget,
        id: makeId(),
        config: { ...widget.config },
        filters: widget.filters.map((filter) => ({ ...filter })),
      })),
    };
    update({ pages: [...draft.pages, copy] });
    setActivePageId(copy.id);
  }

  function removePage(page: ReportPage) {
    if (normalPages.length <= 1) return;
    const remaining = draft.pages.filter((item) => item.id !== page.id);
    update({ pages: remaining });
    if (activePageId === page.id) {
      setActivePageId(
        normalPages.find((item) => item.id !== page.id)?.id ?? "",
      );
    }
  }

  async function changeImage(file: File | undefined) {
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(t("builder.imageError")));
      reader.readAsDataURL(file);
    });
    update({
      pageProperties: { ...draft.pageProperties, coverImageUrl: dataUrl },
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Button variant="ghost" size="sm" onClick={() => requestLeave("back")}>
          <ArrowLeftIcon className="size-4" /> {t("common.back")}
        </Button>
        {editingTitle ? (
          <Input
            autoFocus
            aria-label={t("common.reportTitle")}
            className="h-8 w-64"
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            onBlur={() => setEditingTitle(false)}
            onKeyDown={(event) => {
              if (event.key === "Enter") setEditingTitle(false);
            }}
          />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditingTitle(true)}
          >
            <PencilIcon className="size-3.5" />{" "}
            {draft.name || t("common.unsavedTitle")}
          </Button>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSummaryOpen(true)}
          >
            {t("builder.reportSummary")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => requestLeave("cancel")}
          >
            {t("common.cancel")}
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void saveAll()}>
            <SaveIcon className="size-4" />{" "}
            {saving ? t("common.saving") : t("common.save")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewOpen(true)}
          >
            <EyeIcon className="size-4" /> Preview
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDownloadOpen(true)}
          >
            <DownloadIcon className="size-4" /> {t("dialog.downloadTitle")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setScheduleOpen(true)}
          >
            <Share2Icon className="size-4" /> {t("dialog.scheduleTitle")}
          </Button>
        </div>
      </header>

      {error ? (
        <p
          className="border-b bg-destructive/10 px-4 py-2 text-sm text-destructive"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <Button size="sm" onClick={() => setPickerOpen(true)}>
          <PlusIcon className="size-4" /> {t("builder.addWidgetElement")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPermissionsOpen(true)}
        >
          <Share2Icon className="size-4" /> {t("builder.managePermission")}
        </Button>
        <Button
          variant={showPages ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowPages((value) => !value)}
        >
          <LayoutListIcon className="size-4" /> {t("builder.pageList")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDateOpen(true)}>
          <CalendarDaysIcon className="size-4" />
          {presetLabels[draft.dateRange.preset]}
        </Button>
        <Button
          variant={showProperties ? "secondary" : "outline"}
          size="sm"
          onClick={() => setShowProperties((value) => !value)}
        >
          <Settings2Icon className="size-4" /> {t("builder.pageProperties")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="ms-auto text-muted-foreground hover:text-destructive"
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-4" /> {t("builder.deleteReport")}
        </Button>
      </div>

      <div
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateColumns: `${showPages ? "220px " : ""}minmax(0, 1fr)${showProperties ? " 280px" : ""}`,
        }}
      >
        {showPages ? (
          <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto border-e bg-muted/20 p-3">
            <p className="px-1 text-sm font-medium">{t("builder.pageList")}</p>
            {visiblePages.map((page, index) => (
              <div
                key={page.id}
                className={cn(
                  "flex items-center gap-1 rounded-lg border px-2 py-1.5",
                  page.id === activePage?.id
                    ? "border-primary/40 bg-primary/10"
                    : "border-transparent",
                )}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-sm"
                  onClick={() => setActivePageId(page.id)}
                >
                  {page.id === "cover-page"
                    ? t("common.coverPage")
                    : page.name || `Page ${index + 1}`}
                </button>
                {page.id !== "cover-page" ? (
                  <>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Duplicate ${page.name}`}
                      onClick={() => duplicatePage(page)}
                    >
                      <CopyIcon className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${page.name}`}
                      disabled={normalPages.length <= 1}
                      onClick={() => removePage(page)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </>
                ) : null}
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="mt-1 w-full"
              onClick={addPage}
            >
              <PlusIcon className="size-4" /> {t("builder.addPage")}
            </Button>
          </aside>
        ) : null}

        <main className="min-h-0 overflow-y-auto bg-muted/40 p-6">
          <div className="mx-auto min-h-[720px] max-w-4xl rounded-xl bg-card p-10 shadow-sm">
            {draft.pageProperties.showCoverPage &&
            activePage?.id === "cover-page" ? (
              <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 text-center">
                {draft.pageProperties.coverImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={draft.pageProperties.coverImageUrl}
                    alt={t("builder.reportCover")}
                    loading="lazy"
                    decoding="async"
                    className="max-h-64 w-full rounded-lg object-cover"
                  />
                ) : null}
                {draft.pageProperties.showTitle ? (
                  <h2 className="font-display text-3xl tracking-[-0.03em]">
                    {draft.name || t("common.unsavedTitle")}
                  </h2>
                ) : null}
                {draft.pageProperties.showDate ? (
                  <p className="text-sm text-muted-foreground">
                    {presetLabels[draft.dateRange.preset]}
                    {draft.dateRange.from && draft.dateRange.to
                      ? ` · ${draft.dateRange.from} to ${draft.dateRange.to}`
                      : ""}
                  </p>
                ) : null}
                {draft.pageProperties.showDivider ? (
                  <Separator className="max-w-xs" />
                ) : null}
              </div>
            ) : null}

            {activePage && activePage.id !== "cover-page" ? (
              <div className="flex flex-col gap-6">
                {draft.pageProperties.showTitle ? (
                  <h2 className="font-display text-2xl tracking-[-0.03em]">
                    {activePage.name}
                  </h2>
                ) : null}
                {draft.pageProperties.showDate ? (
                  <p className="text-sm text-muted-foreground">
                    {presetLabels[draft.dateRange.preset]}
                  </p>
                ) : null}
                {draft.pageProperties.showDivider ? <Separator /> : null}

                {activePage.widgets.length === 0 ? (
                  <div className="flex min-h-80 flex-col items-center justify-center gap-4 rounded-xl border border-dashed text-center">
                    <p className="text-base font-medium">
                      {t("builder.enhance")}
                    </p>
                    <Button onClick={() => setPickerOpen(true)}>
                      <PlusIcon className="size-4" /> {t("builder.addWidget")}
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      {t("builder.or")}
                    </span>
                    <div className="flex flex-wrap justify-center gap-2">
                      {SUGGESTIONS.map((suggestion) => (
                        <Button
                          key={suggestion.key}
                          variant="outline"
                          size="sm"
                          onClick={() => addWidget(suggestion.key)}
                        >
                          <span
                            className="size-2 rounded-full"
                            style={{ background: widgetColor(suggestion.key) }}
                          />
                          {suggestion.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {activePage.widgets.map((widget) => (
                      <div key={widget.id} className="relative min-w-0">
                        <WidgetView
                          widget={toReportWidget(widget)}
                          source={source ?? undefined}
                          loading={!source}
                        />
                        <div className="absolute top-2 right-2 flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${widget.title}`}
                            className="bg-background/80"
                            onClick={() =>
                              setEditing({
                                pageId: activePage.id,
                                widgetId: widget.id,
                              })
                            }
                          >
                            <PencilIcon className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${widget.title}`}
                            className="bg-background/80 hover:text-destructive"
                            onClick={() => removeWidget(widget.id)}
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </main>

        {showProperties ? (
          <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-s p-4">
            <p className="text-sm font-medium">{t("builder.pageProperties")}</p>
            <Field>
              <FieldLabel htmlFor="report-cover-image">
                {t("builder.coverImage")}
              </FieldLabel>
              <Input
                id="report-cover-image"
                type="file"
                accept="image/*"
                onChange={(event) => void changeImage(event.target.files?.[0])}
              />
              {draft.pageProperties.coverImageUrl ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    update({
                      pageProperties: {
                        ...draft.pageProperties,
                        coverImageUrl: null,
                      },
                    })
                  }
                >
                  <Trash2Icon className="size-3.5" /> {t("builder.removeImage")}
                </Button>
              ) : null}
            </Field>
            {(
              [
                ["showTitle", t("builder.showTitle")],
                ["showDate", t("builder.showDate")],
                ["showDivider", t("builder.showDivider")],
                ["showCoverPage", t("builder.showCoverPage")],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.pageProperties[key]}
                  onCheckedChange={(checked) => {
                    const value = !!checked;
                    update({
                      pageProperties: {
                        ...draft.pageProperties,
                        [key]: value,
                      },
                    });
                    if (
                      key === "showCoverPage" &&
                      !value &&
                      activePage?.id === "cover-page"
                    ) {
                      setActivePageId(normalPages[0]?.id ?? "");
                    }
                  }}
                />
                {label}
              </label>
            ))}
            <Field>
              <FieldLabel htmlFor="report-color">
                {t("builder.color")}
              </FieldLabel>
              <Input
                id="report-color"
                type="color"
                className="h-10 w-20 p-1"
                value={(draft.pageProperties.color || "#FFFFFF").slice(0, 7)}
                onChange={(event) =>
                  update({
                    pageProperties: {
                      ...draft.pageProperties,
                      color: `${event.target.value}FF`,
                    },
                  })
                }
              />
            </Field>
          </aside>
        ) : null}
      </div>

      <WidgetPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onAdd={addWidget}
      />
      {editingWidget ? (
        <WidgetEditor
          widget={toReportWidget(editingWidget)}
          onChange={updateWidget}
          onSave={() => setEditing(null)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <DateRangeDialog
        open={dateOpen}
        onOpenChange={setDateOpen}
        value={draft.dateRange}
        onApply={(dateRange) => update({ dateRange })}
      />
      <ReportSummaryDialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        value={draft.summary}
        onSave={async (summary) => {
          await persist({ summary });
          setSummaryOpen(false);
        }}
      />
      <SendScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        value={draft.schedule}
        onSave={async (schedule) => {
          await persist({ schedule });
          setScheduleOpen(false);
        }}
      />
      <DownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        reportId={report.id}
        onSave={async () => {
          await persist({});
        }}
      />
      <ManagePermissionsDialog
        report={{ id: report.id, name: draft.name }}
        open={permissionsOpen}
        onOpenChange={setPermissionsOpen}
        onSaved={(permissions) => update({ permissions }, false)}
      />
      <DeleteReportDialog
        report={{
          id: report.id,
          name: draft.name,
          frequency: "",
          createdAt: "",
          createdBy: "",
          createdByName: "",
        }}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={leave}
      />

      <ConfirmDiscardDialog
        open={!!discardAction}
        onOpenChange={(open) => {
          if (!open) setDiscardAction(null);
        }}
        onDiscard={leave}
      />

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] max-w-4xl gap-4 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft.name || t("common.unsavedTitle")}</DialogTitle>
            <DialogDescription>
              Preview of {visiblePages.length}{" "}
              {visiblePages.length === 1
                ? t("builder.pageSingular")
                : t("builder.pagePlural")}{" "}
              · {presetLabels[draft.dateRange.preset]}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-8">
            {visiblePages.map((page) => (
              <section key={page.id} className="flex flex-col gap-3">
                <h3 className="font-medium">{page.name}</h3>
                {page.widgets.length ? (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {page.widgets.map((widget) => (
                      <WidgetView
                        key={widget.id}
                        widget={toReportWidget(widget)}
                        source={source ?? undefined}
                        loading={!source}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t("builder.noWidgets")}
                  </p>
                )}
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
