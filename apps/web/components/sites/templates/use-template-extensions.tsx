"use client";

import { LayoutTemplateIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { PageBuilderExtensions } from "../page-builder";
import { TemplateInsertMenuItems } from "./insert-menu-items";
import { SaveSectionTemplateButton } from "./section-toolbar-item";
import { TemplatesGallery } from "./templates-gallery";

/**
 * The templates feature as page builder extensions: a Templates tab in the left
 * rail, "Save as template" in the section toolbar and a few built-in sections
 * in the "add section" menu. The object is memoized per locale.
 */
export function useTemplateBuilderExtensions(): PageBuilderExtensions {
  const t = useTranslations("sites");
  const label = t("templates.tab");
  return useMemo<PageBuilderExtensions>(
    () => ({
      leftTabs: [
        {
          id: "templates",
          label,
          icon: <LayoutTemplateIcon aria-hidden />,
          render: (api) => <TemplatesGallery api={api} />,
        },
      ],
      sectionToolbar: (api, section) => (
        <SaveSectionTemplateButton api={api} section={section} />
      ),
      insertMenu: (api, index, close) => (
        <TemplateInsertMenuItems api={api} index={index} close={close} />
      ),
    }),
    [label],
  );
}
