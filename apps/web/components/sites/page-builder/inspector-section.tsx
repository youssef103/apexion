"use client";

import {
  Button,
  Field,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { StyleBreakpoint } from "@systemcraft/shared";
import type { BuilderSection } from "../page-builder-blocks";
import type { StyleSettingsRecord } from "../page-builder-style";
import { PanelSection, Segmented } from "./controls";
import { useBuilderActions, useBuilderView } from "./contexts";
import { VisibilityControls } from "./inspector-block";
import { ResponsiveNotice, StyleField } from "./style-panel";
import { useDraft } from "./use-draft";

export function SectionLayoutTab({
  section,
  breakpoint,
}: {
  section: BuilderSection;
  breakpoint: StyleBreakpoint;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const actions = useBuilderActions();
  const { draft, setDraft, revert } = useDraft(section.name);
  const onSettings = (next: StyleSettingsRecord) => actions.setSectionSettings(section.id, next);
  const common = { settings: section.settings ?? {}, scope: "section", breakpoint, onSettings } as const;
  return (
    <>
      <PanelSection>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>{t("builder.sectionName")}</FieldLabel>
          <Input
            id={`${id}-name`}
            value={draft}
            maxLength={120}
            aria-invalid={draft.trim() === "" || undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              if (event.target.value.trim()) actions.renameSection(section.id, event.target.value);
            }}
            onBlur={revert}
          />
        </Field>
        <Field>
          <FieldLabel>{t("builder.columns")}</FieldLabel>
          <Segmented
            label={t("builder.columns")}
            value={String(section.columns.length) as "1"}
            options={(["1", "2", "3", "4"] as const).map((count) => ({
              value: count,
              label: t(`builder.columnCount.${count}`),
              icon: <span className="tabular-nums">{count}</span>,
            }))}
            onChange={(value) => {
              if (value) actions.setColumnCount(section.id, Number(value));
            }}
          />
        </Field>
      </PanelSection>
      <ResponsiveNotice breakpoint={breakpoint} settings={section.settings ?? {}} scope="section" onSettings={onSettings} />
      <PanelSection title={t("builder.inspector.layout")}>
        <StyleField {...common} prop="paddingY" label={t("builder.inspector.paddingY")} defaultValue="0" />
        <StyleField {...common} prop="gap" label={t("builder.inspector.gap")} defaultValue="24" />
        <StyleField {...common} prop="minHeight" label={t("builder.inspector.minHeight")} />
      </PanelSection>
      <PanelSection title={t("builder.inspector.backgroundImage")}>
        <StyleField {...common} prop="backgroundImage" label={t("builder.inspector.backgroundImageUrl")} />
      </PanelSection>
    </>
  );
}

export function SectionStyleTab({
  section,
  breakpoint,
}: {
  section: BuilderSection;
  breakpoint: StyleBreakpoint;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const onSettings = (next: StyleSettingsRecord) => actions.setSectionSettings(section.id, next);
  const common = { settings: section.settings ?? {}, scope: "section", breakpoint, onSettings } as const;
  return (
    <>
      <ResponsiveNotice breakpoint={breakpoint} settings={section.settings ?? {}} scope="section" onSettings={onSettings} />
      <PanelSection title={t("builder.inspector.typography")}>
        <StyleField {...common} prop="color" label={t("builder.sectionTextColor")} />
        <StyleField {...common} prop="fontSize" label={t("builder.fontSize")} />
        <StyleField {...common} prop="align" label={t("builder.align")} />
      </PanelSection>
      <PanelSection title={t("builder.inspector.appearance")}>
        <StyleField {...common} prop="background" label={t("builder.sectionBackground")} />
        <StyleField {...common} prop="radius" label={t("builder.inspector.radius")} />
      </PanelSection>
      <PanelSection title={t("builder.inspector.spacing")}>
        <StyleField {...common} prop="padding" label={t("builder.padding")} />
        <StyleField {...common} prop="margin" label={t("builder.inspector.margin")} />
      </PanelSection>
    </>
  );
}

export function SectionAdvancedTab({
  section,
  index,
  count,
}: {
  section: BuilderSection;
  index: number;
  count: number;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const { hasClipboard } = useBuilderView();
  return (
    <>
      <PanelSection title={t("builder.responsive.visibility")}>
        <VisibilityControls
          settings={section.settings ?? {}}
          scope="section"
          onSettings={(next) => actions.setSectionSettings(section.id, next)}
        />
      </PanelSection>
      <PanelSection title={t("builder.inspector.actions")}>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={index <= 0}
            onClick={() => actions.moveSection(section.id, -1)}
          >
            <ArrowUpIcon /> {t("common.moveUp")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={index >= count - 1}
            onClick={() => actions.moveSection(section.id, 1)}
          >
            <ArrowDownIcon /> {t("common.moveDown")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => actions.duplicateSection(section.id)}>
            <CopyPlusIcon /> {t("builder.duplicateSection")}
          </Button>
          <Button size="sm" variant="outline" onClick={actions.copySelection}>
            <CopyIcon /> {t("builder.shortcuts.copy")}
          </Button>
          <Button size="sm" variant="outline" disabled={!hasClipboard} onClick={actions.pasteSelection}>
            <ClipboardPasteIcon /> {t("builder.shortcuts.paste")}
          </Button>
          <Button size="sm" variant="destructive" onClick={() => actions.removeSection(section.id)}>
            <Trash2Icon /> {t("builder.deleteSection")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("builder.inspector.deleteSectionHint")}</p>
      </PanelSection>
    </>
  );
}

export function ColumnPanel({
  section,
  columnId,
}: {
  section: BuilderSection;
  columnId: string;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const index = section.columns.findIndex((column) => column.id === columnId);
  const column = section.columns[index];
  if (!column) return null;
  return (
    <PanelSection>
      <p className="text-xs text-muted-foreground">
        {t("builder.columnNumber", { number: index + 1 })} ·{" "}
        {t("builder.elements", { count: column.blocks.length })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={index <= 0}
          onClick={() => actions.moveColumn(section.id, column.id, -1)}
        >
          <ArrowLeftIcon aria-hidden /> {t("builder.moveColumnLeft")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={index >= section.columns.length - 1}
          onClick={() => actions.moveColumn(section.id, column.id, 1)}
        >
          {t("builder.moveColumnRight")} <ArrowRightIcon aria-hidden />
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => actions.addBlock("text", { sectionId: section.id, columnId: column.id })}
        >
          <PlusIcon /> {t("builder.block.text")}
        </Button>
        {section.columns.length > 1 ? (
          <Button
            size="sm"
            variant="destructive"
            onClick={() => actions.deleteColumn(section.id, column.id)}
          >
            <Trash2Icon /> {t("builder.deleteColumn")}
          </Button>
        ) : null}
      </div>
    </PanelSection>
  );
}
