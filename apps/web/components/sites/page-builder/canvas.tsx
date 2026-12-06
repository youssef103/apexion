"use client";

import { useDroppable } from "@dnd-kit/core";
import { Button } from "@systemcraft/design-system/components";
import { LayoutTemplateIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useContext, useMemo } from "react";
import { globalStyleToCss, globalStyleVars } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { safeLogoUrl, themeCss } from "@/lib/sites/brand-theme";
import { publicSiteCss } from "@/lib/sites/snapshot-style";
import { countBlocks, isSectionMode, PAGE_BUILDER_STARTER_SECTIONS } from "../page-builder-blocks";
import { CANVAS_CHROME_CSS, canvasLanguage, scopeSiteCss } from "../page-builder-canvas-css";
import { FLAT_DROP_ID } from "../page-builder-state";
import { deviceBreakpoint, type StyleSettingsRecord } from "../page-builder-style";
import { Breadcrumbs } from "./breadcrumbs";
import { BlockList, CanvasSection } from "./canvas-section";
import { BuilderDataContext, useBuilderActions, useBuilderView } from "./contexts";
import { InsertPopover, InsertSectionMenu, SectionInsertPoint } from "./insert-menus";
import { MergePreviewControl, MergePreviewProvider } from "./merge-preview";
import { ShortcutsHelp } from "./shortcuts-help";

const FRAME_WIDTH = { desktop: "100%", tablet: "768px", phone: "390px" } as const;

/** The published stylesheet, scoped under `.sc-canvas`, computed once. */
const PUBLISHED_CANVAS_CSS = `${scopeSiteCss(publicSiteCss())}\n${CANVAS_CHROME_CSS}`;

function FlatDropZone({ children }: { children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: FLAT_DROP_ID });
  return <div ref={setNodeRef}>{children}</div>;
}

function EmptyPage() {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  return (
    <div className="mx-auto mt-6 flex max-w-xl flex-col items-center gap-4 rounded-xl border border-dashed bg-background px-6 py-8 text-center">
      <span className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground">
        <LayoutTemplateIcon className="size-5" aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{t("builder.canvas.emptyTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("builder.canvas.emptyBody")}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {PAGE_BUILDER_STARTER_SECTIONS.map((template) => (
          <Button
            key={template.id}
            size="sm"
            variant="outline"
            onClick={() => actions.addStarterSection(template)}
          >
            {t(`builder.starterSection.${template.id}.name`)}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => actions.addSection()}>
          <PlusIcon /> {t("builder.insert.blankSection")}
        </Button>
      </div>
    </div>
  );
}

type CanvasProps = {
  zoom: number;
  shortcutsOpen: boolean;
  onShortcutsOpenChange: (open: boolean) => void;
};

/** The canvas: breadcrumbs, the device frame with the published look, and add affordances. */
export function Canvas(props: CanvasProps) {
  const { features } = useContext(BuilderDataContext);
  return (
    <MergePreviewProvider contactsEnabled={features.contacts}>
      <CanvasView {...props} />
    </MergePreviewProvider>
  );
}

function CanvasView({ zoom, shortcutsOpen, onShortcutsOpenChange }: CanvasProps) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const { active, device, selection, document } = useBuilderView();
  const breakpoint = deviceBreakpoint(device);
  const settings = document.settings as StyleSettingsRecord;
  const { features } = useContext(BuilderDataContext);
  // Same query (and cache entry) as the builder's lookups; the tokens feed the
  // published theme so brand colors, fonts and the logo show on the canvas too.
  const boards = useQuery({
    ...orpc.marketing.brandBoards.list.queryOptions({ input: { page: 1, pageSize: 100 } }),
    enabled: features.brandBoards,
  });
  const brandBoardId = settings["brandBoardId"];
  const brandTokens = useMemo(
    () => (brandBoardId ? (boards.data?.items.find((item) => item.id === brandBoardId)?.tokens ?? null) : null),
    [boards.data, brandBoardId],
  );
  const logoUrl = safeLogoUrl(brandTokens?.logoUrl ?? null);
  // Published order: brand theme, then global styles, so globals win.
  const themeAndGlobalCss = useMemo(
    () => scopeSiteCss(`${themeCss(brandTokens)}${globalStyleToCss(settings)}`),
    [brandTokens, settings],
  );
  const { lang, dir } = canvasLanguage(settings);
  const vars = useMemo(() => globalStyleVars(settings), [settings]);

  const sections = active && isSectionMode(active) ? active.sections! : null;
  const blockCount = active ? countBlocks(active) : 0;
  const selectedBlockId = selection?.kind === "block" ? selection.id : null;
  const selectedSectionId =
    selection?.kind === "section" ? selection.id : selection?.kind === "column" ? selection.sectionId : null;
  const sectionOfBlock = useMemo(() => {
    if (!sections || !selectedBlockId) return null;
    return (
      sections.find((section) =>
        section.columns.some((column) => column.blocks.some((block) => block.id === selectedBlockId)),
      )?.id ?? null
    );
  }, [sections, selectedBlockId]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-12 items-center justify-between gap-2 border-b px-3 py-1">
        <Breadcrumbs />
        <div className="flex items-center gap-1">
          <MergePreviewControl />
          <ShortcutsHelp open={shortcutsOpen} onOpenChange={onShortcutsOpenChange} />
        </div>
      </div>
      <div
        data-builder-canvas
        className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4 sm:p-8"
        // Selectable pieces stop their clicks, so a click that gets here hit empty canvas.
        onClick={() => actions.clearSelection()}
      >
        <style>{`${PUBLISHED_CANVAS_CSS}\n${themeAndGlobalCss}`}</style>
        {active ? (
          <>
            <div
              className="mx-auto"
              style={{
                width: FRAME_WIDTH[device],
                maxWidth: "100%",
                transform: `scale(${zoom / 100})`,
                transformOrigin: "top center",
              }}
            >
              <div
                className="sc-canvas rounded-lg border shadow-sm"
                data-bp={breakpoint}
                lang={lang}
                dir={dir}
                style={vars}
              >
                <main className="site-shell">
                  <div className="site-content">
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="brand-logo" src={logoUrl} alt="" />
                    ) : null}
                    <h1>{active.name}</h1>
                    {sections ? (
                      sections.map((section, index) => (
                        <Fragment key={section.id}>
                          <SectionInsertPoint index={index} />
                          <CanvasSection
                            section={section}
                            index={index}
                            count={sections.length}
                            breakpoint={breakpoint}
                            selected={section.id === selectedSectionId}
                            selectedColumnId={
                              selection?.kind === "column" && selection.sectionId === section.id
                                ? selection.id
                                : null
                            }
                            selectedBlockId={section.id === sectionOfBlock ? selectedBlockId : null}
                          />
                        </Fragment>
                      ))
                    ) : (
                      <FlatDropZone>
                        <BlockList
                          blocks={active.blocks}
                          breakpoint={breakpoint}
                          selectedBlockId={selectedBlockId}
                          sectionId={null}
                          columnId={null}
                        />
                      </FlatDropZone>
                    )}
                  </div>
                </main>
              </div>
            </div>
            {blockCount === 0 ? (
              <EmptyPage />
            ) : (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <InsertPopover
                  label={t("builder.addSection")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  trigger={
                    <>
                      <PlusIcon className="size-3.5" aria-hidden />
                      {t("builder.addSection")}
                    </>
                  }
                >
                  {(close) => <InsertSectionMenu close={close} />}
                </InsertPopover>
                {!sections ? (
                  <>
                    <span className="text-xs text-muted-foreground">{t("builder.singleListHint")}</span>
                    <Button size="sm" variant="outline" onClick={actions.organizeIntoSections}>
                      {t("builder.organizeIntoSections")}
                    </Button>
                  </>
                ) : null}
              </div>
            )}
          </>
        ) : (
          <p className="p-8 text-sm text-muted-foreground">{t("builder.emptyPages")}</p>
        )}
      </div>
    </div>
  );
}
