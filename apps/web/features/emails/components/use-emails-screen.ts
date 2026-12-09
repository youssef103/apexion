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
  MarketingEmailCampaign,
  MarketingEmailProvider,
  MarketingEmailTemplate,
} from "@systemcraft/shared";
import {
  decodeEmailTemplateDocument,
  encodeEmailTemplateDocument,
  renderEmailTemplateBlocks,
  type EmailTemplateDocument,
} from "@systemcraft/shared";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { describeTestSend } from "./email-test-send-result";
import {
  EmailTab,
  EditorKind,
  AudienceKind,
  SendTab,
  EmailRange,
  useReadableError,
  snapshotTemplate,
} from "./emails-shared";

export function useEmailsScreen() {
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
  /** A connected mailbox to send through instead of a provider; "" when a provider is used. */
  const [mailboxId, setMailboxId] = useState("");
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
  const mailboxesQuery = useQuery({
    ...orpc.mailboxes.list.queryOptions(),
    enabled: sendFor !== null,
  });
  const campaignPlanQuery = useQuery({
    ...orpc.mailboxes.campaignPlan.queryOptions({
      input: { mailboxId, recipients: contactIds.length },
    }),
    enabled: sendFor !== null && mailboxId !== "" && contactIds.length > 0,
  });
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
    setMailboxId("");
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
  // A mailbox sends to chosen contacts only; provider lists stay with providers.
  const canSend = Boolean(
    sendFor &&
    (provider || mailboxId) &&
    sendSupported &&
    audienceReady &&
    (!mailboxId || audienceKind === "contacts"),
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
    if (!sendFor || (!provider && !mailboxId) || !canSend) return;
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
        // The schema needs a provider value; it is ignored when a mailbox sends.
        provider: provider || "loops",
        ...(mailboxId ? { mailboxId } : {}),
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
            : result.status === "sending"
              ? t("emails.campaignQueued")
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

  return {
    t,
    readableError,
    audienceItems,
    sendTabs,
    tab,
    setTab,
    range,
    setRange,
    pageSize,
    setPageSize,
    error,
    setError,
    editorChoice,
    setEditorChoice,
    editing,
    setEditing,
    editingFields,
    setEditingFields,
    sendFor,
    setSendFor,
    sendTab,
    setSendTab,
    provider,
    setProvider,
    mailboxId,
    setMailboxId,
    mailboxesQuery,
    campaignPlanQuery,
    providerDialogOpen,
    setProviderDialogOpen,
    providerChoice,
    setProviderChoice,
    providerKey,
    setProviderKey,
    audienceKind,
    setAudienceKind,
    contactIds,
    setContactIds,
    listOrSegmentId,
    setListOrSegmentId,
    scheduleAt,
    setScheduleAt,
    reviewing,
    setReviewing,
    templateEditor,
    setTemplateEditor,
    templateFields,
    setTemplateFields,
    templateDoc,
    setTemplateDoc,
    setTemplateSnapshot,
    discardOpen,
    setDiscardOpen,
    convertOpen,
    setConvertOpen,
    fromCampaignOpen,
    setFromCampaignOpen,
    importOpen,
    setImportOpen,
    importHtml,
    setImportHtml,
    libraryOpen,
    setLibraryOpen,
    libraryCategory,
    setLibraryCategory,
    librarySearch,
    setLibrarySearch,
    campaignsQuery,
    templatesQuery,
    providersQuery,
    contactsQuery,
    smartListsQuery,
    refresh,
    connectProvider,
    updateCampaign,
    removeCampaign,
    sendCampaign,
    refreshStats,
    createTemplate,
    updateTemplate,
    removeTemplate,
    campaigns,
    templates,
    stats,
    providers,
    startCampaign,
    openEditor,
    saveEditor,
    openSend,
    sendSupported,
    canSend,
    sendTestEmail,
    confirmSend,
    openTemplateEditor,
    requestCloseTemplate,
    saveTemplate,
  };
}
