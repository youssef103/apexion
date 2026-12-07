"use client";

import {
  Badge,
  Button,
  IconButton,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import {
  ArrowLeftIcon,
  CheckIcon,
  EyeIcon,
  ExternalLinkIcon,
  Redo2Icon,
  SaveIcon,
  Undo2Icon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import type { SiteKind } from "@systemcraft/shared";
import { previewControls } from "@/lib/sites/preview";
import { AreaIcon } from "../sites-ui";
import { PreviewLink } from "./preview-link";
import { SaveStatus } from "./save-status";
import type { SaveIndicator } from "./save-state";

// Static on purpose: sniffing the platform during render would mismatch SSR markup.
const mod = "Ctrl/⌘+";

/** Top bar of the editor: identity, save state, history, preview and publish. */
export function EditorHeader({
  area,
  backHref,
  name,
  onNameChange,
  indicator,
  savedAt,
  dirty,
  publishable,
  publishState,
  previewPath,
  livePath,
  onFlushForPreview,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  onOpenPublish,
  publishing,
  autosave,
  onAutosaveChange,
  autosaveAllowed,
  extra,
}: {
  area: SiteKind;
  backHref: string;
  name: string;
  onNameChange: (name: string) => void;
  indicator: SaveIndicator;
  savedAt: string;
  dirty: boolean;
  publishable: boolean;
  publishState: "draft" | "live" | "changed";
  /** Same-origin address of the draft preview. */
  previewPath: string;
  /** Public address of the published page. */
  livePath: string;
  /** Saves pending edits so the preview shows what the editor shows. */
  onFlushForPreview: () => Promise<boolean>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onOpenPublish: () => void;
  publishing: boolean;
  autosave: boolean;
  onAutosaveChange: (value: boolean) => void;
  autosaveAllowed: boolean;
  /** Extra controls placed before Save (for example Connect domain). */
  extra?: ReactNode;
}) {
  const t = useTranslations("sites");
  const autosaveId = useId();
  const nameMissing = name.trim().length === 0;
  const controls = previewControls(area, publishState);
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <IconButton
        label={t("common.back")}
        size="icon"
        nativeButton={false}
        render={<Link href={backHref} />}
      >
        <ArrowLeftIcon />
      </IconButton>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground ring-1 ring-foreground/5">
        <AreaIcon kind={area} className="size-5" />
      </span>
      <Input
        aria-label={t("common.title")}
        aria-invalid={nameMissing || undefined}
        value={name}
        maxLength={200}
        onChange={(event) => onNameChange(event.target.value)}
        className="max-w-md min-w-40 flex-1 font-medium sm:flex-none sm:basis-80"
      />
      {publishable ? (
        <Badge variant={publishState === "live" ? "default" : "secondary"}>
          {t(`editor.state.${publishState}`)}
        </Badge>
      ) : null}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <SaveStatus indicator={indicator} savedAt={savedAt} onRetry={onSave} />
        {autosaveAllowed ? (
          <label
            htmlFor={autosaveId}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Switch
              id={autosaveId}
              size="sm"
              checked={autosave}
              onCheckedChange={onAutosaveChange}
            />
            {t("editor.autosave")}
          </label>
        ) : null}
        <IconButton
          label={t("editor.undoShortcut", { shortcut: `${mod}Z` })}
          onClick={onUndo}
          disabled={!canUndo}
        >
          <Undo2Icon />
        </IconButton>
        <IconButton
          label={t("editor.redoShortcut", { shortcut: `${mod}Shift+Z` })}
          onClick={onRedo}
          disabled={!canRedo}
        >
          <Redo2Icon />
        </IconButton>
        {extra}
        {controls.preview ? (
          <PreviewLink
            href={previewPath}
            label={t("common.preview")}
            icon={<EyeIcon className="size-4" />}
            flush={
              dirty || indicator === "saving" ? onFlushForPreview : undefined
            }
          />
        ) : null}
        {controls.live ? (
          <PreviewLink
            href={livePath}
            label={t("editor.viewLive")}
            icon={<ExternalLinkIcon className="size-4" />}
          />
        ) : null}
        <Button
          variant="outline"
          onClick={onSave}
          disabled={!dirty || indicator === "saving"}
          title={t("editor.saveShortcut", { shortcut: `${mod}S` })}
        >
          <SaveIcon className="size-4" />{" "}
          {indicator === "saving" ? t("common.saving") : t("common.save")}
        </Button>
        {publishable ? (
          <Button onClick={onOpenPublish} disabled={publishing || nameMissing}>
            <CheckIcon className="size-4" />{" "}
            {publishing ? t("editor.publishing") : t("editor.publish")}
          </Button>
        ) : null}
      </div>
    </header>
  );
}
