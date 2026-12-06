"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { GlobeIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SITE_AREAS,
  isPublishableSiteKind,
  nextAvailableSiteSlug,
  publishedSitePath,
  type SiteKind,
} from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { sitesAreaRoute } from "@/lib/routes";
import { sitePreviewPath } from "@/lib/sites/preview";
import { ConnectDomainDialog } from "./connect-domain-dialog";
import { useBuilderExtensions } from "./builder-extensions";
import type { BlogPostRequest } from "./blog-editor";
import { PageBuilder } from "./page-builder";
import { PortalOwnerPanel } from "./portal-owner-panel";
import type { PortalSettingsValues } from "./portal/settings-tab";
import { SiteSubmissions } from "./site-submissions";
import { useSiteAreaLabel } from "./sites-ui";
import { AnalyticsTab } from "./object/analytics-tab";
import { ConflictBanner } from "./object/conflict-banner";
import { DeviceToolbar, type Device } from "./object/device-toolbar";
import {
  createPage,
  isPageDocument,
  pagesOf,
  withPages,
} from "./object/document-helpers";
import { EditPanel } from "./object/edit-panel";
import { EditorHeader } from "./object/editor-header";
import { IntegratePanel } from "./object/integrate-panel";
import { PageOverview } from "./object/page-overview";
import { PublishDialog } from "./object/publish-dialog";
import type { ChecklistIssue } from "./object/publish-checklist";
import { SeoPanel } from "./object/seo-panel";
import { StylesPanel } from "./object/settings-panels";
import { editorTabs, type EditorTab } from "./object/tabs";
import {
  useEditorShortcuts,
  useUnsavedGuard,
} from "./object/use-editor-shortcuts";
import { useSiteEditor } from "./object/use-site-editor";
import { VersionsPanel } from "./object/versions-panel";

const AREA = (kind: SiteKind) => SITE_AREAS.find((area) => area.kind === kind)!;

/**
 * Editor shell for one Sites object. Owns navigation state (tab, device,
 * dialogs); drafting, saving and publishing live in `useSiteEditor`, and each
 * panel is its own module under `./object`.
 */
export function SitesObjectScreen({
  area,
  id,
}: {
  area: SiteKind;
  id: string;
}) {
  // Keyed so navigating between two objects never carries one's draft into the other.
  return <SitesObjectEditor key={id} area={area} id={id} />;
}

function SitesObjectEditor({ area, id }: { area: SiteKind; id: string }) {
  const t = useTranslations("sites");
  const areaLabel = useSiteAreaLabel(area);
  const { data: object } = useSuspenseQuery(
    orpc.sites.get.queryOptions({ input: { id } }),
  );
  const { data: features } = useSuspenseQuery(orpc.features.get.queryOptions());

  const editor = useSiteEditor({
    object,
    autosaveAllowed: true,
    messages: {
      nameRequired: t("editor.nameRequired"),
      saveFailed: t("common.saveFailed"),
      publishFailed: t("editor.publishFailed"),
      conflict: t("editor.conflict.title"),
      published: t("editor.publishSuccess"),
    },
  });
  const { draft, commit, save } = editor;
  const builderExtensions = useBuilderExtensions();

  const isPageBuilder = area === "funnels" || area === "websites";
  const publishable = isPublishableSiteKind(area);
  const tabs = useMemo(
    () => editorTabs(area, draft, { analytics: features.analytics }),
    [area, draft, features.analytics],
  );

  const [overview, setOverview] = useState(isPageBuilder);
  const [requestedTab, setTab] = useState<EditorTab>(tabs[0]!);
  const tab = tabs.includes(requestedTab) ? requestedTab : tabs[0]!;
  const [domainOpen, setDomainOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [device, setDevice] = useState<Device>("desktop");
  const [zoom, setZoom] = useState(100);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [requestedPostId, setRequestedPostId] =
    useState<BlogPostRequest | null>(null);

  const postRequestSeq = useRef(0);

  const saveNow = useCallback(() => void save(), [save]);
  useEditorShortcuts({ save: saveNow, undo: editor.undo, redo: editor.redo });
  useUnsavedGuard(editor.dirty, t("editor.unsavedNavigation"));

  // Portal settings are written through the draft (see PortalSettingsTab) and
  // saved once the commit has rendered, so `save` reads the new draft.
  const savePortalAfterCommit = useRef(false);
  const applyPortalSettings = (values: PortalSettingsValues) => {
    if (draft.kind !== "clientPortal") return;
    savePortalAfterCommit.current = true;
    commit({
      ...draft,
      branding: values.branding,
      language: values.language,
      chatWidget: values.chatWidget,
    });
  };
  useEffect(() => {
    if (!savePortalAfterCommit.current) return;
    savePortalAfterCommit.current = false;
    void save();
  }, [draft, save]);

  const publicPath = publishedSitePath(object.workspaceId, object.kind, object.slug);

  const openStep = (stepId: string) => {
    setActivePageId(stepId);
    setTab("builder");
    setOverview(false);
  };

  const addStep = () => {
    if (!isPageDocument(draft)) return;
    const pages = pagesOf(draft);
    const number = pages.length + 1;
    const step = createPage(
      t("detail.newStepName", { number }),
      nextAvailableSiteSlug(`step-${number}`, pages),
    );
    commit(withPages(draft, [...pages, step]));
    openStep(step.id);
  };

  const jumpTo = (target: NonNullable<ChecklistIssue["target"]>) => {
    if (target.tab === "builder") {
      if (target.id) setActivePageId(target.id);
      setTab("builder");
      setOverview(false);
    } else if (target.tab === "seo") {
      setTab("seo");
      setOverview(false);
    } else {
      setTab("edit");
      postRequestSeq.current += 1;
      setRequestedPostId(
        target.id ? { id: target.id, seq: postRequestSeq.current } : null,
      );
    }
  };

  const publishNow = async () => {
    if (await editor.publish()) setPublishOpen(false);
  };

  const pageDraft = isPageDocument(draft) ? draft : null;
  const showOverview = isPageBuilder && overview && pageDraft !== null;

  return (
    <div className="flex flex-col gap-4 px-4 py-5 lg:px-6">
      <EditorHeader
        area={area}
        backHref={sitesAreaRoute(AREA(area).slug)}
        name={editor.name}
        onNameChange={editor.setName}
        indicator={editor.indicator}
        savedAt={editor.savedAt}
        dirty={editor.dirty}
        publishable={publishable}
        publishState={editor.publishState}
        previewPath={sitePreviewPath(id)}
        livePath={publicPath}
        onFlushForPreview={editor.save}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onUndo={editor.undo}
        onRedo={editor.redo}
        onSave={saveNow}
        onOpenPublish={() => setPublishOpen(true)}
        publishing={editor.publishing}
        autosave={editor.autosave}
        onAutosaveChange={editor.setAutosave}
        autosaveAllowed
        extra={
          isPageBuilder ? (
            <Button variant="outline" onClick={() => setDomainOpen(true)}>
              <GlobeIcon className="size-4" /> {t("domain.title")}
            </Button>
          ) : null
        }
      />

      {editor.phase === "conflict" ? (
        <ConflictBanner
          busy={editor.resolving}
          // The conflict itself also sets `error` (to the banner title).
          error={
            editor.error === t("editor.conflict.title") ? null : editor.error
          }
          onLoadLatest={() => void editor.loadLatest()}
          onOverwrite={() => void editor.overwrite()}
        />
      ) : editor.error ? (
        <p className="text-sm text-destructive" role="alert">
          {editor.error}
        </p>
      ) : null}

      {showOverview ? (
        <PageOverview
          area={area}
          document={pageDraft}
          basePath={publicPath}
          publishable={publishable}
          onOpenStep={openStep}
          onAddStep={addStep}
          onChange={commit}
          onReview={() => setPublishOpen(true)}
        />
      ) : (
        <>
          {isPageBuilder ? (
            <DeviceToolbar
              device={device}
              onDeviceChange={setDevice}
              zoom={zoom}
              onZoomChange={setZoom}
              onBackToOverview={() => setOverview(true)}
              overviewLabel={t("editor.backTo", { name: areaLabel })}
            />
          ) : null}

          <Tabs value={tab} onValueChange={(value) => setTab(value as EditorTab)}>
            <TabsList className="flex-wrap">
              {tabs.map((value) => (
                <TabsTrigger key={value} value={value}>
                  {t(`editor.tab.${value}`)}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="edit">
              {area === "clientPortal" ? (
                <PortalOwnerPanel
                  objectId={id}
                  document={draft}
                  onApplySettings={applyPortalSettings}
                  saving={editor.indicator === "saving"}
                  unsaved={editor.dirty}
                />
              ) : (
                <EditPanel
                  area={area}
                  objectId={id}
                  objectName={editor.name}
                  document={draft}
                  onChange={commit}
                  capture={{
                    activeFieldId,
                    setActiveFieldId,
                    activeSlideId,
                    setActiveSlideId,
                  }}
                  blogPath={publicPath}
                  onFlushForPreview={save}
                  requestedPostId={requestedPostId}
                  formsEnabled={features.forms}
                  qr={{
                    onNameChange: editor.setName,
                    onSave: saveNow,
                    saving: editor.indicator === "saving",
                    error: editor.error,
                    dirty: editor.dirty,
                  }}
                />
              )}
            </TabsContent>
            <TabsContent value="builder">
              {pageDraft ? (
                <PageBuilder
                  document={pageDraft}
                  onChange={commit}
                  device={device}
                  zoom={zoom}
                  activePageId={activePageId}
                  setActivePageId={setActivePageId}
                  extensions={builderExtensions}
                />
              ) : null}
            </TabsContent>
            <TabsContent value="settings">
              <StylesPanel area={area} document={draft} onChange={commit} />
            </TabsContent>
            <TabsContent value="integrate">
              <IntegratePanel
                document={draft}
                onChange={commit}
                token={object.submitToken}
                publicPath={publicPath}
                published={editor.publishState !== "draft"}
              />
            </TabsContent>
            <TabsContent value="seo">
              {pageDraft ? (
                <SeoPanel document={pageDraft} onChange={commit} basePath={publicPath} />
              ) : null}
            </TabsContent>
            <TabsContent value="submissions">
              <SiteSubmissions objectId={id} />
            </TabsContent>
            <TabsContent value="analytics">
              <AnalyticsTab entity={area} itemId={id} />
            </TabsContent>
            <TabsContent value="versions">
              <VersionsPanel
                objectId={id}
                publishedVersion={editor.publishedVersion}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      <ConnectDomainDialog
        objectId={id}
        open={domainOpen}
        onOpenChange={setDomainOpen}
      />
      {publishable ? (
        <PublishDialog
          open={publishOpen}
          onOpenChange={setPublishOpen}
          document={draft}
          name={editor.name}
          dirty={editor.dirty}
          publishing={editor.publishing}
          error={editor.error}
          formsEnabled={features.forms}
          onPublish={() => void publishNow()}
          onJump={jumpTo}
        />
      ) : null}
    </div>
  );
}
