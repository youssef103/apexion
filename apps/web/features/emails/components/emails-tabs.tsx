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
  Input,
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
  ChartColumnIcon,
  EllipsisIcon,
  FlaskConicalIcon,
  FolderInputIcon,
  RepeatIcon,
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
import { EmailFolderBar } from "./email-folders";
import { cn } from "@/lib/utils";
import {
  ManageFieldsButton,
  useTableColumns,
} from "@/components/ui/table-kit";
import {
  EmailRange,
  CHART_COLORS,
  formatDate,
  statusVariant,
  SideNav,
  EngagementBar,
  PagerFooter,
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
    page,
    setPage,
    searchInput,
    setSearchInput,
    kindFilter,
    setKindFilter,
    statusFilter,
    setStatusFilter,
    campaignsPage,
    setReportFor,
    setError,
    setFromCampaignOpen,
    setLibraryOpen,
    refresh,
    removeCampaign,
    refreshStats,
    campaigns,
    startCampaign,
    openEditor,
    openSend,
    campaignFolder,
    setCampaignFolder,
    setMoveTarget,
    setAbTestFor,
    setResendFor,
  } = ctx;
  const cols = useTableColumns("email-campaigns", [
    { id: "title", label: t("common.title"), locked: true },
    { id: "type", label: t("common.type") },
    { id: "lastUpdated", label: t("common.lastUpdated") },
    { id: "executionDate", label: t("emails.executionDate") },
    { id: "status", label: t("common.status") },
    { id: "actions", label: t("common.rowActions"), locked: true },
  ]);
  return (
    <>
      {tab === "campaigns" ? (
        <Card className="flex min-h-[520px] gap-5 overflow-hidden p-0">
          <div className="border-e bg-muted/25 p-4">
            <SideNav value={kindFilter} onChange={setKindFilter} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <Badge variant={tab === "campaigns" ? "default" : "outline"}>
                  {t("emails.campaignsBadge", { count: campaignsPage.total })}
                </Badge>
                <EmailFolderBar
                  scope="campaign"
                  value={campaignFolder}
                  onChange={setCampaignFolder}
                />
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={t("emails.searchCampaigns")}
                  aria-label={t("emails.searchCampaigns")}
                  className="h-8 w-48"
                />
                <Select
                  value={statusFilter === "" ? "all" : statusFilter}
                  items={[
                    { value: "all", label: t("emails.allStatuses") },
                    { value: "draft", label: t("emails.status.draft") },
                    { value: "scheduled", label: t("emails.status.scheduled") },
                    { value: "sending", label: t("emails.status.sending") },
                    { value: "sent", label: t("emails.status.sent") },
                    { value: "failed", label: t("emails.status.failed") },
                  ]}
                  onValueChange={(value) =>
                    value &&
                    setStatusFilter(
                      value === "all"
                        ? ""
                        : (value as typeof statusFilter),
                    )
                  }
                >
                  <SelectTrigger
                    className="h-8 w-36"
                    aria-label={t("common.status")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("emails.allStatuses")}</SelectItem>
                    <SelectItem value="draft">{t("emails.status.draft")}</SelectItem>
                    <SelectItem value="scheduled">{t("emails.status.scheduled")}</SelectItem>
                    <SelectItem value="sending">{t("emails.status.sending")}</SelectItem>
                    <SelectItem value="sent">{t("emails.status.sent")}</SelectItem>
                    <SelectItem value="failed">{t("emails.status.failed")}</SelectItem>
                  </SelectContent>
                </Select>
                <ManageFieldsButton manager={cols.managerProps} />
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
                  <EmptyTitle>
                    {searchInput || kindFilter || statusFilter || campaignFolder
                      ? t("emails.noMatchingCampaigns")
                      : t("emails.noCampaignsTitle")}
                  </EmptyTitle>
                  <EmptyDescription>
                    {searchInput || kindFilter || statusFilter || campaignFolder
                      ? t("emails.noMatchingCampaignsDescription")
                      : t("emails.noCampaignsDescription")}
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
                        {cols.isVisible("type") && (
                          <TableHead>{t("common.type")}</TableHead>
                        )}
                        {cols.isVisible("lastUpdated") && (
                          <TableHead>{t("common.lastUpdated")}</TableHead>
                        )}
                        {cols.isVisible("executionDate") && (
                          <TableHead>{t("emails.executionDate")}</TableHead>
                        )}
                        {cols.isVisible("status") && (
                          <TableHead>{t("common.status")}</TableHead>
                        )}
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
                          {cols.isVisible("type") && (
                            <TableCell className="capitalize">
                              {t(`emails.kind.${campaign.kind}`)}
                            </TableCell>
                          )}
                          {cols.isVisible("lastUpdated") && (
                            <TableCell className="text-sm text-muted-foreground">
                              {formatDate(campaign.updatedAt)}
                            </TableCell>
                          )}
                          {cols.isVisible("executionDate") && (
                            <TableCell className="text-sm text-muted-foreground">
                              {formatDate(
                                campaign.scheduledAt ?? campaign.sentAt,
                              )}
                            </TableCell>
                          )}
                          {cols.isVisible("status") && (
                            <TableCell>
                              <Badge
                                variant={statusVariant(campaign.status)}
                                className="capitalize"
                              >
                                {t(`emails.status.${campaign.status}`)}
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
                          )}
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
                                  onSelect={() => setReportFor(campaign.id)}
                                >
                                  <ChartColumnIcon className="size-4" />{" "}
                                  {t("emails.viewReport")}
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
                                  onSelect={() =>
                                    setMoveTarget({
                                      scope: "campaign",
                                      ids: [campaign.id],
                                      folderId: campaign.folderId,
                                    })
                                  }
                                >
                                  <FolderInputIcon className="size-4" />{" "}
                                  {t("emails.folders.moveAction")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => setAbTestFor(campaign)}
                                >
                                  <FlaskConicalIcon className="size-4" />{" "}
                                  {t("emails.abTest.action")}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => setResendFor(campaign)}
                                >
                                  <RepeatIcon className="size-4" />{" "}
                                  {t("emails.resend.action")}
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
                <PagerFooter
                  page={page}
                  pageSize={pageSize}
                  total={campaignsPage.total}
                  onPage={setPage}
                  onPageSize={setPageSize}
                />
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
    templatesPage,
    templatePage,
    setTemplatePage,
    pageSize,
    setPageSize,
    refresh,
    removeTemplate,
    templates,
    startCampaign,
    openTemplateEditor,
    templateFolder,
    setTemplateFolder,
    setMoveTarget,
  } = ctx;
  const cols = useTableColumns("email-templates", [
    { id: "name", label: t("common.name"), locked: true },
    { id: "subject", label: t("common.subject") },
    { id: "lastUpdated", label: t("common.lastUpdated") },
    { id: "actions", label: t("common.rowActions"), locked: true },
  ]);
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
                  {t("emails.templatesBadge", { count: templatesPage.total })}
                </Badge>
                <EmailFolderBar
                  scope="template"
                  value={templateFolder}
                  onChange={setTemplateFolder}
                />
                <ManageFieldsButton manager={cols.managerProps} />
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
                      {cols.isVisible("subject") && (
                        <TableHead>{t("common.subject")}</TableHead>
                      )}
                      {cols.isVisible("lastUpdated") && (
                        <TableHead>{t("common.lastUpdated")}</TableHead>
                      )}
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
                        {cols.isVisible("subject") && (
                          <TableCell className="text-sm text-muted-foreground">
                            {template.subject}
                          </TableCell>
                        )}
                        {cols.isVisible("lastUpdated") && (
                          <TableCell className="text-sm text-muted-foreground">
                            {formatDate(template.updatedAt)}
                          </TableCell>
                        )}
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
                              aria-label={t("emails.folders.moveNamed", {
                                name: template.name,
                              })}
                              onClick={() =>
                                setMoveTarget({
                                  scope: "template",
                                  ids: [template.id],
                                  folderId: template.folderId,
                                })
                              }
                            >
                              <FolderInputIcon className="size-4" />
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
            <PagerFooter
              page={templatePage}
              pageSize={pageSize}
              total={templatesPage.total}
              onPage={setTemplatePage}
              onPageSize={setPageSize}
            />
          </div>
        </Card>
      ) : null}
    </>
  );
}
