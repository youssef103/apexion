"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { resolveStyle, styleToReactCss } from "@systemcraft/shared";
import { publicSiteCss } from "@/lib/sites/snapshot-style";
import { CANVAS_CHROME_CSS, scopeSiteCss } from "../page-builder-canvas-css";
import type { BuilderSection } from "../page-builder-blocks";
import { BlockPreview } from "../page-builder/block-preview";

/** The published stylesheet scoped under `.sc-canvas`, the same rules the canvas uses. */
const PREVIEW_CSS = `${scopeSiteCss(publicSiteCss())}\n${CANVAS_CHROME_CSS}`;

/**
 * A read-only render of one section with the published look. Blocks are drawn by
 * the builder's own `BlockPreview`, so what is previewed is what gets inserted.
 * The scroll area is focusable so a keyboard user can read a long section.
 */
export function AiSectionPreview({ section }: { section: BuilderSection }) {
  const t = useTranslations("sites");
  const style = styleToReactCss(section.settings, "base", "section", {
    includeHidden: false,
  }) as CSSProperties;
  const surfaced = ["background", "paddingY", "backgroundImage"].some(
    (prop) => prop in resolveStyle(section.settings, "phone", "section"),
  );
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={t("ai.preview.label")}
      className="max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <style>{PREVIEW_CSS}</style>
      <div
        className="sc-canvas rounded-md border bg-white shadow-sm"
        data-bp="base"
      >
        <main className="site-shell">
          <div className="site-content">
            <div
              className={surfaced ? "site-section is-styled" : "site-section"}
              style={style}
            >
              <div
                className="site-columns"
                style={{ "--cols": section.columns.length } as CSSProperties}
              >
                {section.columns.map((column) => (
                  <div key={column.id} className="site-column">
                    {column.blocks.map((block) => (
                      <div key={block.id} className="sc-block">
                        <BlockPreview block={block} breakpoint="base" />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
