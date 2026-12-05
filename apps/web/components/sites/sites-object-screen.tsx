"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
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
  ExternalLinkIcon,
  GlobeIcon,
  PlusIcon,
  Redo2Icon,
  SaveIcon,
  Undo2Icon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import {
  SITE_AREAS,
  isPublishableSiteKind,
  publishedSitePath,
  nextAvailableSiteSlug,
  QR_CODE_TYPES,
  type SiteKind,
  type SiteDocument,
  type SitePage,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { sitesAreaRoute } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { ConnectDomainDialog } from "./connect-domain-dialog";
import { PortalOwnerPanel } from "./portal-owner-panel";
import { QrWizard } from "./qr-wizard";
import { PageBuilder } from "./page-builder";
import { FormBuilder } from "./capture-editor";
import { BlogPanel } from "./blog-editor";
import { SiteSubmissions } from "./site-submissions";
import {
  addStoreProduct,
  removeStoreProduct,
  setStoreSetup,
  updateStoreProduct,
} from "./site-store-editor";
import {
  AreaIcon,
  SectionCard,
  sitesPressClass,
  useSiteAreaLabel,
  useSiteAreaSingular,
} from "./sites-ui";

const AREA = (kind: SiteKind) => SITE_AREAS.find((area) => area.kind === kind)!;
const newId = () => crypto.randomUUID();

function newPage(name: string, slug: string): SitePage {
  return {
    id: newId(),
    name,
    slug,
    blocks: [{ id: newId(), type: "heading", content: name, settings: {} }],
    seo: { title: "", description: "" },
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
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());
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

  const publishable = isPublishableSiteKind(area);
  const isFormBuilder =
    area === "forms" || area === "surveys" || area === "quizzes";
  const tabs = isFormBuilder
    ? [
        "edit",
        "settings",
        "integrate",
        "submissions",
        ...(features.analytics ? ["analytics"] : []),
      ]
    : isPageBuilder
      ? ["builder", "seo", "versions"]
      : publishable
        ? ["edit", "versions"]
        : ["edit"];
  const [tab, setTab] = useState(tabs[0]!);

  const previewPath = publishedSitePath(
    object.workspaceId,
    object.kind,
    object.slug,
  );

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
            const pages =
              pageDraft.kind === "funnels" ? pageDraft.steps : pageDraft.pages;
            const step = newPage(
              `Step ${count + 1}`,
              nextAvailableSiteSlug(`step-${count + 1}`, pages),
            );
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
          {publishable && object.publishedVersion !== null ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <a
                  href={previewPath}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <ExternalLinkIcon className="size-4" /> {t("common.preview")}
            </Button>
          ) : null}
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
            <TabsTrigger key={value} value={value}>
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
        <TabsContent value="submissions">
          <SiteSubmissions objectId={id} />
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

function KindSettings({
  document,
  onChange,
}: {
  document: SiteDocument;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  if (document.kind === "stores") {
    return <StoreSettings document={document} onChange={onChange} />;
  }
  if (document.kind === "qrCodes") {
    return (
      <Card className="p-5">
        <h2 className="text-lg font-semibold">{t("kind.qrSetup")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-type">
              {t("common.type")}
            </FieldLabel>
            <Select
              value={document.type}
              onValueChange={(value) =>
                onChange({ ...document, type: value as typeof document.type })
              }
            >
              <SelectTrigger id="sitesobjectscreen-type">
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
              aria-label={t("builder.content")}
              value={document.value}
              onChange={(e) => onChange({ ...document, value: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-usagelimit">
              {t("qr.usageLimit")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-usagelimit"
              type="number"
              min={0}
              value={document.usageLimit}
              onChange={(e) =>
                onChange({ ...document, usageLimit: Number(e.target.value) })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-color">
              {t("common.color")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-color"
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
            <FieldLabel htmlFor="sitesobjectscreen-background">
              {t("common.background")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-background"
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
            <FieldLabel htmlFor="sitesobjectscreen-mode">
              {t("kind.mode")}
            </FieldLabel>
            <Select
              value={document.mode}
              onValueChange={(value) =>
                onChange({ ...document, mode: value as typeof document.mode })
              }
            >
              <SelectTrigger id="sitesobjectscreen-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="live">{t("kind.live")}</SelectItem>
                <SelectItem value="on_demand">{t("kind.onDemand")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-name">
              {t("common.name")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-name"
              value={document.name}
              onChange={(e) => onChange({ ...document, name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-timezone">
              {t("kind.timezone")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-timezone"
              value={document.timezone}
              onChange={(e) =>
                onChange({ ...document, timezone: e.target.value })
              }
            />
          </Field>
          {document.mode === "live" ? (
            <Field>
              <FieldLabel htmlFor="sitesobjectscreen-dateandtime">
                {t("kind.dateAndTime")}
              </FieldLabel>
              <Input
                id="sitesobjectscreen-dateandtime"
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
              <FieldLabel htmlFor="sitesobjectscreen-livelink">
                {t("kind.liveLink")}
              </FieldLabel>
              <Input
                id="sitesobjectscreen-livelink"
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
            <FieldLabel htmlFor="sitesobjectscreen-language">
              {t("portal.language")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-language"
              value={document.language}
              onChange={(e) =>
                onChange({ ...document, language: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="sitesobjectscreen-brandcolor">
              Brand color
            </FieldLabel>
            <Input
              id="sitesobjectscreen-brandcolor"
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
            <FieldLabel htmlFor="sitesobjectscreen-emailsender">
              {t("portal.emailSender")}
            </FieldLabel>
            <Input
              id="sitesobjectscreen-emailsender"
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

function StoreSettings({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "stores" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const setupItems = [
    ["catalog", t("kind.storeCatalog")],
    ["payments", t("kind.storePayments")],
    ["shipping", t("kind.storeShipping")],
  ] as const;
  const update = (next: Extract<SiteDocument, { kind: "stores" }>) =>
    onChange(next);
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("kind.storeSetup")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("kind.storeSetupHint")}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {setupItems.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 rounded-md border p-3 text-sm">
            <input
              type="checkbox"
              checked={document.setup[key] ?? false}
              onChange={(event) => update(setStoreSetup(document, key, event.target.checked))}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="mt-6 border-t pt-5">
        <h3 className="font-medium">{t("kind.storeProducts")}</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
          <Input
            aria-label={t("kind.storeProductName")}
            placeholder={t("kind.storeProductName")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            aria-label={t("kind.storeProductPrice")}
            placeholder={t("kind.storeProductPrice")}
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <Button
            type="button"
            onClick={() => {
              const next = addStoreProduct(document, name, Number(price));
              if (next !== document) {
                update(next);
                setName("");
                setPrice("");
              }
            }}
          >
            <PlusIcon className="size-4" /> {t("kind.storeAddProduct")}
          </Button>
        </div>
        <div className="mt-4 space-y-2">
          {document.products.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("kind.storeNoProducts")}</p>
          ) : (
            document.products.map((product) => (
              <div key={product.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
                <Input
                  aria-label={t("kind.storeProductName")}
                  value={product.name}
                  onChange={(event) => update(updateStoreProduct(document, product.id, { name: event.target.value }))}
                />
                <Input
                  aria-label={t("kind.storeProductPrice")}
                  type="number"
                  min={0}
                  step="0.01"
                  value={product.price}
                  onChange={(event) => update(updateStoreProduct(document, product.id, { price: Number(event.target.value) }))}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => update(removeStoreProduct(document, product.id))}
                >
                  {t("kind.storeRemoveProduct")}
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </Card>
  );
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
            aria-pressed={document.styles.theme === theme}
            className={cn(
              sitesPressClass,
              "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/10",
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
          <FieldLabel htmlFor="sitesobjectscreen-sharelink">
            {t("integrate.shareLink")}
          </FieldLabel>
          <Input
            id="sitesobjectscreen-sharelink"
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
                aria-label={t("common.title")}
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
              <FieldLabel htmlFor="sitesobjectscreen-description">
                {t("common.description")}
              </FieldLabel>
              <Textarea
                id="sitesobjectscreen-description"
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
                <TableCell className="max-w-xs truncate">
                  <Link
                    href={version.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {version.path}
                  </Link>
                </TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="outline"
                    nativeButton={false}
                    render={
                      <a
                        href={version.path}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                  >
                    {t("common.preview")}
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
    ["seo", t("detail.seo")],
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
    </div>
  );
}
