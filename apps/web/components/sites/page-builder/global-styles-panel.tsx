"use client";

import {
  Button,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  GLOBAL_FONTS,
  GLOBAL_STYLE_KEYS,
  GLOBAL_STYLE_LIMITS,
  resolveGlobalStyle,
  sanitizeGlobalStyleValue,
} from "@systemcraft/shared";
import { useTranslations } from "next-intl";
import { useContext, useId } from "react";
import type { StyleSettingsRecord } from "../page-builder-style";
import {
  DEFAULT_PAGE_LANGUAGE,
  PAGE_LANGUAGES,
  PAGE_LANGUAGE_KEY,
  isRtlLanguage,
  sanitizePageLanguage,
  storedPageLanguage,
} from "../page-language";
import { ColorControl, NumberControl, PanelSection, StyleRow } from "./controls";
import { BuilderDataContext, useBuilderActions, useBuilderView } from "./contexts";

const state = (own: string | undefined) => ({
  own,
  effective: own,
  source: own === undefined ? null : ("base" as const),
  overridden: own !== undefined,
});

/** Site-wide typography, accent and layout: `global.*` keys in the document settings. */
export function GlobalStylesPanel() {
  const t = useTranslations("sites");
  const id = useId();
  const actions = useBuilderActions();
  const { document } = useBuilderView();
  const data = useContext(BuilderDataContext);
  const settings = document.settings as StyleSettingsRecord;
  const global = resolveGlobalStyle(settings);
  const boardId = settings["brandBoardId"] ?? "";
  const anySet = GLOBAL_STYLE_KEYS.some((key) => global[key] !== undefined);
  // The publisher only reads `global.lang` for funnels and websites.
  const hasLanguage = document.kind === "funnels" || document.kind === "websites";
  const storedLang = storedPageLanguage(settings[PAGE_LANGUAGE_KEY]);
  const pageLang = storedLang && storedLang !== DEFAULT_PAGE_LANGUAGE ? storedLang : undefined;
  const customLang =
    pageLang && !PAGE_LANGUAGES.some((language) => language.tag === pageLang) ? pageLang : null;
  const setPageLanguage = (raw: string | null) => {
    const value = sanitizePageLanguage(!raw || raw === "default" ? "" : raw);
    if (value !== null) actions.setDocumentSetting(PAGE_LANGUAGE_KEY, value);
  };

  const fontSelect = (key: "global.font" | "global.headingFont", label: string) => (
    <StyleRow
      label={label}
      htmlFor={`${id}-${key}`}
      state={state(global[key])}
      breakpoint="base"
      onReset={() => actions.setGlobalStyle(key, "")}
    >
      <Select
        value={global[key] ?? "default"}
        onValueChange={(value) => actions.setGlobalStyle(key, !value || value === "default" ? "" : value)}
      >
        <SelectTrigger id={`${id}-${key}`} className="h-8 w-full text-xs">
          <SelectValue placeholder={t("builder.global.fontDefault")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">{t("builder.global.fontDefault")}</SelectItem>
          {GLOBAL_FONTS.map((font) => (
            <SelectItem key={font.id} value={font.id}>
              <span style={{ fontFamily: font.stack }}>{font.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </StyleRow>
  );

  return (
    <>
      <PanelSection title={t("builder.global.typography")}>
        {fontSelect("global.font", t("builder.global.bodyFont"))}
        {fontSelect("global.headingFont", t("builder.global.headingFont"))}
        <p className="text-xs text-muted-foreground">{t("builder.global.fontHint")}</p>
      </PanelSection>
      <PanelSection title={t("builder.global.look")}>
        <StyleRow
          label={t("builder.global.accent")}
          htmlFor={`${id}-accent`}
          state={state(global["global.accent"])}
          breakpoint="base"
          onReset={() => actions.setGlobalStyle("global.accent", "")}
        >
          <ColorControl
            id={`${id}-accent`}
            label={t("builder.global.accent")}
            value={global["global.accent"] ?? ""}
            fallback="#2563eb"
            validate={(raw) => sanitizeGlobalStyleValue("global.accent", raw)}
            onChange={(value) => actions.setGlobalStyle("global.accent", value)}
          />
        </StyleRow>
        <StyleRow
          label={t("builder.global.buttonRadius")}
          htmlFor={`${id}-radius`}
          state={state(global["global.buttonRadius"])}
          breakpoint="base"
          onReset={() => actions.setGlobalStyle("global.buttonRadius", "")}
        >
          <NumberControl
            id={`${id}-radius`}
            label={t("builder.global.buttonRadius")}
            value={global["global.buttonRadius"] ?? ""}
            placeholder="12"
            unit="px"
            {...GLOBAL_STYLE_LIMITS.buttonRadius}
            onCommit={(n) => actions.setGlobalStyle("global.buttonRadius", n === null ? "" : String(n))}
          />
        </StyleRow>
        <StyleRow
          label={t("builder.global.contentWidth")}
          htmlFor={`${id}-width`}
          state={state(global["global.contentWidth"])}
          breakpoint="base"
          onReset={() => actions.setGlobalStyle("global.contentWidth", "")}
        >
          <NumberControl
            id={`${id}-width`}
            label={t("builder.global.contentWidth")}
            value={global["global.contentWidth"] ?? ""}
            placeholder="960"
            unit="px"
            step={20}
            {...GLOBAL_STYLE_LIMITS.contentWidth}
            onCommit={(n) => actions.setGlobalStyle("global.contentWidth", n === null ? "" : String(n))}
          />
        </StyleRow>
        {anySet ? (
          <Button
            size="xs"
            variant="outline"
            className="self-start"
            onClick={actions.resetGlobalStyles}
          >
            {t("builder.global.resetAll")}
          </Button>
        ) : null}
      </PanelSection>
      {hasLanguage ? (
        <PanelSection title={t("builder.global.language")}>
          <StyleRow
            label={t("builder.global.language")}
            htmlFor={`${id}-lang`}
            state={state(pageLang)}
            breakpoint="base"
            onReset={() => setPageLanguage("")}
          >
            <Select value={pageLang ?? "default"} onValueChange={setPageLanguage}>
              <SelectTrigger id={`${id}-lang`} className="h-8 w-full text-xs">
                <SelectValue placeholder={t("builder.global.languageDefault")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">{t("builder.global.languageDefault")}</SelectItem>
                {PAGE_LANGUAGES.filter((language) => language.tag !== DEFAULT_PAGE_LANGUAGE).map(
                  (language) => (
                    <SelectItem key={language.tag} value={language.tag}>
                      <span lang={language.tag}>{language.label}</span>
                    </SelectItem>
                  ),
                )}
                {customLang ? <SelectItem value={customLang}>{customLang}</SelectItem> : null}
              </SelectContent>
            </Select>
          </StyleRow>
          <p className="text-xs text-muted-foreground">
            {pageLang && isRtlLanguage(pageLang)
              ? t("builder.global.languageRtlHint")
              : t("builder.global.languageHint")}
          </p>
        </PanelSection>
      ) : null}
      {data.features.brandBoards ? (
        <PanelSection title={t("builder.brandBoard")}>
          <Field>
            <FieldLabel htmlFor={`${id}-board`}>{t("builder.brandBoard")}</FieldLabel>
            <Select
              value={boardId || "none"}
              onValueChange={(value) =>
                actions.setDocumentSetting("brandBoardId", !value || value === "none" ? "" : value)
              }
            >
              <SelectTrigger id={`${id}-board`} className="w-full">
                <SelectValue placeholder={t("builder.defaultStyles")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("builder.defaultStyles")}</SelectItem>
                {data.boards.map((board) => (
                  <SelectItem key={board.id} value={board.id}>
                    {board.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("builder.global.brandHint")}</p>
          </Field>
        </PanelSection>
      ) : null}
    </>
  );
}
