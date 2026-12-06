"use client";

import {
  Button,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@systemcraft/design-system/components";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { SiteDocument } from "@systemcraft/shared";
import {
  PORTAL_LANGUAGES,
  portalLanguage,
  safeBrandColor,
  type PortalLanguage,
} from "@/lib/sites/portal-ui";

/** Shown in the swatch when no brand color is set. */
const NEUTRAL_SWATCH = "#18181b";

export type PortalSettingsValues = {
  branding: Record<string, string>;
  language: PortalLanguage;
  chatWidget: boolean;
};

/**
 * Edits the portal's branding on the editor's own draft, so the editor's
 * version fence, undo history and autosave all see the same document. (Writing
 * through a separate endpoint left the draft stale: the next autosave of any
 * other edit then reverted the branding.)
 */
export function PortalSettingsTab({
  document,
  onApply,
  saving,
  unsaved,
}: {
  document: SiteDocument;
  /** Commits the values to the draft and saves it. */
  onApply: (values: PortalSettingsValues) => void;
  saving: boolean;
  unsaved: boolean;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const saved = document.kind === "clientPortal" ? document : null;
  const savedBranding = saved?.branding ?? {};
  const initial = {
    name: savedBranding.name ?? "",
    color: safeBrandColor(savedBranding.color) ?? "",
    language: portalLanguage(saved?.language) ?? "en",
    showChat: saved?.chatWidget ?? true,
  };
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const [language, setLanguage] = useState<PortalLanguage>(initial.language);
  const [showChat, setShowChat] = useState(initial.showChat);
  const [applied, setApplied] = useState(false);

  // Follow the draft when it changes underneath the form (undo, "load latest").
  const initialKey = JSON.stringify(initial);
  const [seenKey, setSeenKey] = useState(initialKey);
  if (seenKey !== initialKey) {
    setSeenKey(initialKey);
    setName(initial.name);
    setColor(initial.color);
    setLanguage(initial.language);
    setShowChat(initial.showChat);
  }

  const dirty =
    name !== initial.name ||
    color !== initial.color ||
    language !== initial.language ||
    showChat !== initial.showChat;

  const apply = () => {
    // Keep branding keys this form doesn't edit (logo and so on).
    const branding: Record<string, string> = { ...savedBranding };
    if (name.trim()) branding.name = name.trim();
    else delete branding.name;
    if (color) branding.color = color;
    else delete branding.color;
    setApplied(true);
    onApply({ branding, language, chatWidget: showChat });
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <form
        className="grid max-w-xl gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && !saving) apply();
        }}
      >
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>
            {t("portal.portalName")}
          </FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-color`}>
            {t("portal.brandColor")}
          </FieldLabel>
          <div className="flex items-center gap-2">
            <Input
              id={`${id}-color`}
              type="color"
              className="h-9 w-16 p-1"
              value={color || NEUTRAL_SWATCH}
              onChange={(event) => setColor(event.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              {color || t("portal.brandColorDefault")}
            </span>
            {color ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setColor("")}
              >
                {t("portal.resetColor")}
              </Button>
            ) : null}
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-language`}>
            {t("portal.language")}
          </FieldLabel>
          <Select
            value={language}
            onValueChange={(value) => setLanguage(value as PortalLanguage)}
          >
            <SelectTrigger id={`${id}-language`} className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PORTAL_LANGUAGES.map((code) => (
                <SelectItem key={code} value={code}>
                  {t(`portal.languages.${code}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="flex items-center justify-between gap-3 text-sm">
          <label htmlFor={`${id}-chat`}>{t("portal.showChat")}</label>
          <Switch
            id={`${id}-chat`}
            checked={showChat}
            onCheckedChange={setShowChat}
          />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!dirty || saving}>
            {saving ? t("common.saving") : t("portal.saveSettings")}
          </Button>
          {applied && !dirty && !unsaved && !saving ? (
            <span className="text-sm text-muted-foreground" role="status">
              {t("common.saved")}
            </span>
          ) : null}
        </div>
      </form>
      <p className="text-xs text-muted-foreground">
        {t("portal.mobilePlanned")}
      </p>
    </div>
  );
}
