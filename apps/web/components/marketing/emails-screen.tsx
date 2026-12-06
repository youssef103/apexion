"use client";

import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import type {
  MarketingEmailCampaign,
  MarketingEmailProvider,
  MarketingEmailTemplate,
} from "@systemcraft/shared";
import {
  GENERIC_MERGE_CONTACT,
  decodeEmailTemplateDocument,
  encodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  resolveMergeTokensInHtml,
  type EmailTemplateDocument,
} from "@systemcraft/shared";
import {
  ChartColumnIncreasingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CodeIcon,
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
  TypeIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { MergeInput } from "../merge-fields";
import { EmailBlockEditor } from "./email-block-editor";
import { EmailPreview } from "./email-preview";
import { EmailPreviewLink } from "./email-preview-link";
import { describeTestSend } from "./email-test-send-result";
import { cn } from "@/lib/utils";

type EmailTab = "statistics" | "campaigns" | "templates";
type EditorKind = "design" | "code" | "plain";
type AudienceKind =
  "contacts" | "smartList" | "tags" | "segments" | "buildSegments";
type SendTab = "now" | "schedule" | "batch" | "rss" | "smart";
type EmailRange = "7d" | "30d" | "90d";

const PROVIDER_LABELS: Record<MarketingEmailProvider, string> = {
  loops: "Loops",
  brevo: "Brevo",
  customerio: "Customer.io",
  mailchimp: "Mailchimp",
};

const CHART_COLORS = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
];

function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string =>
    error instanceof Error && error.message
      ? error.message
      : t("common.somethingWrong");
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function statusVariant(
  status: MarketingEmailCampaign["status"],
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "sent":
      return "default";
    case "sending":
    case "scheduled":
      return "secondary";
    case "failed":
      return "destructive";
    case "draft":
      return "outline";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function snapshotTemplate(
  fields: { name: string; subject: string; html: string; text: string },
  doc: EmailTemplateDocument | null,
): string {
  return JSON.stringify({ fields, doc });
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p
      className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
      role="alert"
    >
      <CircleAlertIcon className="size-4 shrink-0" /> {message}
    </p>
  );
}

function SideNav() {
  const t = useTranslations("marketing");
  const items = [
    t("common.email"),
    t("emails.sideWorkflow"),
    t("emails.sideBulkAction"),
    t("emails.sideSequences"),
  ];
  return (
    <nav aria-label={t("emails.navAria")} className="w-40 shrink-0">
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item}>
            <span
              aria-current={item === items[0] ? "page" : undefined}
              aria-disabled={item !== items[0] ? true : undefined}
              title={
                item === items[0]
                  ? undefined
                  : t("emails.notAvailableYet", { item })
              }
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-2 text-sm",
                item === items[0]
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground opacity-70",
              )}
            >
              {item === items[0] ? (
                <MailIcon className="size-4" />
              ) : (
                <FileTextIcon className="size-4" />
              )}
              {item}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function EngagementBar({
  label,
  value,
  percent,
}: {
  label: string;
  value: string;
  percent: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="grid grid-cols-[5.5rem_1fr_4rem] items-center gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="h-3 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-end text-sm font-medium tabular-nums">{value}</span>
    </div>
  );
}

export function EmailsScreen() {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const audienceItems = [
    { value: "contacts" as const, label: t("emails.contacts") },
    { value: "smartList" as const, label: t("emails.smartList") },
    { value: "tags" as const, label: t("emails.tags") },
    { value: "segments" as const, label: t("emails.prebuiltSegments") },
    { value: "buildSegments" as const, label: t("emails.buildSegments") },
  ];
  const sendTabs = [
    { value: "now" as const, label: t("emails.sendNow") },
    { value: "schedule" as const, label: t("common.schedule") },
    { value: "batch" as const, label: t("emails.batchSchedule") },
    { value: "rss" as const, label: t("emails.rssSchedule") },
    { value: "smart" as const, label: t("emails.smartSend") },
  ];
  const [tab, setTab] = useState<EmailTab>("statistics");
  const [range, setRange] = useState<EmailRange>("7d");
  const [pageSize, setPageSize] = useState(20);
  const [error, setError] = useState<string | null>(null);

  const [editorChoice, setEditorChoice] =
    useState<MarketingEmailCampaign | null>(null);
  const [editing, setEditing] = useState<{
    campaign: MarketingEmailCampaign;
    editor: EditorKind;
  } | null>(null);
  const [editingFields, setEditingFields] = useState({
    name: "",
    subject: "",
    html: "",
    text: "",
  });
  const [sendFor, setSendFor] = useState<MarketingEmailCampaign | null>(null);
  const [sendTab, setSendTab] = useState<SendTab>("now");
  const [provider, setProvider] = useState<MarketingEmailProvider | "">("");
  const [providerDialogOpen, setProviderDialogOpen] = useState(false);
  const [providerChoice, setProviderChoice] =
    useState<MarketingEmailProvider>("loops");
  const [providerKey, setProviderKey] = useState("");
  const [audienceKind, setAudienceKind] = useState<AudienceKind>("contacts");
  const [contactIds, setContactIds] = useState<string[]>([]);
  const [listOrSegmentId, setListOrSegmentId] = useState("");
  const [scheduleAt, setScheduleAt] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [templateEditor, setTemplateEditor] = useState<
    MarketingEmailTemplate | "new" | null
  >(null);
  const [templateFields, setTemplateFields] = useState({
    name: "",
    subject: "",
    html: "",
    text: "",
  });
  // null means a legacy HTML-only template that the designer cannot represent.
  const [templateDoc, setTemplateDoc] = useState<EmailTemplateDocument | null>(
    null,
  );
  // Serialised state at the moment the template dialog opened; used to detect
  // unsaved edits before the dialog closes.
  const [templateSnapshot, setTemplateSnapshot] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [fromCampaignOpen, setFromCampaignOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importHtml, setImportHtml] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState(
    t("common.allTemplates"),
  );
  const [librarySearch, setLibrarySearch] = useState("");

  const statisticsQuery = useSuspenseQuery(
    orpc.marketing.emails.statistics.queryOptions({ input: { range } }),
  );
  const campaignsQuery = useSuspenseQuery(
    orpc.marketing.emails.campaigns.list.queryOptions({
      input: { page: 1, pageSize },
    }),
  );
  const templatesQuery = useSuspenseQuery(
    orpc.marketing.emails.templates.list.queryOptions({
      input: { page: 1, pageSize },
    }),
  );
  const providersQuery = useQuery(
    orpc.marketing.emailProviders.queryOptions({ input: {} }),
  );
  const contactsQuery = useQuery({
    ...orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, sort: null, page: 1, pageSize: 100 },
    }),
    enabled: sendFor !== null && audienceKind === "contacts",
  });
  const smartListsQuery = useQuery({
    ...orpc.crm.listSmartLists.queryOptions(),
    enabled: sendFor !== null && audienceKind === "smartList",
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: orpc.marketing.key() });
  };

  const connectProvider = useMutation({
    mutationFn: async () => {
      const [err] = await safe(
        client.marketing.connectEmailProvider({
          provider: providerChoice,
          apiKey: providerKey,
        }),
      );
      if (err) throw err;
    },
    onSuccess: async () => {
      setProviderDialogOpen(false);
      setProviderKey("");
      await refresh();
    },
    onError: (err) => setError(readableError(err)),
  });

  const createCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.campaigns.create>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.create(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const updateCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.campaigns.update>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.update(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const removeCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.campaigns.remove>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.remove(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const sendCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.campaigns.send>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.send(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const refreshStats = useMutation({
    mutationFn: async (
      input: Parameters<
        typeof client.marketing.emails.campaigns.refreshStats
      >[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.refreshStats(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const createTemplate = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.templates.create>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.templates.create(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const updateTemplate = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.templates.update>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.templates.update(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const removeTemplate = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.templates.remove>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.templates.remove(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

  const campaigns = campaignsQuery.data.items;
  const templates = templatesQuery.data.items;
  const stats = statisticsQuery.data;
  const providers = providersQuery.data ?? [];

  async function startCampaign(
    kind: MarketingEmailCampaign["kind"],
    source?: MarketingEmailTemplate,
  ) {
    setError(null);
    try {
      const campaign = await createCampaign.mutateAsync({
        name: source
          ? t("emails.campaignFromTemplate", { name: source.name })
          : kind === "sequence"
            ? t("emails.newSequence")
            : t("emails.newCampaign"),
        subject: source?.subject ?? t("emails.yourSubjectLine"),
        html: source?.html ?? "",
        text: source?.text ?? null,
        previewText: null,
        senderName: null,
        senderEmail: null,
        kind,
      });
      await refresh();
      setEditorChoice(campaign);
    } catch (err) {
      setError(readableError(err));
    }
  }

  function openEditor(campaign: MarketingEmailCampaign, editor: EditorKind) {
    setEditingFields({
      name: campaign.name,
      subject: campaign.subject,
      html: campaign.html,
      text: campaign.text ?? "",
    });
    setEditing({ campaign, editor });
    setEditorChoice(null);
  }

  async function saveEditor() {
    if (!editing) return;
    setError(null);
    try {
      await updateCampaign.mutateAsync({
        id: editing.campaign.id,
        name: editingFields.name,
        subject: editingFields.subject,
        html: editingFields.html,
        text: editingFields.text.trim() ? editingFields.text : null,
      });
      await refresh();
      setEditing(null);
      toast.success(t("emails.campaignSaved"));
    } catch (err) {
      setError(readableError(err));
    }
  }

  function openSend(campaign: MarketingEmailCampaign) {
    setError(null);
    setSendFor(campaign);
    setSendTab("now");
    setProvider(providers[0] ?? "");
    setAudienceKind("contacts");
    setContactIds([]);
    setListOrSegmentId("");
    setScheduleAt("");
    setReviewing(false);
  }

  const audienceReady =
    audienceKind === "contacts"
      ? contactIds.length > 0
      : listOrSegmentId.trim().length > 0;
  const sendSupported = sendTab === "now" || sendTab === "schedule";
  const canSend = Boolean(
    sendFor && provider && sendSupported && audienceReady,
  );

  /** Throws on any non-delivery so the test box shows its failed state. */
  async function sendTestEmail(
    address: string,
    options?: { sampleContactId?: string },
  ) {
    const testProvider = provider || providers[0];
    if (!testProvider) {
      toast.error(t("emails.builder.testSendNoProvider"));
      throw new Error("no provider");
    }
    const html = templateDoc
      ? renderEmailTemplateBlocks(templateDoc)
      : templateFields.html;
    const [err, result] = await safe(
      client.marketing.emails.sendTest({
        provider: testProvider,
        to: address,
        subject: templateFields.subject.trim() || t("emails.yourSubjectLine"),
        html,
        text: templateFields.text.trim() ? templateFields.text : null,
        sampleContactId: options?.sampleContactId,
      }),
    );
    if (err) {
      toast.error(t("emails.builder.testSendProviderFailed"));
      throw err;
    }
    const outcome = describeTestSend(result);
    if (!outcome.ok) {
      toast.error(t(outcome.key, outcome.values));
      throw new Error(outcome.key);
    }
  }

  async function confirmSend() {
    if (!sendFor || !provider || !canSend) return;
    setError(null);
    try {
      await updateCampaign.mutateAsync({
        id: sendFor.id,
        subject: sendFor.subject,
        senderName: sendFor.senderName,
        senderEmail: sendFor.senderEmail,
        previewText: sendFor.previewText,
      });
      if (sendTab === "schedule" && !scheduleAt) {
        setError(t("emails.chooseScheduleTime"));
        return;
      }
      const result = await sendCampaign.mutateAsync({
        id: sendFor.id,
        mode: sendTab === "schedule" ? "schedule" : "now",
        scheduledAt:
          sendTab === "schedule"
            ? new Date(scheduleAt).toISOString()
            : undefined,
        provider,
        audience:
          audienceKind === "contacts"
            ? { contactIds, listOrSegmentId: undefined }
            : { contactIds: [], listOrSegmentId: listOrSegmentId.trim() },
      });
      await refresh();
      if (result.lastError) {
        setError(result.lastError);
        toast.error(t("emails.notSent"));
      } else {
        setSendFor(null);
        toast.success(
          result.status === "scheduled"
            ? t("emails.campaignScheduled")
            : t("emails.campaignSent"),
        );
      }
    } catch (err) {
      setError(readableError(err));
    }
  }

  function openTemplateEditor(template: MarketingEmailTemplate | "new") {
    const html = template === "new" ? "" : template.html;
    const document =
      template === "new" ? null : decodeEmailTemplateDocument(html);
    const nextDoc: EmailTemplateDocument | null =
      template === "new" ? { version: 1, blocks: [] } : document;
    const nextFields =
      template === "new"
        ? { name: "", subject: "", html: "", text: "" }
        : {
            name: template.name,
            subject: template.subject,
            html,
            text: template.text ?? "",
          };
    setTemplateDoc(nextDoc);
    setTemplateFields(nextFields);
    setTemplateSnapshot(snapshotTemplate(nextFields, nextDoc));
    setTemplateEditor(template);
  }

  const templateDirty =
    templateEditor !== null &&
    snapshotTemplate(templateFields, templateDoc) !== templateSnapshot;

  /** Closes the template dialog, asking first when there are unsaved edits. */
  function requestCloseTemplate() {
    if (templateDirty) setDiscardOpen(true);
    else setTemplateEditor(null);
  }

  async function saveTemplate() {
    if (!templateEditor) return;
    setError(null);
    try {
      const html =
        templateDoc !== null
          ? encodeEmailTemplateDocument(
              renderEmailTemplateBlocks(templateDoc),
              templateDoc,
            )
          : templateFields.html;
      if (templateEditor === "new") {
        await createTemplate.mutateAsync({
          name: templateFields.name,
          subject: templateFields.subject,
          html,
          text: templateFields.text.trim() ? templateFields.text : null,
        });
      } else {
        await updateTemplate.mutateAsync({
          id: templateEditor.id,
          name: templateFields.name,
          subject: templateFields.subject,
          html,
          text: templateFields.text.trim() ? templateFields.text : null,
        });
      }
      await refresh();
      setTemplateEditor(null);
      toast.success(t("emails.templateSaved"));
    } catch (err) {
      setError(readableError(err));
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("emails.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("emails.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as EmailTab)}
          >
            <TabsList variant="line">
              <TabsTrigger value="statistics">
                {t("emails.tabStatistics")}
              </TabsTrigger>
              <TabsTrigger value="campaigns">
                {t("emails.tabCampaigns")}
              </TabsTrigger>
              <TabsTrigger value="templates">
                {t("emails.tabTemplates")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setProviderDialogOpen(true)}
          >
            {t("emails.connectProvider")}
          </Button>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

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

      <Dialog
        open={editorChoice !== null}
        onOpenChange={(open) => !open && setEditorChoice(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("emails.editorChoiceTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.editorChoiceDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                kind: "design" as const,
                title: t("emails.designEditor"),
                description: t("emails.designEditorDescription"),
                icon: PenLineIcon,
              },
              {
                kind: "code" as const,
                title: t("emails.codeEditor"),
                description: t("emails.codeEditorDescription"),
                icon: CodeIcon,
              },
              {
                kind: "plain" as const,
                title: t("emails.plainEditor"),
                description: t("emails.plainEditorDescription"),
                icon: TypeIcon,
              },
            ].map((option) => (
              <div
                key={option.kind}
                className="flex flex-col items-center gap-3 rounded-xl border p-5 text-center"
              >
                <option.icon className="size-7 text-muted-foreground" />
                <div>
                  <p className="text-sm font-semibold">{option.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {option.description}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    editorChoice && openEditor(editorChoice, option.kind)
                  }
                >
                  {t("common.select")}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("emails.editCampaign")}</DialogTitle>
            <DialogDescription>
              {editing?.editor === "design"
                ? t("emails.editDesignDescription")
                : editing?.editor === "code"
                  ? t("emails.editCodeDescription")
                  : t("emails.editPlainDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{t("common.title")}</FieldLabel>
              <Input
                value={editingFields.name}
                onChange={(event) =>
                  setEditingFields({
                    ...editingFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.subjectLine")}</FieldLabel>
              <MergeInput
                value={editingFields.subject}
                maxLength={300}
                onValueChange={(subject) =>
                  setEditingFields({ ...editingFields, subject })
                }
              />
            </Field>
            {editing?.editor !== "plain" ? (
              <Field>
                <FieldLabel>{t("common.html")}</FieldLabel>
                <Textarea
                  rows={8}
                  value={editingFields.html}
                  onChange={(event) =>
                    setEditingFields({
                      ...editingFields,
                      html: event.target.value,
                    })
                  }
                />
              </Field>
            ) : null}
            {editing?.editor !== "code" ? (
              <Field>
                <FieldLabel>{t("common.plainText")}</FieldLabel>
                <Textarea
                  rows={5}
                  value={editingFields.text}
                  onChange={(event) =>
                    setEditingFields({
                      ...editingFields,
                      text: event.target.value,
                    })
                  }
                />
              </Field>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !editingFields.name.trim() ||
                !editingFields.subject.trim() ||
                updateCampaign.isPending
              }
              onClick={() => void saveEditor()}
            >
              {t("emails.saveCampaign")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={sendFor !== null}
        onOpenChange={(open) => !open && setSendFor(null)}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              {sendFor?.name ?? t("emails.sendCampaign")}
            </DialogTitle>
            <DialogDescription>{t("emails.sendDescription")}</DialogDescription>
          </DialogHeader>
          {error ? <ErrorNote message={error} /> : null}
          <Tabs
            value={sendTab}
            onValueChange={(value) => {
              setSendTab(value as SendTab);
              setReviewing(false);
            }}
          >
            <TabsList variant="line" className="flex-wrap">
              {sendTabs.map((item) => (
                <TabsTrigger key={item.value} value={item.value}>
                  {item.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {sendSupported ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
              <div className="flex flex-col gap-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>{t("emails.senderName")}</FieldLabel>
                    <Input
                      placeholder={t("emails.senderNameExample")}
                      value={sendFor?.senderName ?? ""}
                      onChange={(event) =>
                        sendFor &&
                        setSendFor({
                          ...sendFor,
                          senderName: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.senderEmail")}</FieldLabel>
                    <Input
                      type="email"
                      placeholder={t("emails.senderEmailExample")}
                      value={sendFor?.senderEmail ?? ""}
                      onChange={(event) =>
                        sendFor &&
                        setSendFor({
                          ...sendFor,
                          senderEmail: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.subjectLine")}</FieldLabel>
                    <MergeInput
                      value={sendFor?.subject ?? ""}
                      maxLength={300}
                      onValueChange={(subject) =>
                        sendFor && setSendFor({ ...sendFor, subject })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t("emails.previewText")}</FieldLabel>
                    <MergeInput
                      placeholder={t("emails.previewTextHint")}
                      value={sendFor?.previewText ?? ""}
                      maxLength={300}
                      onValueChange={(previewText) =>
                        sendFor && setSendFor({ ...sendFor, previewText })
                      }
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>{t("emails.emailProvider")}</FieldLabel>
                  {providersQuery.isLoading ? (
                    <Skeleton className="h-9 w-full" />
                  ) : providersQuery.isError ? (
                    <ErrorNote message={readableError(providersQuery.error)} />
                  ) : providers.length === 0 ? (
                    <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                      {t("emails.noProvider")}
                    </p>
                  ) : (
                    <Select
                      value={provider}
                      items={providers.map((value) => ({
                        value,
                        label: PROVIDER_LABELS[value],
                      }))}
                      onValueChange={(value) =>
                        value && setProvider(value as MarketingEmailProvider)
                      }
                    >
                      <SelectTrigger
                        className="w-full"
                        aria-label={t("emails.emailProvider")}
                      >
                        <SelectValue placeholder={t("emails.selectProvider")} />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.map((value) => (
                          <SelectItem key={value} value={value}>
                            {PROVIDER_LABELS[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>

                {sendTab === "schedule" ? (
                  <Field>
                    <FieldLabel>{t("emails.scheduleTime")}</FieldLabel>
                    <Input
                      type="datetime-local"
                      value={scheduleAt}
                      onChange={(event) => setScheduleAt(event.target.value)}
                    />
                  </Field>
                ) : null}

                <div className="flex flex-col gap-3 rounded-xl border p-4">
                  <div>
                    <p className="text-sm font-medium">
                      {t("emails.recipient")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("emails.recipientHint")}
                    </p>
                  </div>
                  <RadioGroup
                    value={audienceKind}
                    onValueChange={(value) =>
                      value && setAudienceKind(value as AudienceKind)
                    }
                    className="flex flex-wrap gap-x-5 gap-y-2"
                  >
                    {audienceItems.map((item) => (
                      <label
                        key={item.value}
                        className="flex cursor-pointer items-center gap-2 text-sm"
                      >
                        <RadioGroupItem value={item.value} />
                        {item.label}
                      </label>
                    ))}
                  </RadioGroup>

                  {audienceKind === "contacts" ? (
                    <div className="max-h-44 overflow-y-auto rounded-lg border">
                      {contactsQuery.isLoading ? (
                        <div className="flex flex-col gap-2 p-3">
                          <Skeleton className="h-5 w-full" />
                          <Skeleton className="h-5 w-full" />
                          <Skeleton className="h-5 w-2/3" />
                        </div>
                      ) : contactsQuery.isError ? (
                        <p className="p-3 text-sm text-destructive">
                          {readableError(contactsQuery.error)}
                        </p>
                      ) : !contactsQuery.data?.contacts.length ? (
                        <p className="p-3 text-sm text-muted-foreground">
                          {t("emails.noContacts")}
                        </p>
                      ) : (
                        contactsQuery.data.contacts.map((contact) => (
                          <label
                            key={contact.id}
                            className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-sm last:border-b-0"
                          >
                            <Checkbox
                              checked={contactIds.includes(contact.id)}
                              onCheckedChange={(checked) =>
                                setContactIds((current) =>
                                  checked
                                    ? [...current, contact.id]
                                    : current.filter((id) => id !== contact.id),
                                )
                              }
                            />
                            {contact.name}
                          </label>
                        ))
                      )}
                    </div>
                  ) : audienceKind === "smartList" ? (
                    smartListsQuery.isLoading ? (
                      <Skeleton className="h-9 w-full" />
                    ) : smartListsQuery.data?.smartLists.length ? (
                      <Select
                        value={listOrSegmentId}
                        onValueChange={(value) =>
                          setListOrSegmentId(value ?? "")
                        }
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label={t("emails.smartList")}
                        >
                          <SelectValue
                            placeholder={t("emails.selectSmartList")}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {smartListsQuery.data.smartLists.map((list) => (
                            <SelectItem key={list.id} value={list.id}>
                              {list.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t("emails.noSmartLists")}
                      </p>
                    )
                  ) : (
                    <Field>
                      <FieldLabel>
                        {
                          audienceItems.find(
                            (item) => item.value === audienceKind,
                          )?.label
                        }{" "}
                        id
                      </FieldLabel>
                      <Input
                        value={listOrSegmentId}
                        onChange={(event) =>
                          setListOrSegmentId(event.target.value)
                        }
                        placeholder={t("emails.enterId")}
                      />
                      <p className="text-xs text-muted-foreground">
                        Enter the id of the{" "}
                        {audienceItems
                          .find((item) => item.value === audienceKind)
                          ?.label.toLowerCase()}{" "}
                        to send to.
                      </p>
                    </Field>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    {t("emails.preview")}
                  </h4>
                  {sendFor ? (
                    <EmailPreviewLink
                      getHtml={() =>
                        resolveMergeTokensInHtml(sendFor.html, {
                          contact: GENERIC_MERGE_CONTACT,
                        })
                      }
                    />
                  ) : null}
                </div>
                <div className="rounded-lg border bg-background p-4">
                  <p className="text-sm font-medium">
                    {sendFor?.subject || t("emails.yourSubjectLine")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {sendFor?.previewText || t("emails.previewTextPlaceholder")}
                  </p>
                  <div className="mt-4 space-y-2">
                    <div className="h-2 rounded bg-muted" />
                    <div className="h-2 rounded bg-muted" />
                    <div className="h-2 w-2/3 rounded bg-muted" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {sendTab === "schedule"
                    ? t("emails.scheduleNote")
                    : t("emails.sendNote")}
                </p>
              </div>
            </div>
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ChartColumnIncreasingIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {sendTabs.find((item) => item.value === sendTab)?.label}{" "}
                  isn&apos;t available
                </EmptyTitle>
                <EmptyDescription>
                  {t("emails.notAvailableDescription")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}

          {reviewing ? (
            <div className="rounded-xl border bg-muted/40 p-4 text-sm">
              <p className="font-medium">{t("emails.reviewSend")}</p>
              <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                <li>
                  Campaign:{" "}
                  <span className="text-foreground">{sendFor?.name}</span>
                </li>
                <li>
                  Provider:{" "}
                  <span className="text-foreground">
                    {provider ? PROVIDER_LABELS[provider] : "—"}
                  </span>
                </li>
                <li>
                  Timing:{" "}
                  <span className="text-foreground">
                    {sendTab === "schedule"
                      ? scheduleAt
                        ? new Date(scheduleAt).toLocaleString()
                        : t("emails.notSet")
                      : t("emails.sendNow")}
                  </span>
                </li>
                <li>
                  Recipients:{" "}
                  <span className="text-foreground">
                    {audienceKind === "contacts"
                      ? t("emails.contactsCount", { count: contactIds.length })
                      : listOrSegmentId || "—"}
                  </span>
                </li>
              </ul>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSendFor(null)}>
              {t("common.cancel")}
            </Button>
            {reviewing ? (
              <>
                <Button variant="outline" onClick={() => setReviewing(false)}>
                  {t("common.back")}
                </Button>
                <Button
                  disabled={sendCampaign.isPending || updateCampaign.isPending}
                  onClick={() => void confirmSend()}
                >
                  {sendCampaign.isPending || updateCampaign.isPending ? (
                    <RefreshCwIcon className="size-4 animate-spin" />
                  ) : (
                    <SendIcon className="size-4" />
                  )}
                  {sendTab === "schedule"
                    ? t("emails.scheduleCampaign")
                    : t("emails.sendNow")}
                </Button>
              </>
            ) : (
              <Button disabled={!canSend} onClick={() => setReviewing(true)}>
                {t("emails.reviewAndSend")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={templateEditor !== null}
        onOpenChange={(open) => !open && requestCloseTemplate()}
      >
        <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
          <DialogHeader className="border-b px-4 py-3 pe-12">
            <DialogTitle>
              {templateEditor === "new"
                ? t("emails.newTemplate")
                : t("emails.editTemplate")}
            </DialogTitle>
            <DialogDescription>
              {t("emails.templateDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            {error ? <ErrorNote message={error} /> : null}
            <Field>
              <FieldLabel>{t("common.name")}</FieldLabel>
              <Input
                value={templateFields.name}
                onChange={(event) =>
                  setTemplateFields({
                    ...templateFields,
                    name: event.target.value,
                  })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.subject")}</FieldLabel>
              <MergeInput
                value={templateFields.subject}
                maxLength={300}
                onValueChange={(subject) =>
                  setTemplateFields({ ...templateFields, subject })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("emails.design")}</FieldLabel>
              {templateDoc ? (
                <EmailBlockEditor
                  value={templateDoc}
                  onChange={setTemplateDoc}
                  workspaceTemplates={templates}
                  plainText={templateFields.text}
                  subject={templateFields.subject}
                  onPlainTextChange={(text) =>
                    setTemplateFields((fields) => ({ ...fields, text }))
                  }
                  onSubjectSuggestion={(subject) =>
                    setTemplateFields((fields) =>
                      fields.subject.trim() ? fields : { ...fields, subject },
                    )
                  }
                  onSendTest={sendTestEmail}
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="flex min-w-0 flex-col items-start gap-3 rounded-xl border bg-muted/30 p-4">
                    <p className="text-sm font-medium">
                      {t("emails.builder.htmlOnlyTitle")}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t("emails.builder.htmlOnlyBody")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConvertOpen(true)}
                    >
                      {t("emails.builder.convertToBlocks")}
                    </Button>
                  </div>
                  <div className="min-w-0">
                    <EmailPreview html={templateFields.html} />
                  </div>
                </div>
              )}
            </Field>
            <Field>
              <FieldLabel>{t("common.html")}</FieldLabel>
              <Textarea
                rows={5}
                value={
                  templateDoc
                    ? renderEmailTemplateBlocks(templateDoc)
                    : templateFields.html
                }
                readOnly
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.plainText")}</FieldLabel>
              <Textarea
                rows={4}
                value={templateFields.text}
                onChange={(event) =>
                  setTemplateFields({
                    ...templateFields,
                    text: event.target.value,
                  })
                }
              />
            </Field>
          </div>
          <DialogFooter className="mx-0 mb-0 rounded-none border-t px-4 py-3">
            <Button variant="outline" onClick={requestCloseTemplate}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !templateFields.name.trim() ||
                !templateFields.subject.trim() ||
                createTemplate.isPending ||
                updateTemplate.isPending
              }
              onClick={() => void saveTemplate()}
            >
              {t("emails.saveTemplate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.builder.discardTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.builder.discardBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>
              {t("emails.builder.keepEditing")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                setTemplateEditor(null);
              }}
            >
              {t("emails.builder.discardConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.builder.convertTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.builder.convertBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConvertOpen(false);
                setTemplateDoc({ version: 1, blocks: [] });
              }}
            >
              {t("emails.builder.convertConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fromCampaignOpen} onOpenChange={setFromCampaignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.yourTemplates")}</DialogTitle>
            <DialogDescription>
              {t("emails.fromTemplateDescription")}
            </DialogDescription>
          </DialogHeader>
          {templates.length === 0 ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {t("emails.noSavedTemplates")}
            </p>
          ) : (
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {templates.map((template) => (
                <Button
                  key={template.id}
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    setFromCampaignOpen(false);
                    void startCampaign("campaign", template);
                  }}
                >
                  <FileTextIcon className="size-4" /> {template.name}
                </Button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.importEmail")}</DialogTitle>
            <DialogDescription>
              {t("emails.importDescription")}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel>{t("emails.emailHtml")}</FieldLabel>
            <Textarea
              rows={8}
              value={importHtml}
              onChange={(event) => setImportHtml(event.target.value)}
              placeholder="<html>…</html>"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={!importHtml.trim()}
              onClick={() => {
                // Imported HTML stays HTML-only (templateDoc null) until the
                // user converts it, unless it was exported by the designer.
                const importedDoc = decodeEmailTemplateDocument(importHtml);
                setTemplateDoc(importedDoc);
                setTemplateFields({
                  name: "",
                  subject: "",
                  html: importHtml,
                  text: "",
                });
                // Baseline is the blank new template so the import counts as
                // an unsaved edit.
                setTemplateSnapshot(
                  snapshotTemplate(
                    { name: "", subject: "", html: "", text: "" },
                    { version: 1, blocks: [] },
                  ),
                );
                setImportOpen(false);
                setTemplateEditor("new");
              }}
            >
              {t("common.continue")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>{t("emails.libraryTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.libraryDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-[24rem]">
            <div className="w-52 shrink-0 border-e bg-muted/25 p-3">
              <p className="px-2 pb-2 text-sm font-medium">
                {t("common.allTemplates")}
              </p>
              <div className="flex flex-col gap-0.5">
                {[
                  t("common.allTemplates"),
                  t("emails.myTemplates"),
                  t("emails.sharedWithMe"),
                  t("emails.systemTemplates"),
                  t("emails.favorites"),
                ].map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setLibraryCategory(category)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      libraryCategory === category
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <p className="px-2 pt-5 pb-2 text-sm font-medium">
                {t("emails.browseCategories")}
              </p>
              <div className="flex flex-col gap-0.5">
                {[
                  t("emails.automotive"),
                  t("emails.beautyFashion"),
                  t("emails.businessCoaching"),
                  t("emails.creative"),
                  t("emails.financial"),
                ].map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setLibraryCategory(category)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 ease-out-expo outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                      libraryCategory === category
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
              <div className="relative">
                <SearchInput
                  value={librarySearch}
                  onChange={setLibrarySearch}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  t("emails.newsletter"),
                  t("emails.promotional"),
                  t("emails.welcome"),
                  t("emails.abandonedCart"),
                  t("emails.productLaunch"),
                ].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setLibrarySearch(tag)}
                    className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors duration-150 ease-out-expo outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <Empty className="flex-1 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LayoutTemplateIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t("emails.noSharedTemplates")}</EmptyTitle>
                  <EmptyDescription>
                    {t("emails.noSharedTemplatesDescription")}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          </div>
          <DialogFooter className="border-t px-5 py-3">
            <Button variant="outline" onClick={() => setLibraryOpen(false)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={providerDialogOpen} onOpenChange={setProviderDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emails.connectProviderTitle")}</DialogTitle>
            <DialogDescription>
              {t("emails.connectProviderDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <Field>
              <FieldLabel>{t("emails.provider")}</FieldLabel>
              <Select
                value={providerChoice}
                items={[
                  { value: "loops", label: PROVIDER_LABELS.loops },
                  { value: "brevo", label: PROVIDER_LABELS.brevo },
                  { value: "customerio", label: PROVIDER_LABELS.customerio },
                  { value: "mailchimp", label: PROVIDER_LABELS.mailchimp },
                ]}
                onValueChange={(value) =>
                  value && setProviderChoice(value as MarketingEmailProvider)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent />
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("emails.apiKey")}</FieldLabel>
              <Input
                type="password"
                value={providerKey}
                onChange={(event) => setProviderKey(event.target.value)}
                placeholder={t("emails.pasteApiKey")}
                autoComplete="off"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setProviderDialogOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => connectProvider.mutate()}
              disabled={!providerKey.trim() || connectProvider.isPending}
            >
              {connectProvider.isPending
                ? t("common.saving")
                : t("common.connect")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("marketing");
  return (
    <Input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={t("emails.searchCategory")}
      aria-label={t("emails.searchTemplates")}
    />
  );
}
