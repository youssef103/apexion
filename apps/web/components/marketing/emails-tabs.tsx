"use client";

import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@systemcraft/design-system/components";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FileTextIcon,
  LayoutTemplateIcon,
  MailIcon,
  PenLineIcon,
  PlusIcon,
  RefreshCwIcon,
  SendIcon,
  SparklesIcon,
  TrashIcon,
} from "lucide-react";
import { toast } from "sonner";
import { EmailPreviewLink } from "./email-preview-link";
import { cn } from "@/lib/utils";
import {
  EmailRange,
  CHART_COLORS,
  formatDate,
  statusVariant,
  SideNav,
  EngagementBar,
} from "./emails-shared";
import type { useEmailsScreen } from "./use-emails-screen";

export function EmailsStatisticsTab({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const { t, tab, range, setRange, stats } = ctx;
  return (
    <>
      {tab === "statistics" ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Summary of the last{" "}
              {range === "7d" ? "7" : range === "30d" ? "30" : "90"} days.
            </p>
            <Select
              value={range}
              items={[
                { value: "7d", label: t("common.last7Days") },
                { value: "30d", label: t("common.last30Days") },
                { value: "90d", label: t("common.last90Days") },
              ]}
              onValueChange={(value) => value && setRange(value as EmailRange)}
            >
              <SelectTrigger
                className="w-40"
                aria-label={t("emails.statisticsRange")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7d">{t("common.last7Days")}</SelectItem>
                <SelectItem value="30d">{t("common.last30Days")}</SelectItem>
                <SelectItem value="90d">{t("common.last90Days")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {stats.campaignsWithStats > 0 ? (
            <>
              <Card className="flex flex-col gap-5 p-5">
                <div>
                  <h3 className="text-base font-semibold">
                    {t("emails.engagementSummary")}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("emails.engagementDescription")}
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-[5.5rem_1fr_4rem] items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      {t("emails.delivered")}
                    </span>
                    <div className="h-px bg-border" />
                    <span className="text-end text-sm font-medium tabular-nums">
                      {String(stats.delivered)}
                    </span>
                  </div>
                  <EngagementBar
                    label={t("emails.opened")}
                    value={`${stats.openRate}%`}
                    percent={stats.openRate}
                  />
                  <EngagementBar
                    label={t("emails.clicked")}
                    value={`${stats.clickRate}%`}
                    percent={stats.clickRate}
                  />
                  <EngagementBar
                    label={t("emails.ordered")}
                    value="—"
                    percent={0}
                  />
                </div>
                {stats.byKind.length > 0 ? (
                  <div className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-4">
                    {stats.byKind.map((entry, index) => (
                      <div
                        key={entry.label}
                        className="flex items-center gap-2 text-xs text-muted-foreground"
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            CHART_COLORS[index % CHART_COLORS.length],
                          )}
                        />
                        {entry.label}
                        <span className="tabular-nums">{entry.value}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </Card>

              <div className="flex flex-col gap-3">
                <div>
                  <h3 className="text-base font-semibold">
                    {t("emails.performanceAnalysis")}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("emails.performanceDescription")}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    {
                      label: t("emails.emailDelivered"),
                      value: stats.delivered,
                    },
                    { label: t("emails.bounced"), value: stats.bounced },
                    {
                      label: t("emails.unsubscribed"),
                      value: stats.unsubscribed,
                    },
                    {
                      label: t("emails.spamComplaints"),
                      value: stats.spamComplaints,
                    },
                  ].map((tile) => (
                    <Card key={tile.label} className="flex flex-col gap-1 p-4">
                      <span className="text-sm text-muted-foreground">
                        {tile.label}
                      </span>
                      <span className="text-2xl font-semibold tabular-nums">
                        {tile.value}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        vs. last{" "}
                        {range === "7d" ? "7" : range === "30d" ? "30" : "90"}{" "}
                        days
                      </span>
                    </Card>
                  ))}
                </div>
                <Card className="flex flex-col gap-4 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold">
                        {t("emails.openRateTitle")}
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        {t("emails.openRateDescription")}
                      </p>
                    </div>
                    <span className="text-lg font-semibold tabular-nums">
                      {stats.openRate}%
                    </span>
                  </div>
                  <div className="relative h-8 overflow-hidden rounded-lg bg-muted">
                    {[25, 50, 75].map((tick) => (
                      <span
                        key={tick}
                        className="absolute inset-y-0 w-px bg-background/70"
                        style={{ left: `${tick}%` }}
                      />
                    ))}
                    <div
                      className="h-full rounded-lg bg-primary"
                      style={{
                        width: `${Math.min(100, Math.max(0, stats.openRate))}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                    <span>0%</span>
                    <span>25%</span>
                    <span>50%</span>
                    <span>75%</span>
                    <span>100%</span>
                  </div>
                  <div className="flex flex-wrap gap-4 border-t pt-3 text-sm">
                    <span className="text-muted-foreground">
                      Click rate{" "}
                      <span className="ml-1 font-medium text-foreground tabular-nums">
                        {stats.clickRate}%
                      </span>
                    </span>
                    <span className="text-muted-foreground">
                      Campaigns with stats{" "}
                      <span className="ml-1 font-medium text-foreground tabular-nums">
                        {stats.campaignsWithStats}
                      </span>
                    </span>
                  </div>
                </Card>
              </div>
            </>
          ) : (
            <Card className="flex flex-col items-start gap-2 p-8">
              <h3 className="text-base font-semibold">
                {t("emails.noDataTitle")}
              </h3>
              <p className="max-w-md text-sm text-muted-foreground">
                {t("emails.noDataDescription")}
              </p>
            </Card>
          )}
        </div>
      ) : null}
    </>
  );
}

export function EmailsCampaignsTab({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    readableError,
    tab,
    pageSize,
    setPageSize,
    setError,
    setFromCampaignOpen,
    setLibraryOpen,
    campaignsQuery,
    refresh,
    removeCampaign,
    refreshStats,
    campaigns,
    startCampaign,
    openEditor,
    openSend,
  } = ctx;
  return (
    <>
      {tab === "campaigns" ? (
        <Card className="flex min-h-[520px] gap-5 overflow-hidden p-0">
          <div className="border-e bg-muted/25 p-4">
            <SideNav />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <Badge variant={tab === "campaigns" ? "default" : "outline"}>
                  Campaigns ({campaignsQuery.data.total})
                </Badge>
                <Badge variant="outline" title={t("emails.foldersUnavailable")}>
                  {t("emails.foldersZero")}
                </Badge>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="sm" />}>
                  <PlusIcon className="size-4" /> {t("emails.createCampaign")}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => void startCampaign("campaign")}
                  >
                    <PlusIcon className="size-4" /> {t("common.blank")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setLibraryOpen(true)}>
                    <LayoutTemplateIcon className="size-4" />{" "}
                    {t("emails.emailMarketingTemplates")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setFromCampaignOpen(true)}>
                    <FileTextIcon className="size-4" />{" "}
                    {t("emails.yourTemplates")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void startCampaign("sequence")}
                  >
                    <SparklesIcon className="size-4" />{" "}
                    {t("emails.createSequence")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {campaigns.length === 0 ? (
              <Empty className="m-4 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MailIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("emails.noCampaignsTitle")}</EmptyTitle>
                  <EmptyDescription>
                    {t("emails.noCampaignsDescription")}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("common.title")}</TableHead>
                        <TableHead>{t("common.type")}</TableHead>
                        <TableHead>{t("common.lastUpdated")}</TableHead>
                        <TableHead>{t("emails.executionDate")}</TableHead>
                        <TableHead>{t("common.status")}</TableHead>
                        <TableHead className="w-10" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.map((campaign) => (
                        <TableRow key={campaign.id}>
                          <TableCell>
                            <button
                              type="button"
                              className="rounded-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                              onClick={() => openEditor(campaign, "design")}
                            >
                              {campaign.name}
                            </button>
                            <p className="text-xs text-muted-foreground">
                              {campaign.subject}
                            </p>
                          </TableCell>
                          <TableCell className="capitalize">
                            {campaign.kind}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {formatDate(campaign.updatedAt)}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {formatDate(
                              campaign.scheduledAt ?? campaign.sentAt,
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={statusVariant(campaign.status)}
                              className="capitalize"
                            >
                              {campaign.status}
                            </Badge>
                            {campaign.lastError ? (
                              <p
                                className="mt-1 max-w-52 truncate text-xs text-destructive"
                                title={campaign.lastError}
                              >
                                {campaign.lastError}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={t("common.actionsFor", {
                                      name: campaign.name,
                                    })}
                                  />
                                }
                              >
                                <EllipsisIcon className="size-4" />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onSelect={() =>
                                    openEditor(campaign, "design")
                                  }
                                >
                                  <PenLineIcon className="size-4" />{" "}
                                  {t("common.edit")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => openSend(campaign)}
                                >
                                  <SendIcon className="size-4" />{" "}
                                  {t("emails.sendOrSchedule")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={async () => {
                                    setError(null);
                                    try {
                                      await refreshStats.mutateAsync({
                                        id: campaign.id,
                                      });
                                      await refresh();
                                      toast.success(t("emails.statsRefreshed"));
                                    } catch (err) {
                                      setError(readableError(err));
                                    }
                                  }}
                                >
                                  <RefreshCwIcon className="size-4" />{" "}
                                  {t("emails.refreshStats")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onSelect={async () => {
                                    setError(null);
                                    try {
                                      await removeCampaign.mutateAsync({
                                        id: campaign.id,
                                      });
                                      await refresh();
                                      toast.success(
                                        t("emails.campaignDeleted"),
                                      );
                                    } catch (err) {
                                      setError(readableError(err));
                                    }
                                  }}
                                >
                                  <TrashIcon className="size-4" />{" "}
                                  {t("common.delete")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 text-sm">
                  <span className="text-muted-foreground">
                    {t("common.rowsPerPage")}
                  </span>
                  <Select
                    value={String(pageSize)}
                    items={[
                      { value: "10", label: "10" },
                      { value: "20", label: "20" },
                      { value: "50", label: "50" },
                    ]}
                    onValueChange={(value) =>
                      value && setPageSize(Number(value))
                    }
                  >
                    <SelectTrigger
                      className="w-16"
                      aria-label={t("common.rowsPerPageNoColon")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="20">20</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                    </SelectContent>
                  </Select>
                  <span className="text-muted-foreground">
                    0 of {campaignsQuery.data.total}
                  </span>
                  <Button variant="outline" size="sm" disabled>
                    <ChevronLeftIcon className="size-4" />{" "}
                    {t("common.previous")}
                  </Button>
                  <Button variant="outline" size="sm" disabled>
                    1
                  </Button>
                  <Button variant="outline" size="sm" disabled>
                    {t("common.next")} <ChevronRightIcon className="size-4" />
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>
      ) : null}
    </>
  );
}

export function EmailsTemplatesTab({
  ctx,
}: {
  ctx: ReturnType<typeof useEmailsScreen>;
}) {
  const {
    t,
    readableError,
    tab,
    setError,
    setFromCampaignOpen,
    setImportOpen,
    setImportHtml,
    setLibraryOpen,
    templatesQuery,
    refresh,
    removeTemplate,
    templates,
    startCampaign,
    openTemplateEditor,
  } = ctx;
  return (
    <>
      {tab === "templates" ? (
        <Card className="flex min-h-[520px] gap-5 overflow-hidden p-0">
          <div className="border-e bg-muted/25 p-4">
            <SideNav />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <Badge variant="default">
                  Templates ({templatesQuery.data.total})
                </Badge>
                <Badge variant="outline" title={t("emails.foldersUnavailable")}>
                  {t("emails.foldersZero")}
                </Badge>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button size="sm" data-template-new />}
                >
                  <PlusIcon className="size-4" /> {t("common.new")}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setFromCampaignOpen(true)}>
                    <FileTextIcon className="size-4" />{" "}
                    {t("emails.createTemplateFromCampaign")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setLibraryOpen(true)}>
                    <LayoutTemplateIcon className="size-4" />{" "}
                    {t("emails.emailMarketingTemplatesLower")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openTemplateEditor("new")}>
                    <PlusIcon className="size-4" /> {t("emails.blankTemplate")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      setImportHtml("");
                      setImportOpen(true);
                    }}
                  >
                    <SparklesIcon className="size-4" />{" "}
                    {t("emails.importWithAI")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {templates.length === 0 ? (
              <Empty className="m-4 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LayoutTemplateIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("emails.noTemplatesTitle")}</EmptyTitle>
                  <EmptyDescription>
                    {t("emails.noTemplatesDescription")}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("common.name")}</TableHead>
                      <TableHead>{t("common.subject")}</TableHead>
                      <TableHead>{t("common.lastUpdated")}</TableHead>
                      <TableHead className="w-32" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templates.map((template) => (
                      <TableRow
                        key={template.id}
                        data-template-row={template.id}
                      >
                        <TableCell className="font-medium">
                          {template.name}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {template.subject}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(template.updatedAt)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.editItem", {
                                name: template.name,
                              })}
                              data-template-focus
                              onClick={() => openTemplateEditor(template)}
                            >
                              <PenLineIcon className="size-4" />
                            </Button>
                            <EmailPreviewLink
                              iconOnly
                              href={`/api/marketing/email-preview/${encodeURIComponent(template.id)}`}
                              label={t("emails.builder.previewNewTabAria", {
                                name: template.name,
                              })}
                            />
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("emails.editTemplateAria", {
                                name: template.name,
                              })}
                              onClick={() =>
                                void startCampaign("campaign", template)
                              }
                            >
                              <MailIcon className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.deleteItem", {
                                name: template.name,
                              })}
                              className="text-destructive"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    t("emails.confirmDeleteTemplate", {
                                      name: template.name,
                                    }),
                                  )
                                )
                                  return;
                                setError(null);
                                const at = templates.indexOf(template);
                                const neighbour =
                                  templates[at + 1] ?? templates[at - 1];
                                try {
                                  await removeTemplate.mutateAsync({
                                    id: template.id,
                                  });
                                  await refresh();
                                  toast.success(t("emails.templateDeleted"));
                                  // The deleted row held focus: hand it on.
                                  requestAnimationFrame(() =>
                                    (neighbour
                                      ? document.querySelector<HTMLElement>(
                                          `[data-template-row="${CSS.escape(neighbour.id)}"] [data-template-focus]`,
                                        )
                                      : document.querySelector<HTMLElement>(
                                          "[data-template-new]",
                                        )
                                    )?.focus(),
                                  );
                                } catch (err) {
                                  setError(readableError(err));
                                }
                              }}
                            >
                              <TrashIcon className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </Card>
      ) : null}
    </>
  );
}
