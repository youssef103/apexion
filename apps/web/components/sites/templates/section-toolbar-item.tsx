"use client";

import { IconButton } from "@systemcraft/design-system/components";
import { BookmarkPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { BuilderApi } from "../page-builder";
import type { BuilderSection } from "../page-builder-blocks";
import { useBuilderView } from "../page-builder/contexts";
import {
  SaveTemplateDialog,
  type SaveTemplateSource,
} from "./save-template-dialog";
import { stripSectionReferences } from "./template-logic";

/**
 * "Save as template" for the selected section's toolbar. The saved copy loses
 * form, timer and funnel step references; the dialog says how many.
 */
export function SaveSectionTemplateButton({
  api,
  section,
}: {
  api: BuilderApi;
  section: BuilderSection;
}) {
  const t = useTranslations("sites");
  const { document } = useBuilderView();
  const [source, setSource] = useState<SaveTemplateSource | null>(null);

  const open = () => {
    // Read the live section: the toolbar prop can be a render behind an edit.
    const live =
      api
        .getPage()
        ?.sections?.find((candidate) => candidate.id === section.id) ?? section;
    const { section: payload, report } = stripSectionReferences(live);
    setSource({ kind: "section", payload, report });
  };

  return (
    <>
      <IconButton
        size="icon-sm"
        label={t("templates.saveSection")}
        onClick={open}
      >
        <BookmarkPlusIcon className="size-3.5" />
      </IconButton>
      {source ? (
        <SaveTemplateDialog
          open
          onOpenChange={(next) => !next && setSource(null)}
          source={source}
          defaultName={section.name}
          siteKind={document.kind}
          onSaved={() => toast.success(t("templates.save.saved"))}
        />
      ) : null}
    </>
  );
}
