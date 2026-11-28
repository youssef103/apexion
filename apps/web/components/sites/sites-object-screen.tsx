"use client";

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
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  PlusIcon,
  Redo2Icon,
  SaveIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import {
  SITE_AREAS,
  QR_CODE_TYPES,
  type BlogPost,
  type SiteKind,
  type SiteDocument,
  type SiteField,
  type SitePage,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { sitesAreaRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { ConnectDomainDialog } from "./connect-domain-dialog";
import { PortalOwnerPanel } from "./portal-owner-panel";
import { QrWizard } from "./qr-wizard";
import { PageBuilder } from "./page-builder";
import { RichTextEditor } from "@/components/crm/rich-text/rich-text-editor";
import {
  AreaIcon,
  SectionCard,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "./sites-ui";

const AREA = (kind: SiteKind) => SITE_AREAS.find((area) => area.kind === kind)!;
const newId = () => crypto.randomUUID();

function newField(type: SiteField["type"] = "text"): SiteField {
  return {
    id: newId(),
    type,
    label: "New field",
    placeholder: "",
    shortLabel: "",
    queryKey: "",
    width: 100,
    required: false,
    hidden: false,
    options: [],
    alignment: "left",
    validation: type === "email" ? "email" : "none",
  };
}

function newPage(name: string, slug: string): SitePage {
  return {
    id: newId(),
    name,
    slug,
    blocks: [{ id: newId(), type: "heading", content: name, settings: {} }],
    seo: { title: "", description: "" },
  };
}

function newPost(): BlogPost {
  return {
    id: newId(),
    title: "New post",
    slug: `post-${Date.now().toString(36)}`,
    content: "",
    description: "",
    status: "draft",
    category: "General",
    author: "",
    keywords: [],
    coverImageKey: null,
    scheduledAt: null,
    seo: { title: "", description: "" },
    updatedAt: new Date().toISOString(),
  };
}

/** Functional editor for one Sites object. All edits are saved through oRPC. */
export function SitesObjectScreen({
  area,
  id,
}: {
  area: SiteKind;
  id: string;
}) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(area);
  const queryClient = useQueryClient();
  const { data: object } = useSuspenseQuery(
    orpc.sites.get.queryOptions({ input: { id } }),
  );
  const isPageBuilder = area === "funnels" || area === "websites";
  const [ghlDetail, setGhlDetail] = useState(isPageBuilder);
  const [domainOpen, setDomainOpen] = useState(false);
  const [name, setName] = useState(object.name);
  const [draft, setDraft] = useState<SiteDocument>(object.document);
  const [past, setPast] = useState<SiteDocument[]>([]);
  const [future, setFuture] = useState<SiteDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [device, setDevice] = useState<"desktop" | "tablet" | "phone">(
    "desktop",
  );
  const [zoom, setZoom] = useState(100);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);

  const dirty =
    name !== object.name ||
    JSON.stringify(draft) !== JSON.stringify(object.document);

  const commit = useCallback((next: SiteDocument) => {
    setDraft((current) => {
      setPast((history) => [...history, current].slice(-50));
      setFuture([]);
      return next;
    });
  }, []);

  const undo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1]!;
    setPast(past.slice(0, -1));
    setFuture((next) => [draft, ...next]);
    setDraft(previous);
  };
  const redo = () => {
    if (future.length === 0) return;
    const next = future[0]!;
    setFuture(future.slice(1));
    setPast((history) => [...history, draft]);
    setDraft(next);
  };

  const save = useMutation({
    mutationFn: async () => {
      const [err, saved] = await safe(
        client.sites.update({
          id,
          name,
          document: draft,
          expectedVersion: object.version,
        }),
      );
      if (err) throw err;
      return saved;
    },
    onSuccess: async (saved) => {
      queryClient.setQueryData(
        orpc.sites.get.queryKey({ input: { id } }),
        saved,
      );
      setName(saved.name);
      setDraft(saved.document);
      setPast([]);
      setFuture([]);
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      setError(null);
      setNotice(t("common.saved"));
    },
    onError: (err: Error) => setError(err.message || t("common.saveFailed")),
  });

  const publish = useMutation({
    mutationFn: async () => {
      const [err, saved] = await safe(
        client.sites.publish({ id, expectedVersion: object.version }),
      );
      if (err) throw err;
      return saved;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      setNotice(t("editor.publishSuccess"));
    },
    onError: (err: Error) => setError(err.message || t("editor.publishFailed")),
  });

  const publishable = [
    "funnels",
    "websites",
    "forms",
    "surveys",
    "quizzes",
    "blogs",
    "stores",
    "webinars",
  ].includes(area);
  const isFormBuilder =
    area === "forms" || area === "surveys" || area === "quizzes";
  const tabs = isFormBuilder
    ? [
        "edit",
        "settings",
        "integrate",
        "submissions",
        "notifications",
        "analytics",
      ]
    : isPageBuilder
      ? ["builder", "seo", "versions", "submissions"]
      : ["edit", "submissions", "versions"];
  const [tab, setTab] = useState(tabs[0]!);

  const firstPage =
    draft.kind === "funnels"
      ? draft.steps[0]
      : draft.kind === "websites"
        ? draft.pages[0]
        : undefined;
  const previewPath = `/s/${object.workspaceId}/${object.kind}/${object.slug}${firstPage ? `/${firstPage.slug}` : ""}`;

  if (isPageBuilder && ghlDetail) {
    const pageDraft = draft as Extract<
      SiteDocument,
      { kind: "funnels" | "websites" }
    >;
    const count =
      pageDraft.kind === "funnels"
        ? pageDraft.steps.length
        : pageDraft.pages.length;
    return (
      <>
        <FunnelDetailScreen
          area={area}
          name={name}
          document={pageDraft}
          onOpenStep={(stepId) => {
            setActivePageId(stepId);
            setTab("builder");
            setGhlDetail(false);
          }}
          onConnectDomain={() => setDomainOpen(true)}
          onAddStep={() => {
            const step = newPage(`Step ${count + 1}`, `step-${count + 1}`);
            const next =
              pageDraft.kind === "funnels"
                ? { ...pageDraft, steps: [...pageDraft.steps, step] }
                : { ...pageDraft, pages: [...pageDraft.pages, step] };
            commit(next);
            setActivePageId(step.id);
            setTab("builder");
            setGhlDetail(false);
          }}
          onSeoChange={commit}
        />
        <ConnectDomainDialog
          objectId={id}
          open={domainOpen}
          onOpenChange={setDomainOpen}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-5 lg:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          nativeButton={false}
          render={<Link href={sitesAreaRoute(AREA(area).slug)} />}
          aria-label={t("common.back")}
        >
          <ArrowLeftIcon className="size-4" />
        </Button>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground ring-1 ring-foreground/5">
          <AreaIcon kind={area} className="size-5" />
        </span>
        <Input
          aria-label={t("common.title")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="max-w-md font-medium"
        />
        {dirty ? (
          <span
            className="size-2 rounded-full bg-primary"
            title={t("common.unsavedChanges")}
            aria-label={t("common.unsavedChanges")}
          />
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {t("editor.lastSaved", {
              time: new Date(object.updatedAt).toLocaleString(),
            })}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={undo}
            disabled={past.length === 0}
            aria-label={t("common.undo")}
          >
            <Undo2Icon className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={redo}
            disabled={future.length === 0}
            aria-label={t("common.redo")}
          >
            <Redo2Icon className="size-4" />
          </Button>
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={previewPath} target="_blank" />}
            disabled={!object.publishedVersion}
          >
            <ExternalLinkIcon className="size-4" /> {t("common.preview")}
          </Button>
          <Button
            variant="outline"
            onClick={() => save.mutate()}
            disabled={!dirty || save.isPending}
          >
            <SaveIcon className="size-4" />{" "}
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
          {publishable ? (
            <>
              <Button
                onClick={() => publish.mutate()}
                disabled={publish.isPending || dirty}
                title={dirty ? t("editor.saveBeforePublishing") : undefined}
              >
                <CheckIcon className="size-4" />{" "}
                {publish.isPending
                  ? t("editor.publishing")
                  : t("editor.publish")}
              </Button>
              {dirty ? (
                <span className="text-xs text-muted-foreground">
                  {t("editor.saveFirst")}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="text-sm text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}

      {isPageBuilder ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
          {(["desktop", "tablet", "phone"] as const).map((option) => (
            <Button
              key={option}
              size="sm"
              variant={device === option ? "secondary" : "ghost"}
              onClick={() => setDevice(option)}
            >
              {t(`editor.device.${option}`)}
            </Button>
          ))}
          <span className="ml-2 text-xs text-muted-foreground">
            {t("common.zoom")}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setZoom((value) => Math.max(50, value - 10))}
          >
            −
          </Button>
          <span className="w-10 text-center text-xs tabular-nums">{zoom}%</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setZoom((value) => Math.min(150, value + 10))}
          >
            +
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled
            title={t("editor.aiPlanned")}
          >
            {t("editor.generateWithAi")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDomainOpen(true)}
          >
            <GlobeIcon className="size-4" /> {t("domain.title")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setGhlDetail(true)}>
            {t("editor.backTo", { name: areaLabel })}
          </Button>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          {tabs.map((value) => (
            <TabsTrigger key={value} value={value} className="capitalize">
              {t(`editor.tab.${value}`)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="edit">
          {draft.kind === "qrCodes" ? (
            <QrWizard
              document={draft}
              onChange={commit}
              name={name}
              onNameChange={setName}
              onSave={() => save.mutate()}
              saving={save.isPending}
              error={error}
              saveLabel={t("qr.saveCode")}
              dirty={dirty}
              initialStep={1}
            />
          ) : (
            <EditPanel
              area={area}
              document={draft as SiteDocument}
              onChange={commit}
              activeFieldId={activeFieldId}
              setActiveFieldId={setActiveFieldId}
              activeSlideId={activeSlideId}
              setActiveSlideId={setActiveSlideId}
              documentPortalId={id}
            />
          )}
        </TabsContent>
        <TabsContent value="builder">
          <PageBuilder
            document={
              draft as Extract<SiteDocument, { kind: "funnels" | "websites" }>
            }
            onChange={commit}
            device={device}
            zoom={zoom}
            activePageId={activePageId}
            setActivePageId={setActivePageId}
          />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsPanel area={area} document={draft} onChange={commit} />
        </TabsContent>
        <TabsContent value="integrate">
          <IntegratePanel
            document={draft}
            onChange={commit}
            token={object.submitToken}
          />
        </TabsContent>
        <TabsContent value="seo">
          <SeoPanel
            document={
              draft as Extract<SiteDocument, { kind: "funnels" | "websites" }>
            }
            onChange={commit}
          />
        </TabsContent>
        <TabsContent value="notifications">
          <SectionCard
            title={t("editor.notificationsTitle")}
            description={t("editor.notificationsDescription")}
          >
            <p className="text-sm text-muted-foreground">
              {t("editor.notificationsHint")}
            </p>
          </SectionCard>
        </TabsContent>
        <TabsContent value="submissions">
          <SubmissionsPanel objectId={id} />
        </TabsContent>
        <TabsContent value="analytics">
          <AnalyticsTab entity={area} itemId={id} />
        </TabsContent>
        <TabsContent value="versions">
          <VersionsPanel objectId={id} />
        </TabsContent>
      </Tabs>
      <ConnectDomainDialog
        objectId={id}
        open={domainOpen}
        onOpenChange={setDomainOpen}
      />
    </div>
  );
}

function EditPanel({
  area,
  document,
  onChange,
  activeFieldId,
  setActiveFieldId,
  activeSlideId,
  setActiveSlideId,
  documentPortalId,
}: {
  area: SiteKind;
  document: SiteDocument;
  documentPortalId: string;
  activeSlideId: string | null;
  setActiveSlideId: (id: string | null) => void;
  onChange: (next: SiteDocument) => void;
  activeFieldId: string | null;
  setActiveFieldId: (id: string | null) => void;
}) {
  const t = useTranslations("sites");
  if (area === "clientPortal")
    return <PortalOwnerPanel objectId={documentPortalId} />;
  if (area === "blogs")
    return (
      <BlogPanel
        document={document as Extract<SiteDocument, { kind: "blogs" }>}
        onChange={onChange}
      />
    );
  if (
    document.kind === "forms" ||
    document.kind === "surveys" ||
    document.kind === "quizzes"
  ) {
    return (
      <FormBuilder
        document={
          document as Extract<
            SiteDocument,
            { kind: "forms" | "surveys" | "quizzes" }
          >
        }
        onChange={onChange}
        activeFieldId={activeFieldId}
        setActiveFieldId={setActiveFieldId}
        activeSlideId={activeSlideId}
        setActiveSlideId={setActiveSlideId}
      />
    );
  }
  if (area === "funnels" || area === "websites") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("editor.stepsAndPages")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("editor.stepsAndPagesHint")}
        </p>
      </Card>
    );
  }
  return <KindSettings document={document} onChange={onChange} />;
}

function FormBuilder({
  document,
  onChange,
  activeFieldId,
  setActiveFieldId,
  activeSlideId,
  setActiveSlideId,
}: {
  document: Extract<SiteDocument, { kind: "forms" | "surveys" | "quizzes" }>;
  onChange: (next: SiteDocument) => void;
  activeFieldId: string | null;
  setActiveFieldId: (id: string | null) => void;
  activeSlideId: string | null;
  setActiveSlideId: (id: string | null) => void;
}) {
  const t = useTranslations("sites");
  const active =
    document.fields.find((field) => field.id === activeFieldId) ??
    document.fields[0] ??
    null;
  const activeSlide =
    document.slides.find((slide) => slide.id === activeSlideId) ??
    document.slides[0] ??
    null;

  const updateField = (field: SiteField) =>
    onChange({
      ...document,
      fields: document.fields.map((item) =>
        item.id === field.id ? field : item,
      ),
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">{t("forms.addElements")}</h2>
        <p className="text-xs text-muted-foreground">{t("common.quickAdd")}</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              "text",
              "email",
              "phone",
              "textarea",
              "select",
              "checkbox",
              "number",
              "date",
            ] as const
          ).map((type) => (
            <Button
              key={type}
              size="sm"
              variant="outline"
              onClick={() => {
                const field = newField(type);
                onChange({ ...document, fields: [...document.fields, field] });
                setActiveFieldId(field.id);
              }}
            >
              <PlusIcon className="size-3" /> {t(`forms.fieldType.${type}`)}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("forms.addObjectFields")}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const field = {
              ...newField("text"),
              label: "Contact name",
              queryKey: "contact.name",
            };
            onChange({ ...document, fields: [...document.fields, field] });
            setActiveFieldId(field.id);
          }}
        >
          <PlusIcon className="size-3" /> {t("forms.contactName")}
        </Button>
        <div className="mt-2 border-t pt-3">
          <p className="mb-2 text-xs text-muted-foreground">
            {t("forms.slides")}
          </p>
          {document.slides.map((slide, index) => (
            <div key={slide.id} className="mb-1 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSlideId(slide.id);
                  setActiveFieldId(null);
                }}
                className={cn(
                  "flex-1 rounded px-2 py-1 text-left text-xs hover:bg-muted",
                  activeFieldId === slide.id && "bg-muted",
                )}
              >
                {index + 1}. {slide.title}
              </button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() =>
                  onChange({
                    ...document,
                    slides: [
                      ...document.slides,
                      { ...slide, id: newId(), title: `${slide.title} copy` },
                    ],
                  })
                }
                aria-label={t("forms.duplicateSlide")}
              >
                <CopyIcon className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() =>
                  onChange({
                    ...document,
                    slides: document.slides.filter(
                      (item) => item.id !== slide.id,
                    ),
                  })
                }
                aria-label={t("forms.deleteSlide")}
              >
                <Trash2Icon className="size-3" />
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              onChange({
                ...document,
                slides: [
                  ...document.slides,
                  {
                    id: newId(),
                    title: `Slide ${document.slides.length + 1}`,
                    fieldIds: [],
                    jumpTo: null,
                    submitMessage: "Thanks for your response.",
                  },
                ],
              })
            }
          >
            + {t("forms.addSlide")}
          </Button>
        </div>
      </Card>

      <Card className="min-h-80 p-5">
        <h2 className="text-sm font-semibold">{t("common.preview")}</h2>
        <div className="mt-4 space-y-3 rounded-lg border bg-muted/30 p-5">
          {document.fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("forms.addFieldHint")}
            </p>
          ) : (
            document.fields.map((field) => (
              <div key={field.id} className="text-sm">
                <label className="font-medium">
                  {field.label}
                  {field.required ? " *" : ""}
                </label>
                <Input
                  readOnly
                  placeholder={field.placeholder || field.type}
                  className="mt-1"
                />
              </div>
            ))
          )}
        </div>
        {activeSlide ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("forms.jumpToSlide")}</FieldLabel>
              <Select
                value={activeSlide.jumpTo ?? "none"}
                onValueChange={(value) =>
                  onChange({
                    ...document,
                    slides: document.slides.map((slide) =>
                      slide.id === activeSlide.id
                        ? { ...slide, jumpTo: value === "none" ? null : value }
                        : slide,
                    ),
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("forms.nextSlide")}</SelectItem>
                  {document.slides.map((slide) => (
                    <SelectItem key={slide.id} value={slide.id}>
                      {slide.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("forms.onSubmitMessage")}</FieldLabel>
              <Input
                value={activeSlide.submitMessage}
                onChange={(event) =>
                  onChange({
                    ...document,
                    slides: document.slides.map((slide) =>
                      slide.id === activeSlide.id
                        ? { ...slide, submitMessage: event.target.value }
                        : slide,
                    ),
                  })
                }
              />
            </Field>
          </div>
        ) : null}
        {document.kind === "quizzes" ? (
          <QuizScoring document={document} onChange={onChange} />
        ) : null}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">{t("forms.fieldSettings")}</h2>
        {active ? (
          <div className="mt-3 flex flex-col gap-3">
            <Field>
              <FieldLabel>{t("common.label")}</FieldLabel>
              <Input
                value={active.label}
                onChange={(e) =>
                  updateField({ ...active, label: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.placeholder")}</FieldLabel>
              <Input
                value={active.placeholder}
                onChange={(e) =>
                  updateField({ ...active, placeholder: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("forms.shortLabel")}</FieldLabel>
              <Input
                value={active.shortLabel}
                onChange={(e) =>
                  updateField({ ...active, shortLabel: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("forms.queryKey")}</FieldLabel>
              <Input
                value={active.queryKey}
                onChange={(e) =>
                  updateField({ ...active, queryKey: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("builder.align")}</FieldLabel>
              <Select
                value={active.alignment}
                onValueChange={(value) =>
                  updateField({
                    ...active,
                    alignment: value as SiteField["alignment"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">{t("builder.left")}</SelectItem>
                  <SelectItem value="center">{t("builder.center")}</SelectItem>
                  <SelectItem value="right">{t("builder.right")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("forms.validation")}</FieldLabel>
              <Select
                value={active.validation}
                onValueChange={(value) =>
                  updateField({
                    ...active,
                    validation: value as SiteField["validation"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t("forms.validationNone")}
                  </SelectItem>
                  <SelectItem value="email">{t("forms.email")}</SelectItem>
                  <SelectItem value="phone">{t("forms.phone")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("forms.widthPercent")}</FieldLabel>
              <Input
                type="number"
                min={10}
                max={100}
                value={active.width}
                onChange={(e) =>
                  updateField({ ...active, width: Number(e.target.value) })
                }
              />
            </Field>
            <label className="flex items-center justify-between text-sm">
              <span>{t("forms.required")}</span>
              <Switch
                checked={active.required}
                onCheckedChange={(checked) =>
                  updateField({ ...active, required: checked })
                }
              />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span>{t("forms.hidden")}</span>
              <Switch
                checked={active.hidden}
                onCheckedChange={(checked) =>
                  updateField({ ...active, hidden: checked })
                }
              />
            </label>
            {active.type === "select" ? (
              <Field>
                <FieldLabel>{t("forms.optionsHint")}</FieldLabel>
                <Textarea
                  value={active.options.join("\n")}
                  onChange={(e) =>
                    updateField({
                      ...active,
                      options: e.target.value.split("\n"),
                    })
                  }
                />
              </Field>
            ) : null}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                onChange({
                  ...document,
                  fields: document.fields.filter(
                    (field) => field.id !== active.id,
                  ),
                });
                setActiveFieldId(null);
              }}
            >
              <Trash2Icon className="size-3" /> {t("forms.deleteField")}
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("forms.selectField")}
          </p>
        )}
      </Card>
    </div>
  );
}

function QuizScoring({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "quizzes" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  return (
    <Card className="mt-4 p-4">
      <h3 className="text-sm font-semibold">{t("quiz.scoringTitle")}</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {document.categories.map((category) => (
          <Badge key={category} variant="secondary">
            {category}
          </Badge>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({
              ...document,
              categories: [
                ...document.categories,
                `Category ${document.categories.length + 1}`,
              ],
            })
          }
        >
          <PlusIcon className="size-3" /> {t("quiz.addCategory")}
        </Button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {document.tiers.map((tier, index) => (
          <div key={index} className="rounded-md border p-2">
            <Input
              className="mb-2"
              value={tier.label}
              onChange={(event) =>
                onChange({
                  ...document,
                  tiers: document.tiers.map((item, i) =>
                    i === index ? { ...item, label: event.target.value } : item,
                  ),
                })
              }
            />
            <div className="flex gap-2">
              <Input
                type="number"
                aria-label={t("quiz.minimum")}
                value={tier.min}
                onChange={(event) =>
                  onChange({
                    ...document,
                    tiers: document.tiers.map((item, i) =>
                      i === index
                        ? { ...item, min: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
              />
              <Input
                type="number"
                aria-label={t("quiz.maximum")}
                value={tier.max}
                onChange={(event) =>
                  onChange({
                    ...document,
                    tiers: document.tiers.map((item, i) =>
                      i === index
                        ? { ...item, max: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function BlogPanel({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "blogs" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const [view, setView] = useState("posts");
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = document.posts.find((post) => post.id === activeId) ?? null;
  const updatePost = (post: BlogPost) =>
    onChange({
      ...document,
      posts: document.posts.map((item) =>
        item.id === post.id
          ? { ...post, updatedAt: new Date().toISOString() }
          : item,
      ),
    });
  const t = useTranslations("sites");
  const addPost = () => {
    const post = newPost();
    onChange({ ...document, posts: [...document.posts, post] });
    setActiveId(post.id);
  };

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={t("blog.views")}
        className="flex flex-wrap gap-4 border-b"
      >
        {[
          ["posts", t("blog.posts")],
          ["imported", t("blog.imported")],
          ["csv", t("blog.csvImports")],
          ["rss", t("blog.rssImports")],
          ["comments", t("blog.comments")],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setView(value)}
            aria-current={view === value ? "page" : undefined}
            className={cn(
              "border-b-2 pb-3 text-sm font-medium",
              view === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {view === "posts" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={addPost}>
              <PlusIcon className="size-4" /> {t("blog.newPost")}
            </Button>
            <Field>
              <FieldLabel>{t("blog.siteAddress")}</FieldLabel>
              <Input
                value={document.slug}
                onChange={(e) =>
                  onChange({ ...document, slug: e.target.value })
                }
                placeholder="my-blog"
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.description")}</FieldLabel>
              <Input
                value={document.metaDescription}
                maxLength={100}
                onChange={(e) =>
                  onChange({ ...document, metaDescription: e.target.value })
                }
                placeholder="A short description of your blog"
              />
            </Field>
          </div>
          <Card className="py-0">
            {document.posts.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
                <p className="text-sm font-medium">{t("blog.noPosts")}</p>
                <p className="text-sm text-muted-foreground">
                  {t("blog.noPostsHint")}
                </p>
                <Button onClick={addPost}>{t("blog.newPost")}</Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("blog.post")}</TableHead>
                    <TableHead>{t("common.lastUpdated")}</TableHead>
                    <TableHead>{t("blog.category")}</TableHead>
                    <TableHead>{t("common.status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {document.posts.map((post) => (
                    <TableRow
                      key={post.id}
                      onClick={() => setActiveId(post.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="font-medium">
                        {post.title}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(post.updatedAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell>{post.category}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{post.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          {active ? (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{active.title}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t("common.title")}</FieldLabel>
                  <Input
                    value={active.title}
                    onChange={(e) =>
                      updatePost({ ...active, title: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("blog.urlSlug")}</FieldLabel>
                  <Input
                    value={active.slug}
                    onChange={(e) =>
                      updatePost({ ...active, slug: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("blog.publishSettings")}</FieldLabel>
                  <Select
                    value={active.status}
                    onValueChange={(value) =>
                      updatePost({
                        ...active,
                        status: value as BlogPost["status"],
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">{t("blog.draft")}</SelectItem>
                      <SelectItem value="published">
                        {t("blog.publish")}
                      </SelectItem>
                      <SelectItem value="scheduled">
                        {t("blog.schedule")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {active.status === "scheduled" ? (
                  <Field>
                    <FieldLabel>{t("blog.scheduledFor")}</FieldLabel>
                    <Input
                      type="datetime-local"
                      value={active.scheduledAt ?? ""}
                      onChange={(e) =>
                        updatePost({ ...active, scheduledAt: e.target.value })
                      }
                    />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel>{t("blog.category")}</FieldLabel>
                  <Input
                    value={active.category}
                    onChange={(e) =>
                      updatePost({ ...active, category: e.target.value })
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("blog.author")}</FieldLabel>
                  <Input
                    value={active.author}
                    onChange={(e) =>
                      updatePost({ ...active, author: e.target.value })
                    }
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel>{t("blog.keywords")}</FieldLabel>
                <Input
                  className="mt-3"
                  value={active.keywords.join(", ")}
                  onChange={(e) =>
                    updatePost({
                      ...active,
                      keywords: e.target.value
                        .split(",")
                        .map((item) => item.trim()),
                    })
                  }
                />
              </Field>
              <Field>
                <FieldLabel>{t("blog.postDescription")}</FieldLabel>
                <Textarea
                  className="mt-3"
                  maxLength={250}
                  value={active.description}
                  onChange={(e) =>
                    updatePost({ ...active, description: e.target.value })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  {active.description.length}/250
                </p>
              </Field>
              <Field>
                <FieldLabel>{t("blog.content")}</FieldLabel>
                <div className="mt-3">
                  <RichTextEditor
                    value={active.content}
                    onChange={(html) =>
                      updatePost({ ...active, content: html })
                    }
                    placeholder={t("blog.writePost")}
                    ariaLabel={t("blog.postContent")}
                    minHeight="14rem"
                  />
                </div>
              </Field>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                disabled
                title={t("blog.contentAiPlanned")}
              >
                {t("blog.contentAi")}
              </Button>
            </Card>
          ) : null}
        </>
      ) : (
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">
            {view === "imported"
              ? t("blog.importedPlanned")
              : view === "comments"
                ? t("blog.commentsPlanned")
                : t("blog.importsPlanned")}
          </p>
        </Card>
      )}
    </div>
  );
}

function KindSettings({
  document,
  onChange,
}: {
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  if (document.kind === "qrCodes") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("kind.qrSetup")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t("common.type")}</FieldLabel>
            <Select
              value={document.type}
              onValueChange={(value) =>
                onChange({ ...document, type: value as typeof document.type })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QR_CODE_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("builder.content")}</FieldLabel>
            <Input
              value={document.value}
              onChange={(e) => onChange({ ...document, value: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("qr.usageLimit")}</FieldLabel>
            <Input
              type="number"
              min={0}
              value={document.usageLimit}
              onChange={(e) =>
                onChange({ ...document, usageLimit: Number(e.target.value) })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("common.color")}</FieldLabel>
            <Input
              type="color"
              value={document.design.color}
              onChange={(e) =>
                onChange({
                  ...document,
                  design: { ...document.design, color: e.target.value },
                })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("common.background")}</FieldLabel>
            <Input
              type="color"
              value={document.design.background}
              onChange={(e) =>
                onChange({
                  ...document,
                  design: { ...document.design, background: e.target.value },
                })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("qr.shape")}</FieldLabel>
            <Select
              value={document.design.shape}
              onValueChange={(value) =>
                onChange({
                  ...document,
                  design: {
                    ...document.design,
                    shape: value as typeof document.design.shape,
                  },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="square">
                  {t("qr.shapeOption.square")}
                </SelectItem>
                <SelectItem value="rounded">
                  {t("qr.shapeOption.rounded")}
                </SelectItem>
                <SelectItem value="circle">
                  {t("qr.shapeOption.circle")}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <label className="mt-4 flex items-center justify-between text-sm">
          <span>{t("qr.useBrandSettings")}</span>
          <Switch
            checked={document.design.brand}
            onCheckedChange={(checked) =>
              onChange({
                ...document,
                design: { ...document.design, brand: checked },
              })
            }
          />
        </label>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("kind.qrPlanned")}
        </p>
      </Card>
    );
  }
  if (document.kind === "webinars") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("kind.webinarSetup")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t("kind.mode")}</FieldLabel>
            <Select
              value={document.mode}
              onValueChange={(value) =>
                onChange({ ...document, mode: value as typeof document.mode })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="live">{t("kind.live")}</SelectItem>
                <SelectItem value="on_demand">{t("kind.onDemand")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("common.name")}</FieldLabel>
            <Input
              value={document.name}
              onChange={(e) => onChange({ ...document, name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("kind.timezone")}</FieldLabel>
            <Input
              value={document.timezone}
              onChange={(e) =>
                onChange({ ...document, timezone: e.target.value })
              }
            />
          </Field>
          {document.mode === "live" ? (
            <Field>
              <FieldLabel>{t("kind.dateAndTime")}</FieldLabel>
              <Input
                type="datetime-local"
                value={document.startsAt ?? ""}
                onChange={(e) =>
                  onChange({ ...document, startsAt: e.target.value })
                }
              />
            </Field>
          ) : null}
          {document.mode === "live" ? (
            <Field>
              <FieldLabel>{t("kind.liveLink")}</FieldLabel>
              <Input
                value={document.liveLink}
                onChange={(e) =>
                  onChange({ ...document, liveLink: e.target.value })
                }
              />
            </Field>
          ) : null}
        </div>
        <label className="mt-4 flex items-center justify-between text-sm">
          <span>{t("kind.recurring")}</span>
          <Switch
            checked={document.recurring}
            onCheckedChange={(checked) =>
              onChange({ ...document, recurring: checked })
            }
          />
        </label>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("kind.webinarNote")}
        </p>
      </Card>
    );
  }
  if (document.kind === "clientPortal") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("portal.settingsTitle")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t("portal.language")}</FieldLabel>
            <Input
              value={document.language}
              onChange={(e) =>
                onChange({ ...document, language: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel>Brand color</FieldLabel>
            <Input
              value={document.branding?.color ?? ""}
              onChange={(e) =>
                onChange({
                  ...document,
                  branding: { ...document.branding, color: e.target.value },
                })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("portal.emailSender")}</FieldLabel>
            <Input
              value={document.email?.sender ?? ""}
              onChange={(e) =>
                onChange({
                  ...document,
                  email: { ...document.email, sender: e.target.value },
                })
              }
            />
          </Field>
        </div>
        <label className="mt-4 flex items-center justify-between text-sm">
          <span>{t("portal.showChat")}</span>
          <Switch
            checked={document.chatWidget}
            onCheckedChange={(checked) =>
              onChange({ ...document, chatWidget: checked })
            }
          />
        </label>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("kind.portalNote")}
        </p>
      </Card>
    );
  }
  if (
    document.kind === "stores" ||
    document.kind === "wordpress" ||
    document.kind === "analytics" ||
    document.kind === "chatWidget"
  ) {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("common.settings")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("kind.scaffoldNote")}
        </p>
      </Card>
    );
  }
  return null;
}

function SettingsPanel({
  area,
  document,
  onChange,
}: {
  area: SiteKind;
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  if (!("styles" in document))
    return <KindSettings document={document} onChange={onChange} />;
  return (
    <SectionCard
      title={t("settings.stylesTitle")}
      description={
        area === "forms" || area === "surveys"
          ? t("settings.stylesFormDescription")
          : t("settings.stylesBuilderDescription")
      }
    >
      <div className="flex flex-wrap gap-2">
        {(["default", "minimal", "bold"] as const).map((theme) => (
          <button
            key={theme}
            type="button"
            className={cn(
              "rounded-lg px-3 py-2 text-sm capitalize ring-1 ring-foreground/10 transition-colors duration-150",
              document.styles.theme === theme
                ? "bg-primary/10 text-foreground ring-primary/40"
                : "bg-muted/40 text-muted-foreground hover:text-foreground",
            )}
            onClick={() =>
              onChange({ ...document, styles: { ...document.styles, theme } })
            }
          >
            {t(`settings.theme.${theme}`)}
          </button>
        ))}
      </div>
    </SectionCard>
  );
}

function IntegratePanel({
  document,
  onChange,
  token,
}: {
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
  token: string;
}) {
  const t = useTranslations("sites");
  if (!("integrations" in document)) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("integrate.embed")}</h2>
        <Field>
          <FieldLabel>{t("integrate.embedType")}</FieldLabel>
          <Select
            value={document.integrations.embedType}
            onValueChange={(value) =>
              onChange({
                ...document,
                integrations: {
                  ...document.integrations,
                  embedType: value as typeof document.integrations.embedType,
                },
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sidebar">{t("integrate.sidebar")}</SelectItem>
              <SelectItem value="popover">{t("integrate.popover")}</SelectItem>
              <SelectItem value="popup">{t("integrate.popup")}</SelectItem>
              <SelectItem value="standard">
                {t("integrate.standard")}
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <label className="mt-4 flex items-center justify-between text-sm">
          <span>{t("integrate.cookieConsent")}</span>
          <Switch
            checked={document.integrations.cookieConsent}
            onCheckedChange={(checked) =>
              onChange({
                ...document,
                integrations: {
                  ...document.integrations,
                  cookieConsent: checked,
                },
              })
            }
          />
        </label>
        <Field>
          <FieldLabel>{t("integrate.shareLink")}</FieldLabel>
          <Input
            readOnly
            value={`${typeof window === "undefined" ? "" : window.location.origin}/api/v1/public/sites/submit`}
          />
        </Field>
      </Card>
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("integrate.connections")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("integrate.connectionsNote")}
        </p>
        <p className="mt-4 rounded bg-muted p-2 font-mono text-xs break-all">
          {t("integrate.submitToken", { token: token.slice(0, 24) })}…
        </p>
      </Card>
    </div>
  );
}

function SeoPanel({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "funnels" | "websites" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  const pages = document.kind === "funnels" ? document.steps : document.pages;
  const setPages = (next: SitePage[]) =>
    onChange(
      document.kind === "funnels"
        ? { ...document, steps: next }
        : { ...document, pages: next },
    );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">SEO & AEO</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("seo.description")}
      </p>
      <div className="mt-4 space-y-4">
        {pages.map((page) => (
          <div key={page.id} className="rounded-md border p-3">
            <p className="mb-2 text-sm font-medium">{page.name}</p>
            <Field>
              <FieldLabel>{t("common.title")}</FieldLabel>
              <Input
                value={page.seo.title}
                onChange={(e) =>
                  setPages(
                    pages.map((item) =>
                      item.id === page.id
                        ? {
                            ...item,
                            seo: { ...item.seo, title: e.target.value },
                          }
                        : item,
                    ),
                  )
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("common.description")}</FieldLabel>
              <Textarea
                className="mt-2"
                value={page.seo.description}
                onChange={(e) =>
                  setPages(
                    pages.map((item) =>
                      item.id === page.id
                        ? {
                            ...item,
                            seo: { ...item.seo, description: e.target.value },
                          }
                        : item,
                    ),
                  )
                }
              />
            </Field>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SubmissionsPanel({ objectId }: { objectId: string }) {
  const t = useTranslations("sites");
  const { data, isPending, error } = useQuery(
    orpc.sites.listSubmissions.queryOptions({
      input: { objectId, page: 1, pageSize: 50, search: "" },
    }),
  );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("submissions.title")}</h2>
      {error ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error.message}
        </p>
      ) : isPending ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : !data || data.items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("submissions.empty")}
        </p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>{t("submissions.submitted")}</TableHead>
              <TableHead>{t("submissions.answers")}</TableHead>
              <TableHead>{t("submissions.score")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  {new Date(item.createdAt).toLocaleString()}
                </TableCell>
                <TableCell className="max-w-md truncate text-muted-foreground">
                  {JSON.stringify(item.data)}
                </TableCell>
                <TableCell>
                  {item.score ?? "—"}
                  {item.resultLabel ? ` · ${item.resultLabel}` : ""}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

function AnalyticsTab({
  entity,
  itemId,
}: {
  entity: SiteKind;
  itemId: string;
}) {
  const t = useTranslations("sites");
  const { data, isPending, error } = useQuery(
    orpc.sites.analytics.queryOptions({
      input: { entity, itemId, days: "14" },
    }),
  );
  if (error)
    return (
      <p className="text-sm text-destructive" role="alert">
        {error.message}
      </p>
    );
  if (isPending || !data) return <Skeleton className="h-24 w-full" />;
  return (
    <Card className="p-5">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          [t("analytics.pageViews"), data.pageViews],
          [t("analytics.optIns"), data.optIns],
          [t("analytics.sales"), data.sales],
          [t("analytics.conversion"), `${Math.round(data.optInRate * 100)}%`],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-md border p-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function VersionsPanel({ objectId }: { objectId: string }) {
  const t = useTranslations("sites");
  const { data, isPending, error } = useQuery(
    orpc.sites.versions.queryOptions({ input: { id: objectId } }),
  );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("versions.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("versions.description")}
      </p>
      {error ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error.message}
        </p>
      ) : isPending ? (
        <Skeleton className="mt-4 h-16 w-full" />
      ) : !data || data.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {t("versions.empty")}
        </p>
      ) : (
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>{t("versions.version")}</TableHead>
              <TableHead>{t("versions.published")}</TableHead>
              <TableHead>{t("versions.address")}</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((version) => (
              <TableRow key={version.id}>
                <TableCell>v{version.version}</TableCell>
                <TableCell>
                  {new Date(version.createdAt).toLocaleString()}
                </TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">
                  {version.path}
                </TableCell>
                <TableCell>
                  <Button size="sm" variant="outline" disabled>
                    {t("versions.restore")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

/** GHL funnel detail: tabbed summary with the step list in the left column. */
function FunnelDetailScreen({
  area,
  name,
  document,
  onOpenStep,
  onConnectDomain,
  onAddStep,
  onSeoChange,
}: {
  area: SiteKind;
  name: string;
  document: Extract<SiteDocument, { kind: "funnels" | "websites" }>;
  onOpenStep: (id: string) => void;
  onConnectDomain: () => void;
  onAddStep: () => void;
  onSeoChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(area);
  const areaSingular = useSiteAreaSingular(area);
  const [tab, setTab] = useState("steps");
  const pages = document.kind === "funnels" ? document.steps : document.pages;
  const tabs = [
    ["steps", t("detail.steps")],
    ["stats", t("common.analytics")],
    ["sales", t("analytics.sales")],
    ["security", t("detail.security")],
    ["events", t("detail.events")],
    ["seo", t("detail.seo")],
    ["settings", t("common.settings")],
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 lg:px-6 lg:py-8">
      <Button
        variant="ghost"
        size="sm"
        className="w-fit"
        nativeButton={false}
        render={<Link href={sitesAreaRoute(AREA(area).slug)} />}
      >
        <ArrowLeftIcon className="size-4" /> {t("common.back")}
      </Button>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl tracking-[-0.03em]">{name}</h1>
        <Button size="sm" variant="outline" onClick={onConnectDomain}>
          <GlobeIcon className="size-4" /> {t("domain.title")}
        </Button>
      </div>
      <nav
        aria-label={t("detail.viewsLabel", { name: areaLabel })}
        className="flex flex-wrap gap-4 border-b"
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            aria-current={tab === value ? "page" : undefined}
            className={cn(
              "border-b-2 pb-3 text-sm font-medium",
              tab === value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "steps" ? (
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <Card className="h-fit p-4">
            <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm font-medium">
              <CheckIcon className="size-4 text-brand" />
              {t("detail.areaSteps", { name: areaLabel })}
            </div>
            <Button
              variant="secondary"
              className="mt-3 w-full"
              onClick={onAddStep}
            >
              <PlusIcon className="size-4" />{" "}
              {t("detail.addStep", { name: areaSingular })}
            </Button>
            <div className="mt-3 space-y-1">
              {pages.map((page, index) => (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => onOpenStep(page.id)}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  <span>
                    {index + 1}. {page.name}
                  </span>
                  <ExternalLinkIcon className="size-3 text-muted-foreground" />
                </button>
              ))}
            </div>
          </Card>
          <Card className="flex min-h-64 items-center justify-center p-8 text-center text-muted-foreground">
            {pages.length === 0
              ? t("detail.addFirstStep")
              : t("detail.selectStep")}
          </Card>
        </div>
      ) : null}
      {tab === "seo" ? (
        <SeoPanel document={document} onChange={onSeoChange} />
      ) : null}
      {tab === "stats" ||
      tab === "sales" ||
      tab === "security" ||
      tab === "events" ? (
        <Card className="p-5">
          <h2 className="text-lg font-semibold capitalize">
            {t(`detail.tab.${tab}`)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("detail.builderOnlyView")}
          </p>
        </Card>
      ) : null}
      {tab === "settings" ? (
        <Card className="p-5">
          <h2 className="text-lg font-semibold">{t("common.settings")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("detail.settingsHint")}
          </p>
        </Card>
      ) : null}
    </div>
  );
}
