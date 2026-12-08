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
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  LockIcon,
  LockOpenIcon,
  Trash2Icon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useContext, useId } from "react";
import { MergeInput, MergeTextarea } from "@/components/ui/merge-fields";
import { marketingAreaRoute } from "@/lib/routes";
import {
  buildButtonContentWithTokens,
  parseButtonContentWithTokens,
  urlWithTokensAsText,
} from "@/lib/sites/merge-publish";
import {
  findMergeTokensInUrlOrigin,
  sanitizeSiteUrl,
  type StyleBreakpoint,
  type StylePropId,
} from "@systemcraft/shared";
import {
  findBlockLocation,
  setStepLink,
  type BuilderBlock,
  type BuilderPage,
} from "../page-builder-blocks";
import { blockLayerName, isBlockLocked } from "../page-builder-content";
import { columnSlots, patchSettings } from "../page-builder-state";
import {
  deviceBreakpoint,
  setVisibleAt,
  visibilityMap,
  type Device,
  type StyleSettingsRecord,
} from "../page-builder-style";
import { useBlockLabel } from "./block-meta";
import { BookingWidgetField } from "./booking-field";
import { PanelSection } from "./controls";
import {
  BuilderDataContext,
  useBuilderActions,
  useBuilderView,
} from "./contexts";
import { FaqEditor, LogosEditor } from "./list-editors";
import { ResponsiveNotice, StyleField } from "./style-panel";
import { useDraft } from "./use-draft";

const BLOCK_STYLE_FIELDS: readonly StylePropId[] = [
  "color",
  "fontSize",
  "align",
  "background",
  "padding",
  "margin",
  "radius",
  "width",
];

/** Same rule the publisher applies to image and video sources. */
function safeMediaUrl(value: string): boolean {
  return (
    value.startsWith("https://") ||
    (value.startsWith("/") && !value.startsWith("//"))
  );
}

function UrlField({
  id,
  label,
  value,
  placeholder,
  onChange,
  validate,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  validate: (value: string) => boolean;
}) {
  const t = useTranslations("sites");
  const trimmed = value.trim();
  // A merge field in the scheme or domain would let data pick where a link goes.
  const originToken = findMergeTokensInUrlOrigin(trimmed).length > 0;
  // Merge fields are judged by the fixed part of the address around them.
  const invalid =
    trimmed !== "" && (originToken || !validate(urlWithTokensAsText(trimmed)));
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <MergeInput
        id={id}
        value={value}
        placeholder={placeholder ?? "https://example.com/media"}
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onValueChange={onChange}
      />
      {invalid ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {originToken
            ? t("builder.merge.urlOrigin")
            : t("builder.inspector.urlInvalid")}
        </p>
      ) : null}
    </Field>
  );
}

export function BlockContentTab({
  block,
  page,
}: {
  block: BuilderBlock;
  page: BuilderPage;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const actions = useBuilderActions();
  const { document, device } = useBuilderView();
  const data = useContext(BuilderDataContext);
  const setSettings = (patch: Record<string, string | undefined>) =>
    actions.setBlockSettings(block.id, patchSettings(block.settings, patch));
  const setContent = (content: string) =>
    actions.updateBlock(block.id, { content });
  const setting = (key: string) => block.settings[key] ?? "";

  switch (block.type) {
    case "heading":
    case "text":
      return (
        <Field>
          <FieldLabel htmlFor={`${id}-content`}>
            {t("builder.content")}
          </FieldLabel>
          <MergeTextarea
            id={`${id}-content`}
            rows={block.type === "heading" ? 2 : 5}
            value={block.content}
            onValueChange={setContent}
          />
        </Field>
      );
    case "button": {
      const { url, label } = parseButtonContentWithTokens(block.content);
      const hasStep = Boolean(block.settings["stepId"]);
      return (
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-label`}>
              {t("builder.inspector.buttonLabel")}
            </FieldLabel>
            <MergeInput
              id={`${id}-label`}
              value={label}
              onValueChange={(value) =>
                setContent(buildButtonContentWithTokens(url, value))
              }
            />
          </Field>
          <UrlField
            id={`${id}-link`}
            label={t("builder.inspector.buttonLink")}
            value={url}
            placeholder="https://example.com"
            validate={(value) => /^https?:\/\/\S+$/.test(value)}
            onChange={(value) =>
              setContent(buildButtonContentWithTokens(value, label))
            }
          />
          {!url && !hasStep ? (
            <p className="text-xs text-muted-foreground" role="note">
              {t("builder.inspector.buttonNoLink")}
            </p>
          ) : null}
          {document.kind === "funnels" ? (
            <Field>
              <FieldLabel htmlFor={`${id}-step`}>
                {t("builder.funnelStep")}
              </FieldLabel>
              <Select
                value={block.settings["stepId"] ?? ""}
                onValueChange={(value) =>
                  actions.setBlockSettings(
                    block.id,
                    setStepLink(block, value ?? "").settings,
                  )
                }
              >
                <SelectTrigger id={`${id}-step`}>
                  <SelectValue placeholder={t("builder.noFunnelStep")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">{t("builder.noFunnelStep")}</SelectItem>
                  {document.steps
                    .filter((step) => step.id !== page.id)
                    .map((step) => (
                      <SelectItem key={step.id} value={step.id}>
                        {step.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t("builder.funnelStepHint")}
              </p>
            </Field>
          ) : null}
        </div>
      );
    }
    case "image":
    case "video":
      return (
        <div className="flex flex-col gap-4">
          <UrlField
            id={`${id}-url`}
            label={t("builder.mediaUrl")}
            value={setting("url")}
            validate={safeMediaUrl}
            onChange={(value) => setSettings({ url: value })}
          />
          {block.type === "image" ? (
            <Field>
              <FieldLabel htmlFor={`${id}-alt`}>
                {t("builder.altText")}
              </FieldLabel>
              <MergeInput
                id={`${id}-alt`}
                value={block.content}
                onValueChange={setContent}
              />
            </Field>
          ) : null}
        </div>
      );
    case "spacer":
      return (
        <StyleField
          prop="height"
          label={t("builder.spacerHeight")}
          settings={block.settings}
          scope="spacer"
          breakpoint={deviceBreakpoint(device)}
          defaultValue="32"
          onSettings={(next) => actions.setBlockSettings(block.id, next)}
        />
      );
    case "divider":
      return (
        <p className="text-xs text-muted-foreground">
          {t("builder.inspector.noContent")}
        </p>
      );
    case "booking":
      return (
        <BookingWidgetField
          value={setting("widgetId")}
          onChange={(widgetId) => setSettings({ widgetId })}
        />
      );
    case "form":
      return (
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-form`}>
              {t("builder.choosePublishedForm")}
            </FieldLabel>
            <Select
              value={setting("formId")}
              onValueChange={(value) => setSettings({ formId: value ?? "" })}
            >
              <SelectTrigger id={`${id}-form`}>
                <SelectValue placeholder={t("builder.choosePublishedForm")} />
              </SelectTrigger>
              <SelectContent>
                {data.forms
                  .filter((form) => form.status === "published")
                  .map((form) => (
                    <SelectItem key={form.id} value={form.id}>
                      {form.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-heading`}>
              {t("builder.inspector.formHeading")}
            </FieldLabel>
            <MergeInput
              id={`${id}-heading`}
              value={block.content}
              onValueChange={setContent}
            />
          </Field>
        </div>
      );
    case "countdown": {
      const timerItems = data.timers.map((timer) => ({
        value: timer.id,
        label: timer.name,
      }));
      const noTimers =
        data.features.countdownTimers &&
        !data.timersLoading &&
        timerItems.length === 0;
      return (
        <Field>
          <FieldLabel htmlFor={`${id}-timer`}>
            {t("builder.countdownFallback")}
          </FieldLabel>
          <Select
            items={timerItems}
            value={setting("timerId")}
            onValueChange={(value) => setSettings({ timerId: value ?? "" })}
          >
            <SelectTrigger id={`${id}-timer`}>
              <SelectValue
                placeholder={
                  data.timersLoading
                    ? t("builder.countdownLoading")
                    : t("builder.chooseTimer")
                }
              />
            </SelectTrigger>
            <SelectContent>
              {timerItems.map((timer) => (
                <SelectItem key={timer.value} value={timer.value}>
                  {timer.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {noTimers ? (
            <p className="text-xs text-muted-foreground">
              {t("builder.countdownNoTimers")}{" "}
              <Link
                href={marketingAreaRoute("countdown-timers")}
                target="_blank"
                rel="noopener"
                className="underline underline-offset-2"
              >
                {t("builder.createTimer")}
              </Link>
            </p>
          ) : null}
        </Field>
      );
    }
    case "popup":
      return (
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-trigger`}>
              {t("builder.inspector.popupButton")}
            </FieldLabel>
            <MergeInput
              id={`${id}-trigger`}
              value={block.content}
              onValueChange={setContent}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-title`}>
              {t("builder.inspector.popupTitle")}
            </FieldLabel>
            <MergeInput
              id={`${id}-title`}
              value={setting("title")}
              onValueChange={(value) => setSettings({ title: value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-message`}>
              {t("builder.inspector.popupMessage")}
            </FieldLabel>
            <MergeTextarea
              id={`${id}-message`}
              rows={3}
              value={setting("message")}
              onValueChange={(value) => setSettings({ message: value })}
            />
          </Field>
        </div>
      );
    case "testimonial":
      return (
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-quote`}>
              {t("builder.inspector.quote")}
            </FieldLabel>
            <MergeTextarea
              id={`${id}-quote`}
              rows={4}
              value={block.content}
              onValueChange={setContent}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor={`${id}-author`}>
                {t("builder.inspector.author")}
              </FieldLabel>
              <MergeInput
                id={`${id}-author`}
                value={setting("author")}
                onValueChange={(value) => setSettings({ author: value })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-role`}>
                {t("builder.inspector.role")}
              </FieldLabel>
              <MergeInput
                id={`${id}-role`}
                value={setting("role")}
                onValueChange={(value) => setSettings({ role: value })}
              />
            </Field>
          </div>
          <UrlField
            id={`${id}-avatar`}
            label={t("builder.inspector.avatar")}
            value={setting("avatar")}
            validate={(value) => sanitizeSiteUrl(value) !== null}
            onChange={(value) => setSettings({ avatar: value })}
          />
        </div>
      );
    case "faq":
      return <FaqEditor content={block.content} onChange={setContent} />;
    case "logos":
      return (
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-caption`}>
              {t("builder.inspector.logosCaption")}
            </FieldLabel>
            <MergeInput
              id={`${id}-caption`}
              value={block.content}
              onValueChange={setContent}
            />
          </Field>
          <LogosEditor
            urls={setting("urls")}
            onChange={(urls) => setSettings({ urls })}
          />
        </div>
      );
    default:
      return null;
  }
}

export function BlockStyleTab({
  block,
  breakpoint,
}: {
  block: BuilderBlock;
  breakpoint: StyleBreakpoint;
}) {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const scope = block.type === "spacer" ? "spacer" : "block";
  const onSettings = (next: StyleSettingsRecord) =>
    actions.setBlockSettings(block.id, next);
  const common = {
    settings: block.settings,
    scope,
    breakpoint,
    onSettings,
  } as const;
  const labels: Record<string, string> = {
    color: t("builder.inspector.textColor"),
    fontSize: t("builder.fontSize"),
    align: t("builder.align"),
    background: t("common.background"),
    padding: t("builder.padding"),
    margin: t("builder.inspector.margin"),
    radius: t("builder.inspector.radius"),
    width: t("builder.inspector.width"),
  };
  if (block.type === "spacer") {
    return (
      <>
        <ResponsiveNotice
          breakpoint={breakpoint}
          settings={block.settings}
          scope={scope}
          onSettings={onSettings}
        />
        <PanelSection>
          <StyleField
            {...common}
            prop="height"
            label={t("builder.spacerHeight")}
            defaultValue="32"
          />
          <StyleField {...common} prop="margin" label={labels.margin!} />
        </PanelSection>
      </>
    );
  }
  const group = (props: StylePropId[], title: string) => (
    <PanelSection title={title}>
      {props.map((prop) => (
        <StyleField key={prop} {...common} prop={prop} label={labels[prop]!} />
      ))}
    </PanelSection>
  );
  return (
    <>
      <ResponsiveNotice
        breakpoint={breakpoint}
        settings={block.settings}
        scope={scope}
        onSettings={onSettings}
      />
      {group(
        BLOCK_STYLE_FIELDS.filter((prop) =>
          ["color", "fontSize", "align"].includes(prop),
        ) as StylePropId[],
        t("builder.inspector.typography"),
      )}
      {group(
        ["background", "radius", "width"],
        t("builder.inspector.appearance"),
      )}
      {group(["padding", "margin"], t("builder.inspector.spacing"))}
    </>
  );
}

export function VisibilityControls({
  settings,
  scope,
  onSettings,
}: {
  settings: StyleSettingsRecord;
  scope: "block" | "section" | "spacer";
  onSettings: (next: StyleSettingsRecord) => void;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const visibility = visibilityMap(settings, scope);
  const devices: readonly Device[] = ["desktop", "tablet", "phone"];
  return (
    <div className="flex flex-col gap-2.5">
      {devices.map((device) => (
        <div key={device} className="flex items-center justify-between gap-3">
          <label htmlFor={`${id}-${device}`} className="text-sm">
            {t("builder.responsive.showOn", {
              device: t(`editor.device.${device}`),
            })}
          </label>
          <Switch
            id={`${id}-${device}`}
            checked={visibility[device]}
            onCheckedChange={(checked) =>
              onSettings(
                setVisibleAt(
                  settings,
                  device === "desktop" ? "base" : device,
                  checked,
                  scope,
                ),
              )
            }
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        {t("builder.responsive.visibilityHint")}
      </p>
    </div>
  );
}

export function BlockAdvancedTab({
  block,
  page,
}: {
  block: BuilderBlock;
  page: BuilderPage;
}) {
  const t = useTranslations("sites");
  const id = useId();
  const actions = useBuilderActions();
  const blockLabel = useBlockLabel();
  const location = findBlockLocation(page, block.id);
  const slots = columnSlots(page);
  const locked = isBlockLocked(block);
  const scope = block.type === "spacer" ? "spacer" : "block";
  const name = blockLabel(block.type);
  const { draft, setDraft, revert } = useDraft(
    block.settings["layerName"] ?? "",
  );
  return (
    <>
      <PanelSection title={t("builder.responsive.visibility")}>
        <VisibilityControls
          settings={block.settings}
          scope={scope}
          onSettings={(next) => actions.setBlockSettings(block.id, next)}
        />
      </PanelSection>
      <PanelSection title={t("builder.inspector.organize")}>
        <Field>
          <FieldLabel htmlFor={`${id}-layer`}>
            {t("builder.layersPanel.layerName")}
          </FieldLabel>
          <Input
            id={`${id}-layer`}
            value={draft}
            placeholder={blockLayerName(block, name)}
            maxLength={60}
            onChange={(event) => {
              setDraft(event.target.value);
              actions.renameLayer("block", block.id, event.target.value);
            }}
            onBlur={revert}
          />
        </Field>
        {slots.length > 1 ? (
          <Field>
            <FieldLabel htmlFor={`${id}-column`}>
              {t("builder.moveBlockToColumn")}
            </FieldLabel>
            <Select
              value={location?.columnId ?? ""}
              onValueChange={(value) => {
                const slot = slots.find(
                  (candidate) => candidate.columnId === value,
                );
                if (slot)
                  actions.moveBlockTo(block.id, {
                    sectionId: slot.sectionId,
                    columnId: slot.columnId,
                  });
              }}
            >
              <SelectTrigger id={`${id}-column`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {slots.map((slot) => (
                  <SelectItem key={slot.columnId} value={slot.columnId}>
                    {slot.sectionIndex + 1}.{" "}
                    {t("builder.columnNumber", {
                      number: slot.columnIndex + 1,
                    })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor={`${id}-lock`}
            className="flex items-center gap-1.5 text-sm"
          >
            {locked ? (
              <LockIcon className="size-3.5" />
            ) : (
              <LockOpenIcon className="size-3.5" />
            )}
            {t("builder.layersPanel.lock")}
          </label>
          <Switch
            id={`${id}-lock`}
            checked={locked}
            onCheckedChange={() => actions.toggleLock(block.id)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t("builder.layersPanel.lockHint")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => actions.moveBlock(block.id, -1)}
          >
            <ArrowUpIcon /> {t("common.moveUp")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => actions.moveBlock(block.id, 1)}
          >
            <ArrowDownIcon /> {t("common.moveDown")}
          </Button>
          <span
            role="status"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {t("builder.position", {
              current: (location?.index ?? 0) + 1,
              total: location?.blocks.length ?? 0,
            })}
          </span>
        </div>
      </PanelSection>
      <PanelSection title={t("builder.inspector.actions")}>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => actions.duplicateBlock(block.id)}
          >
            <CopyPlusIcon /> {t("builder.duplicateBlock", { name })}
          </Button>
          <Button size="sm" variant="outline" onClick={actions.copySelection}>
            <CopyIcon /> {t("builder.shortcuts.copy")}
          </Button>
          <PasteButton />
          <Button
            size="sm"
            variant="destructive"
            disabled={locked}
            onClick={() => actions.removeBlock(block.id)}
          >
            <Trash2Icon /> {t("builder.deleteBlock", { name })}
          </Button>
        </div>
      </PanelSection>
    </>
  );
}

function PasteButton() {
  const t = useTranslations("sites");
  const actions = useBuilderActions();
  const { hasClipboard } = useBuilderView();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={!hasClipboard}
      onClick={actions.pasteSelection}
    >
      <ClipboardPasteIcon /> {t("builder.shortcuts.paste")}
    </Button>
  );
}
