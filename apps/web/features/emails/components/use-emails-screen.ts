"use client";

import { useTranslations } from "next-intl";
import { safe } from "@orpc/client";
import {
  keepPreviousData,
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
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { describeTestSend } from "./email-test-send-result";
import {
  useEmailAutosave,
  type EmailAutosaveContent,
} from "./use-email-autosave";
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
  const [pageSize, setPageSizeState] = useState(20);
  const [page, setPage] = useState(1);
  const [templatePage, setTemplatePage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilterState] = useState<"" | "campaign" | "sequence">(
    "",
  );
  const [statusFilter, setStatusFilterState] = useState<
    "" | MarketingEmailCampaign["status"]
  >("");
  const [error, setError] = useState<string | null>(null);
  const [reportFor, setReportFor] = useState<string | null>(null);
  /** "" = all folders, "none" = outside any folder, else a folder id. */
  const [campaignFolder, setCampaignFolderState] = useState("");
  const [templateFolder, setTemplateFolderState] = useState("");
  const [historyOpen, setHistoryOpen] = useState<"campaign" | "template" | null>(
    null,
  );
  const [abTestFor, setAbTestFor] = useState<MarketingEmailCampaign | null>(
    null,
  );
  const [resendFor, setResendFor] = useState<MarketingEmailCampaign | null>(
    null,
  );
  const [moveTarget, setMoveTarget] = useState<
    | { scope: "campaign" | "template"; ids: string[]; folderId: string | null }
    | null
  >(null);

  // Typing in the search box waits a beat before it hits the server.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPage(1);
    setTemplatePage(1);
  };
  const setKindFilter = (kind: "" | "campaign" | "sequence") => {
    setKindFilterState(kind);
    setPage(1);
  };
  const setStatusFilter = (status: "" | MarketingEmailCampaign["status"]) => {
    setStatusFilterState(status);
    setPage(1);
  };
  const setCampaignFolder = (folder: string) => {
    setCampaignFolderState(folder);
    setPage(1);
  };
  const setTemplateFolder = (folder: string) => {
    setTemplateFolderState(folder);
    setTemplatePage(1);
  };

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
  const campaignsQuery = useQuery({
    ...orpc.marketing.emails.campaigns.list.queryOptions({
      input: {
        page,
        pageSize,
        ...(search ? { search } : {}),
        ...(kindFilter ? { kind: kindFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(campaignFolder ? { folderId: campaignFolder } : {}),
      },
    }),
    placeholderData: keepPreviousData,
  });
  const templatesQuery = useQuery({
    ...orpc.marketing.emails.templates.list.queryOptions({
      input: {
        page: templatePage,
        pageSize,
        ...(templateFolder ? { folderId: templateFolder } : {}),
      },
    }),
    placeholderData: keepPreviousData,
  });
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

  const emptyPage = { items: [], total: 0, page: 1, pageSize };
  const campaignsPage = campaignsQuery.data ?? {
    ...emptyPage,
    items: [] as MarketingEmailCampaign[],
  };
  const templatesPage = templatesQuery.data ?? {
    ...emptyPage,
    items: [] as MarketingEmailTemplate[],
  };
  const campaigns = campaignsPage.items;
  const templates = templatesPage.items;
  const stats = statisticsQuery.data;
  const providers = providersQuery.data ?? [];

  const campaignContent = useMemo<EmailAutosaveContent | null>(
    () =>
      editing
        ? {
            name: editingFields.name,
            subject: editingFields.subject,
            html: editingFields.html,
            text: editingFields.text.trim() ? editingFields.text : null,
          }
        : null,
    [editing, editingFields],
  );
  const campaignAutosave = useEmailAutosave<MarketingEmailCampaign>({
    baseUpdatedAt: editing?.campaign.updatedAt ?? null,
    content: campaignContent,
    save: async ({ content, expectedUpdatedAt, checkpoint, force }) => {
      if (!editing) throw new Error("No campaign is open.");
      const [err, data] = await safe(
        client.marketing.emails.campaigns.autosave({
          id: editing.campaign.id,
          name: content.name,
          subject: content.subject,
          html: content.html,
          text: content.text,
          expectedUpdatedAt,
          checkpoint,
          force,
        }),
      );
      if (err) throw err;
      return data;
    },
  });

  const templateContent = useMemo<EmailAutosaveContent | null>(() => {
    if (!templateEditor || templateEditor === "new") return null;
    return {
      name: templateFields.name,
      subject: templateFields.subject,
      html:
        templateDoc !== null
          ? encodeEmailTemplateDocument(
              renderEmailTemplateBlocks(templateDoc),
              templateDoc,
            )
          : templateFields.html,
      text: templateFields.text.trim() ? templateFields.text : null,
    };
  }, [templateEditor, templateFields, templateDoc]);
  const templateAutosave = useEmailAutosave<MarketingEmailTemplate>({
    baseUpdatedAt:
      templateEditor && templateEditor !== "new"
        ? templateEditor.updatedAt
        : null,
    content: templateContent,
    save: async ({ content, expectedUpdatedAt, checkpoint, force }) => {
      if (!templateEditor || templateEditor === "new") {
        throw new Error("No template is open.");
      }
      const [err, data] = await safe(
        client.marketing.emails.templates.autosave({
          id: templateEditor.id,
          name: content.name,
          subject: content.subject,
          html: content.html,
          text: content.text,
          expectedUpdatedAt,
          checkpoint,
          force,
        }),
      );
      if (err) throw err;
      return data;
    },
    onSaved: (_record, saved) => {
      // Saved content is no longer "unsaved" for the discard prompt.
      if (JSON.stringify(saved) === JSON.stringify(templateContent)) {
        setTemplateSnapshot(snapshotTemplate(templateFields, templateDoc));
      }
    },
  });

  function campaignFieldsFrom(record: MarketingEmailCampaign) {
    return {
      name: record.name,
      subject: record.subject,
      html: record.html,
      text: record.text ?? "",
    };
  }

  /** Loads a server copy (after a conflict or restore) into the campaign editor. */
  function loadCampaignRecord(
    record: MarketingEmailCampaign,
    mode: "adopt" | "rebase",
  ) {
    const fields = campaignFieldsFrom(record);
    setEditingFields(fields);
    const content = {
      name: fields.name,
      subject: fields.subject,
      html: fields.html,
      text: fields.text.trim() ? fields.text : null,
    };
    if (mode === "adopt") campaignAutosave.adopt(record, content);
    else campaignAutosave.rebase(record, content);
  }

  /** Loads a server copy into the template builder. */
  function loadTemplateRecord(
    record: MarketingEmailTemplate,
    mode: "adopt" | "rebase",
  ) {
    const doc = decodeEmailTemplateDocument(record.html);
    const fields = {
      name: record.name,
      subject: record.subject,
      html: record.html,
      text: record.text ?? "",
    };
    setTemplateDoc(doc);
    setTemplateFields(fields);
    setTemplateSnapshot(snapshotTemplate(fields, doc));
    const content = {
      name: fields.name,
      subject: fields.subject,
      html:
        doc !== null
          ? encodeEmailTemplateDocument(renderEmailTemplateBlocks(doc), doc)
          : fields.html,
      text: fields.text.trim() ? fields.text : null,
    };
    if (mode === "adopt") templateAutosave.adopt(record, content);
    else templateAutosave.rebase(record, content);
  }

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
        folderId:
          campaignFolder && campaignFolder !== "none" ? campaignFolder : null,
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
      // An explicit save is a checkpoint: it records a version when content changed.
      const result = await campaignAutosave.flush(true);
      if (!result || result.status === "conflict") return;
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
  // Every tab sends: now / schedule directly, batch / RSS / Smart Send (and
  // any A/B test) by activating the campaign for the scheduled send tick.
  const sendSupported = true;
  const sendSettingsQuery = useQuery({
    ...orpc.marketing.emails.campaigns.getSettings.queryOptions({
      input: { id: sendFor?.id ?? "" },
    }),
    enabled: sendFor !== null,
  });
  const modeTab = sendTab === "batch" || sendTab === "rss" || sendTab === "smart";
  const hasAbTest = Boolean(sendSettingsQuery.data?.abTest);
  /** Activation goes through the tick; it needs saved settings and chosen contacts. */
  const activates = modeTab || hasAbTest;
  const modeSaved =
    !modeTab || sendSettingsQuery.data?.schedule?.mode === sendTab;
  // A mailbox sends to chosen contacts only; provider lists stay with providers.
  const canSend = Boolean(
    sendFor &&
    (provider || mailboxId) &&
    audienceReady &&
    (!mailboxId || audienceKind === "contacts") &&
    (!activates || (audienceKind === "contacts" && modeSaved)),
  );

  const activateCampaign = useMutation({
    mutationFn: async (
      input: Parameters<typeof client.marketing.emails.campaigns.activate>[0],
    ) => {
      const [err, data] = await safe(
        client.marketing.emails.campaigns.activate(input),
      );
      if (err) throw err;
      return data;
    },
    onError: (err) => setError(readableError(err)),
  });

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
      if (activates) {
        await activateCampaign.mutateAsync({
          id: sendFor.id,
          ...(mailboxId
            ? { mailboxId }
            : { provider: provider || undefined }),
          audience: { contactIds },
          ...(hasAbTest && sendTab === "schedule" && scheduleAt
            ? { startAt: new Date(scheduleAt).toISOString() }
            : {}),
        });
        await refresh();
        await queryClient.invalidateQueries({
          queryKey: orpc.marketing.emails.campaigns.key(),
        });
        setSendFor(null);
        toast.success(
          hasAbTest ? t("emails.dispatch.abStarted") : t("emails.dispatch.started"),
        );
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
          folderId:
            templateFolder && templateFolder !== "none" ? templateFolder : null,
        });
      } else {
        const result = await templateAutosave.flush(true);
        if (!result || result.status === "conflict") return;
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
    campaignFolder,
    setCampaignFolder,
    templateFolder,
    setTemplateFolder,
    historyOpen,
    setHistoryOpen,
    abTestFor,
    setAbTestFor,
    resendFor,
    setResendFor,
    moveTarget,
    setMoveTarget,
    campaignAutosave,
    templateAutosave,
    loadCampaignRecord,
    loadTemplateRecord,
    audienceItems,
    sendTabs,
    tab,
    setTab,
    range,
    setRange,
    pageSize,
    setPageSize,
    page,
    setPage,
    templatePage,
    setTemplatePage,
    searchInput,
    setSearchInput,
    kindFilter,
    setKindFilter,
    statusFilter,
    setStatusFilter,
    campaignsPage,
    templatesPage,
    reportFor,
    setReportFor,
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
    activates,
    hasAbTest,
    modeSaved,
    activateCampaign,
    canSend,
    sendTestEmail,
    confirmSend,
    openTemplateEditor,
    requestCloseTemplate,
    saveTemplate,
  };
}
