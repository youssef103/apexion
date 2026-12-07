"use client";

import {
  Badge,
  Button,
  Card,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  AlertTriangleIcon,
  AlignLeftIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CopyIcon,
  EyeOffIcon,
  HashIcon,
  MailIcon,
  MonitorIcon,
  PhoneIcon,
  PlusIcon,
  SmartphoneIcon,
  SquareCheckIcon,
  Trash2Icon,
  TypeIcon,
  XCircleIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSampleContact,
  type SiteDocument,
  type SiteField,
  type SiteSlide,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { createSiteMerger } from "@/lib/sites/merge-publish";
import {
  MergeInput,
  MergeTextarea,
  useMergeCatalog,
} from "@/components/ui/merge-fields";
import { captureSlidePath } from "@systemcraft/shared";
import {
  CAPTURE_FIELD_TYPES,
  CAPTURE_WIDTH_PRESETS,
  addCaptureField,
  addCaptureSlide,
  addQuizTier,
  captureIssues,
  captureSlideFields,
  captureTargetOptions,
  resolveCaptureFieldPreview,
  changeCaptureFieldType,
  clampScore,
  clampWidth,
  createCaptureField,
  deleteCaptureSlide,
  duplicateCaptureField,
  duplicateCaptureSlide,
  isValidQueryKey,
  moveCaptureField,
  moveCaptureFieldToSlide,
  moveCaptureSlide,
  optionPoints,
  parseOptionLines,
  quizScoringSummary,
  quizTierCoverage,
  removeCaptureField,
  sanitizeQueryKey,
  setCaptureFieldTarget,
  setCaptureSlideJump,
  slideIdOfField,
  supportsValidationRule,
  updateCaptureField,
  updateCaptureSlide,
  type CaptureDocument,
  type CaptureIssue,
} from "./capture-editor-logic";
import { sitesPressClass } from "./sites-ui";

const newId = () => crypto.randomUUID();

const TYPE_ICONS: Record<SiteField["type"], LucideIcon> = {
  text: TypeIcon,
  email: MailIcon,
  phone: PhoneIcon,
  textarea: AlignLeftIcon,
  select: ChevronDownIcon,
  checkbox: SquareCheckIcon,
  number: HashIcon,
  date: CalendarIcon,
};

type Device = "phone" | "desktop";

export function FormBuilder({
  document,
  onChange,
  activeFieldId,
  setActiveFieldId,
  activeSlideId,
  setActiveSlideId,
}: {
  document: Extract<SiteDocument, { kind: "forms" | "surveys" | "quizzes" }>;
  onChange: (next: SiteDocument) => void;
  activeFieldId: string | null;
  setActiveFieldId: (id: string | null) => void;
  activeSlideId: string | null;
  setActiveSlideId: (id: string | null) => void;
}) {
  const t = useTranslations("sites");
  const [device, setDevice] = useState<Device>("desktop");
  // Element ids to focus after the next render, first match wins. Reordering
  // moves DOM nodes and deleting removes them, and the browser drops focus to
  // the body in both cases.
  const focusTarget = useRef<string[] | null>(null);
  const focusNext = (...ids: string[]) => {
    focusTarget.current = ids;
  };

  useEffect(() => {
    const ids = focusTarget.current;
    if (!ids) return;
    focusTarget.current = null;
    for (const id of ids) {
      const target = window.document.getElementById(id);
      if (target && !(target as HTMLButtonElement).disabled) {
        target.focus();
        return;
      }
    }
  });

  const activeSlide =
    document.slides.find((slide) => slide.id === activeSlideId) ??
    (activeFieldId
      ? document.slides.find(
          (slide) => slide.id === slideIdOfField(document, activeFieldId),
        )
      : undefined) ??
    document.slides[0] ??
    null;
  const slideFields = captureSlideFields(document, activeSlide?.id ?? null);
  const active =
    document.fields.find((field) => field.id === activeFieldId) ??
    slideFields[0] ??
    null;
  const catalog = useMergeCatalog();
  const previewMerger = useMemo(
    () =>
      createSiteMerger({
        contact: buildSampleContact(catalog.customFields),
        customFields: catalog.customFields,
        customValues: catalog.customValues,
      }),
    [catalog.customFields, catalog.customValues],
  );
  const issues = useMemo(
    () => captureIssues(document, catalog),
    [document, catalog],
  );

  const commit = (next: CaptureDocument) => onChange(next);
  const makeSlide = (): SiteSlide => ({
    id: newId(),
    title: t("forms.slideTitle", { count: document.slides.length + 1 }),
    fieldIds: [],
    jumpTo: null,
    submitMessage: t("forms.defaultSubmitMessage"),
  });

  const addField = (field: SiteField) => {
    commit(
      addCaptureField(document, field, activeSlide?.id ?? null, makeSlide),
    );
    setActiveFieldId(field.id);
  };

  const selectField = (field: SiteField) => {
    setActiveFieldId(field.id);
    const slideId = slideIdOfField(document, field.id);
    if (slideId) setActiveSlideId(slideId);
  };

  const reorder = (field: SiteField, direction: -1 | 1) => {
    const next = moveCaptureField(document, field.id, direction);
    // At either end there is nothing to move, and a focus request left behind
    // would steal focus on the next unrelated render.
    if (next === document) return;
    focusNext(
      `${direction < 0 ? "up" : "down"}-${field.id}`,
      `${direction < 0 ? "down" : "up"}-${field.id}`,
      `pick-${field.id}`,
    );
    commit(next);
  };

  const duplicateField = (field: SiteField) => {
    const id = newId();
    commit(
      duplicateCaptureField(document, field.id, id, (label) =>
        t("forms.fieldCopy", { label }),
      ),
    );
    setActiveFieldId(id);
    focusNext(`pick-${id}`);
  };

  const deleteField = (field: SiteField) => {
    const index = slideFields.findIndex((item) => item.id === field.id);
    const neighbor = slideFields[index + 1] ?? slideFields[index - 1] ?? null;
    commit(removeCaptureField(document, field.id));
    setActiveFieldId(neighbor && neighbor.id !== field.id ? neighbor.id : null);
    focusNext(
      ...(neighbor ? [`pick-${neighbor.id}`] : []),
      "capture-add-field-first",
    );
  };

  const path = captureSlidePath(document.slides);
  const lastOnPath = path[path.length - 1] ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">{t("forms.addElements")}</h2>
        <p className="text-xs text-muted-foreground">{t("common.quickAdd")}</p>
        <div className="grid grid-cols-2 gap-2">
          {CAPTURE_FIELD_TYPES.map((type) => {
            const Icon = TYPE_ICONS[type];
            return (
              <Button
                key={type}
                id={
                  type === CAPTURE_FIELD_TYPES[0]
                    ? "capture-add-field-first"
                    : undefined
                }
                size="sm"
                variant="outline"
                className="justify-start"
                onClick={() =>
                  addField(
                    createCaptureField(newId(), type, t("forms.newField")),
                  )
                }
              >
                <Icon className="size-3.5" aria-hidden />
                {t(`forms.fieldType.${type}`)}
              </Button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("forms.addObjectFields")}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="justify-start"
          onClick={() =>
            addField({
              ...createCaptureField(newId(), "text", t("forms.contactName")),
              queryKey: "contact.name",
            })
          }
        >
          <PlusIcon className="size-3.5" aria-hidden /> {t("forms.contactName")}
        </Button>

        <div className="mt-2 border-t pt-3">
          <p className="mb-2 text-xs text-muted-foreground">
            {t("forms.slides")}
          </p>
          {document.slides.length === 0 ? (
            <p className="mb-2 text-xs text-muted-foreground">
              {t("forms.noSlides")}
            </p>
          ) : null}
          <ol className="flex flex-col gap-1">
            {document.slides.map((slide, index) => {
              const selected = activeSlide?.id === slide.id;
              const count = captureSlideFields(document, slide.id).filter(
                (field) => !field.hidden,
              ).length;
              return (
                <li key={slide.id}>
                  <button
                    type="button"
                    id={`slide-pick-${slide.id}`}
                    onClick={() => {
                      setActiveSlideId(slide.id);
                      setActiveFieldId(null);
                    }}
                    aria-current={selected ? "true" : undefined}
                    className={cn(
                      sitesPressClass,
                      "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-xs hover:bg-muted",
                      selected && "bg-muted font-medium",
                    )}
                  >
                    <span className="min-w-0 truncate">
                      {index + 1}. {slide.title}
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {t("forms.fieldCount", { count })}
                    </span>
                  </button>
                  {selected ? (
                    <div className="mt-1 flex items-center gap-0.5 ps-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        id={`slide-up-${slide.id}`}
                        disabled={index === 0}
                        aria-label={t("forms.moveSlideUp")}
                        onClick={() => {
                          focusNext(
                            `slide-up-${slide.id}`,
                            `slide-down-${slide.id}`,
                            `slide-pick-${slide.id}`,
                          );
                          commit(moveCaptureSlide(document, slide.id, -1));
                        }}
                      >
                        <ArrowUpIcon className="size-3" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        id={`slide-down-${slide.id}`}
                        disabled={index === document.slides.length - 1}
                        aria-label={t("forms.moveSlideDown")}
                        onClick={() => {
                          focusNext(
                            `slide-down-${slide.id}`,
                            `slide-up-${slide.id}`,
                            `slide-pick-${slide.id}`,
                          );
                          commit(moveCaptureSlide(document, slide.id, 1));
                        }}
                      >
                        <ArrowDownIcon className="size-3" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("forms.duplicateSlide")}
                        disabled={document.slides.length >= 50}
                        onClick={() => {
                          const next = duplicateCaptureSlide(
                            document,
                            slide.id,
                            newId,
                            (title) => t("forms.slideCopy", { title }),
                          );
                          commit(next);
                          const copy = next.slides[index + 1];
                          if (copy) {
                            setActiveSlideId(copy.id);
                            focusNext(`slide-pick-${copy.id}`);
                          }
                          setActiveFieldId(null);
                        }}
                      >
                        <CopyIcon className="size-3" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("forms.deleteSlide")}
                        disabled={document.slides.length <= 1}
                        onClick={() => {
                          // The previous slide inherits the deleted slide's fields.
                          const neighbour =
                            document.slides[index - 1] ??
                            document.slides[index + 1];
                          commit(deleteCaptureSlide(document, slide.id));
                          setActiveSlideId(neighbour?.id ?? null);
                          setActiveFieldId(null);
                          if (neighbour) {
                            focusNext(`slide-pick-${neighbour.id}`);
                          }
                        }}
                      >
                        <Trash2Icon className="size-3" />
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <Button
            size="sm"
            variant="ghost"
            className="mt-1"
            disabled={document.slides.length >= 50}
            onClick={() => {
              const slide = makeSlide();
              commit(addCaptureSlide(document, slide));
              setActiveSlideId(slide.id);
              setActiveFieldId(null);
              focusNext(`slide-pick-${slide.id}`);
            }}
          >
            <PlusIcon className="size-3.5" aria-hidden /> {t("forms.addSlide")}
          </Button>
        </div>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card className="min-h-80 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("common.preview")}</h2>
            <div
              role="group"
              aria-label={t("forms.previewSize")}
              className="flex gap-1 rounded-md bg-muted p-1"
            >
              {(["phone", "desktop"] as const).map((value) => {
                const Icon = value === "phone" ? SmartphoneIcon : MonitorIcon;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={device === value}
                    aria-label={t(`forms.device.${value}`)}
                    onClick={() => setDevice(value)}
                    className={cn(
                      sitesPressClass,
                      "rounded p-1.5",
                      device === value
                        ? "bg-background shadow-sm"
                        : "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                  </button>
                );
              })}
            </div>
          </div>

          {activeSlide ? (
            <Field className="mt-3">
              <FieldLabel htmlFor="captureeditor-slidetitle">
                {t("forms.slideName")}
              </FieldLabel>
              <MergeInput
                id="captureeditor-slidetitle"
                value={activeSlide.title}
                maxLength={120}
                aria-invalid={activeSlide.title.trim() === "" || undefined}
                onValueChange={(title) =>
                  commit(
                    updateCaptureSlide(document, activeSlide.id, { title }),
                  )
                }
              />
            </Field>
          ) : null}
          {activeSlide ? (
            <Field className="mt-3">
              <FieldLabel htmlFor="captureeditor-slidedescription">
                {t("forms.slideDescription")}
              </FieldLabel>
              <MergeTextarea
                id="captureeditor-slidedescription"
                value={activeSlide.description ?? ""}
                maxLength={500}
                rows={2}
                onValueChange={(description) =>
                  commit(
                    updateCaptureSlide(document, activeSlide.id, {
                      // An empty description is stored as none.
                      description: description === "" ? undefined : description,
                    }),
                  )
                }
              />
              <p className="text-xs text-muted-foreground">
                {t("forms.mergeHint")}
              </p>
            </Field>
          ) : null}

          <div
            className={cn(
              "mt-4 rounded-lg border bg-muted/30 p-5",
              device === "phone" && "mx-auto max-w-[360px]",
            )}
          >
            {slideFields.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {document.fields.length === 0
                  ? t("forms.addFieldHint")
                  : t("forms.emptySlideHint")}
              </p>
            ) : (
              <ul className="-mx-2 flex flex-wrap">
                {slideFields.map((field, index) => (
                  <PreviewItem
                    key={field.id}
                    field={resolveCaptureFieldPreview(
                      field,
                      previewMerger.text,
                    )}
                    selected={active?.id === field.id}
                    narrow={device === "phone"}
                    first={index === 0}
                    last={index === slideFields.length - 1}
                    onSelect={() => selectField(field)}
                    onMove={(direction) => reorder(field, direction)}
                    onDuplicate={() => duplicateField(field)}
                    onDelete={() => deleteField(field)}
                  />
                ))}
              </ul>
            )}
          </div>

          {activeSlide ? (
            <SlideFlow
              document={document}
              slide={activeSlide}
              isLast={lastOnPath === activeSlide.id}
              onChange={commit}
            />
          ) : null}
        </Card>

        {document.kind === "quizzes" ? (
          <QuizScoring document={document} onChange={onChange} />
        ) : null}
        <ChecksCard
          issues={issues}
          onJump={(issue) => {
            if (issue.fieldId) {
              const field = document.fields.find((f) => f.id === issue.fieldId);
              if (field) selectField(field);
            } else if (issue.slideId) {
              setActiveSlideId(issue.slideId);
              setActiveFieldId(null);
            }
          }}
        />
      </div>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">{t("forms.fieldSettings")}</h2>
        {active ? (
          <FieldSettings
            key={active.id}
            document={document}
            field={active}
            onUpdate={(field) => commit(updateCaptureField(document, field))}
            onMoveToSlide={(slideId) => {
              commit(moveCaptureFieldToSlide(document, active.id, slideId));
              setActiveSlideId(slideId);
            }}
            onMove={(direction) => reorder(active, direction)}
            onDuplicate={() => duplicateField(active)}
            onDelete={() => deleteField(active)}
          />
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("forms.selectField")}
          </p>
        )}
      </Card>
    </div>
  );
}

function PreviewControl({ field }: { field: SiteField }) {
  const t = useTranslations("sites");
  const box =
    "flex min-h-9 items-center rounded-lg border bg-background px-3 py-1.5 text-sm text-muted-foreground";
  switch (field.type) {
    case "textarea":
      return (
        <div className={cn(box, "min-h-20 items-start")}>
          {field.placeholder}
        </div>
      );
    case "select":
      return (
        <div className={cn(box, "justify-between")}>
          <span className="truncate">
            {field.options[0] ?? t("forms.noOptionsYet")}
          </span>
          <ChevronDownIcon className="size-4 shrink-0" aria-hidden />
        </div>
      );
    case "date":
      return (
        <div className={cn(box, "justify-between")}>
          <span>dd / mm / yyyy</span>
          <CalendarIcon className="size-4" aria-hidden />
        </div>
      );
    default:
      return <div className={box}>{field.placeholder}</div>;
  }
}

function PreviewItem({
  field,
  selected,
  narrow,
  first,
  last,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
}: {
  field: SiteField;
  selected: boolean;
  narrow: boolean;
  first: boolean;
  last: boolean;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("sites");
  const label = field.label.trim() || t("forms.newField");
  const align =
    field.alignment === "center"
      ? "text-center"
      : field.alignment === "right"
        ? "text-end"
        : "text-start";
  return (
    <li
      className="mb-3 min-w-0 px-2"
      style={{ width: narrow ? "100%" : `${clampWidth(field.width)}%` }}
    >
      <div
        className={cn(
          "relative rounded-lg p-2 text-sm",
          align,
          selected && "bg-background ring-2 ring-primary/60",
        )}
      >
        {field.hidden ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <EyeOffIcon className="size-3.5" aria-hidden />
            <span className="font-medium">{label}</span>
            <span>
              {field.queryKey
                ? t("forms.hiddenFrom", { key: field.queryKey })
                : t("forms.hiddenNoKey")}
            </span>
          </p>
        ) : field.type === "checkbox" ? (
          <div className="flex items-center gap-2">
            <span className="size-4 shrink-0 rounded border bg-background" />
            <span className="font-medium">
              {label}
              {field.required ? (
                <span className="text-destructive" aria-hidden>
                  {" *"}
                </span>
              ) : null}
            </span>
          </div>
        ) : (
          <>
            <span className="mb-1 block font-medium">
              {label}
              {field.required ? (
                <span className="text-destructive" aria-hidden>
                  {" *"}
                </span>
              ) : null}
            </span>
            <PreviewControl field={field} />
          </>
        )}
        <button
          type="button"
          id={`pick-${field.id}`}
          aria-pressed={selected}
          aria-label={t("forms.editField", { label })}
          onClick={onSelect}
          className={cn(sitesPressClass, "absolute inset-0 rounded-lg")}
        />
        {selected ? (
          <div className="absolute end-2 -top-3 z-10 flex gap-0.5 rounded-md border bg-background p-0.5 shadow-sm">
            <Button
              id={`up-${field.id}`}
              size="icon-xs"
              variant="ghost"
              disabled={first}
              aria-label={t("forms.moveFieldUp")}
              onClick={() => onMove(-1)}
            >
              <ArrowUpIcon className="size-3" />
            </Button>
            <Button
              id={`down-${field.id}`}
              size="icon-xs"
              variant="ghost"
              disabled={last}
              aria-label={t("forms.moveFieldDown")}
              onClick={() => onMove(1)}
            >
              <ArrowDownIcon className="size-3" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t("forms.duplicateField")}
              onClick={onDuplicate}
            >
              <CopyIcon className="size-3" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t("forms.deleteField")}
              onClick={onDelete}
            >
              <Trash2Icon className="size-3" />
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function SlideFlow({
  document,
  slide,
  isLast,
  onChange,
}: {
  document: CaptureDocument;
  slide: SiteSlide;
  isLast: boolean;
  onChange: (next: CaptureDocument) => void;
}) {
  const t = useTranslations("sites");
  const index = document.slides.findIndex((item) => item.id === slide.id);
  const later = document.slides.slice(index + 1);
  const brokenJump =
    slide.jumpTo !== null && !later.some((item) => item.id === slide.jumpTo);
  const items: Record<string, string> = { none: t("forms.nextSlide") };
  later.forEach((item, offset) => {
    items[item.id] = `${index + offset + 2}. ${item.title}`;
  });
  const pathText = captureSlidePath(document.slides)
    .map((id) => document.slides.findIndex((item) => item.id === id) + 1)
    .join(" → ");

  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field>
        <FieldLabel htmlFor="captureeditor-jump">
          {t("forms.jumpToSlide")}
        </FieldLabel>
        <Select
          items={items}
          value={brokenJump ? "none" : (slide.jumpTo ?? "none")}
          disabled={later.length === 0}
          onValueChange={(value) =>
            onChange(
              setCaptureSlideJump(
                document,
                slide.id,
                value === "none" ? null : (value as string),
              ),
            )
          }
        >
          <SelectTrigger id="captureeditor-jump" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("forms.nextSlide")}</SelectItem>
            {later.map((item, offset) => (
              <SelectItem key={item.id} value={item.id}>
                {index + offset + 2}. {item.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {brokenJump ? t("forms.jumpBroken") : t("forms.jumpHint")}
        </p>
      </Field>
      <Field>
        <FieldLabel htmlFor="captureeditor-submitmessage">
          {t("forms.onSubmitMessage")}
        </FieldLabel>
        <MergeTextarea
          id="captureeditor-submitmessage"
          value={slide.submitMessage}
          maxLength={1000}
          rows={2}
          onValueChange={(submitMessage) =>
            onChange(updateCaptureSlide(document, slide.id, { submitMessage }))
          }
        />
        <p className="text-xs text-muted-foreground">
          {isLast ? t("forms.messageFinal") : t("forms.messageNotFinal")}
        </p>
      </Field>
      {document.slides.length > 1 ? (
        <p className="text-xs text-muted-foreground sm:col-span-2">
          {t("forms.pathSummary", { path: pathText })}
        </p>
      ) : null}
    </div>
  );
}

function OptionsEditor({
  field,
  isQuiz,
  onUpdate,
}: {
  field: SiteField;
  isQuiz: boolean;
  onUpdate: (field: SiteField) => void;
}) {
  const t = useTranslations("sites");
  // The textarea keeps what was typed (blank lines included) while the stored
  // options stay trimmed and unique.
  const [draft, setDraft] = useState<string | null>(null);
  const stored = field.options.join("\n");
  const text =
    draft !== null && parseOptionLines(draft).join("\n") === stored
      ? draft
      : stored;
  return (
    <Field>
      <FieldLabel htmlFor="captureeditor-optionshint">
        {t("forms.optionsHint")}
      </FieldLabel>
      <Textarea
        id="captureeditor-optionshint"
        value={text}
        rows={5}
        aria-invalid={field.options.length === 0 || undefined}
        aria-describedby="captureeditor-optionsinfo"
        onChange={(event) => {
          setDraft(event.target.value);
          onUpdate({ ...field, options: parseOptionLines(event.target.value) });
        }}
      />
      <p
        id="captureeditor-optionsinfo"
        className={cn(
          "text-xs",
          field.options.length === 0
            ? "text-destructive"
            : "text-muted-foreground",
        )}
      >
        {field.options.length === 0
          ? t("forms.optionsRequired")
          : t("forms.optionsCount", { count: field.options.length })}
      </p>
      {isQuiz ? (
        <p className="text-xs text-muted-foreground">
          {t("forms.quizOptionsHint")}
          {field.options.length > 0
            ? ` ${t("forms.quizOptionsScored", {
                scored: field.options.filter((o) => optionPoints(o) !== null)
                  .length,
                total: field.options.length,
              })}`
            : ""}
        </p>
      ) : null}
    </Field>
  );
}

function FieldSettings({
  document,
  field,
  onUpdate,
  onMoveToSlide,
  onMove,
  onDuplicate,
  onDelete,
}: {
  document: CaptureDocument;
  field: SiteField;
  onUpdate: (field: SiteField) => void;
  onMoveToSlide: (slideId: string) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("sites");
  const labelEmpty = field.label.trim() === "";
  const keyInvalid = !isValidQueryKey(field.queryKey);
  const slideId = slideIdOfField(document, field.id);
  const noPlaceholder =
    field.type === "checkbox" ||
    field.type === "date" ||
    field.type === "select";

  const typeItems: Record<string, string> = {};
  for (const type of CAPTURE_FIELD_TYPES) {
    typeItems[type] = t(`forms.fieldType.${type}`);
  }
  const widths: number[] = [...CAPTURE_WIDTH_PRESETS];
  if (!widths.includes(field.width)) widths.push(field.width);
  widths.sort((a, b) => a - b);
  const widthItems: Record<string, string> = {};
  for (const width of widths) widthItems[String(width)] = `${width}%`;
  const slideItems: Record<string, string> = {};
  document.slides.forEach((slide, index) => {
    slideItems[slide.id] = `${index + 1}. ${slide.title}`;
  });
  const alignItems: Record<string, string> = {
    left: t("builder.left"),
    center: t("builder.center"),
    right: t("builder.right"),
  };
  const validationItems: Record<string, string> = {
    none: t("forms.validationNone"),
    email: t("forms.email"),
    phone: t("forms.phone"),
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="captureeditor-type">
          {t("forms.fieldTypeLabel")}
        </FieldLabel>
        <Select
          items={typeItems}
          value={field.type}
          onValueChange={(value) =>
            onUpdate(changeCaptureFieldType(field, value as SiteField["type"]))
          }
        >
          <SelectTrigger id="captureeditor-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CAPTURE_FIELD_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {t(`forms.fieldType.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="captureeditor-label">
          {t("common.label")}
        </FieldLabel>
        <MergeInput
          id="captureeditor-label"
          value={field.label}
          maxLength={120}
          aria-invalid={labelEmpty || undefined}
          aria-describedby={
            labelEmpty ? "captureeditor-label-error" : undefined
          }
          onValueChange={(label) => onUpdate({ ...field, label })}
        />
        {labelEmpty ? (
          <p
            id="captureeditor-label-error"
            role="alert"
            className="text-xs text-destructive"
          >
            {t("forms.labelRequired")}
          </p>
        ) : null}
      </Field>
      <Field>
        <FieldLabel htmlFor="captureeditor-helptext">
          {t("forms.helpText")}
        </FieldLabel>
        <MergeInput
          id="captureeditor-helptext"
          value={field.helpText ?? ""}
          maxLength={300}
          onValueChange={(helpText) =>
            onUpdate(
              helpText === "" ? omitHelpText(field) : { ...field, helpText },
            )
          }
        />
      </Field>
      <CrmFieldSelect field={field} onUpdate={onUpdate} />
      {noPlaceholder ? null : (
        <Field>
          <FieldLabel htmlFor="captureeditor-placeholder">
            {t("common.placeholder")}
          </FieldLabel>
          <Input
            id="captureeditor-placeholder"
            value={field.placeholder}
            maxLength={200}
            onChange={(e) =>
              onUpdate({ ...field, placeholder: e.target.value })
            }
          />
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="captureeditor-shortlabel">
          {t("forms.shortLabel")}
        </FieldLabel>
        <Input
          id="captureeditor-shortlabel"
          value={field.shortLabel}
          maxLength={60}
          onChange={(e) => onUpdate({ ...field, shortLabel: e.target.value })}
        />
      </Field>
      <label className="flex items-center justify-between text-sm">
        <span>{t("forms.required")}</span>
        <Switch
          checked={field.required}
          disabled={field.hidden}
          onCheckedChange={(checked) =>
            onUpdate({ ...field, required: checked })
          }
        />
      </label>
      <label className="flex items-center justify-between text-sm">
        <span>{t("forms.hidden")}</span>
        <Switch
          checked={field.hidden}
          onCheckedChange={(checked) =>
            onUpdate({
              ...field,
              hidden: checked,
              required: checked ? false : field.required,
            })
          }
        />
      </label>
      {field.hidden ? (
        <p className="text-xs text-muted-foreground">{t("forms.hiddenHint")}</p>
      ) : null}
      <Field>
        <FieldLabel htmlFor="captureeditor-querykey">
          {t("forms.queryKey")}
        </FieldLabel>
        <Input
          id="captureeditor-querykey"
          value={field.queryKey}
          maxLength={80}
          spellCheck={false}
          aria-invalid={keyInvalid || undefined}
          aria-describedby="captureeditor-querykey-hint"
          onChange={(e) =>
            onUpdate({ ...field, queryKey: sanitizeQueryKey(e.target.value) })
          }
        />
        <p
          id="captureeditor-querykey-hint"
          className={cn(
            "text-xs",
            keyInvalid ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {keyInvalid ? t("forms.queryKeyInvalid") : t("forms.queryKeyHint")}
        </p>
      </Field>
      {field.hidden ? null : (
        <>
          <Field>
            <FieldLabel htmlFor="captureeditor-widthpercent">
              {t("forms.widthPercent")}
            </FieldLabel>
            <Select
              items={widthItems}
              value={String(field.width)}
              onValueChange={(value) =>
                onUpdate({ ...field, width: clampWidth(Number(value)) })
              }
            >
              <SelectTrigger id="captureeditor-widthpercent" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {widths.map((width) => (
                  <SelectItem key={width} value={String(width)}>
                    {width}%
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="captureeditor-align">
              {t("builder.align")}
            </FieldLabel>
            <Select
              items={alignItems}
              value={field.alignment}
              onValueChange={(value) =>
                onUpdate({
                  ...field,
                  alignment: value as SiteField["alignment"],
                })
              }
            >
              <SelectTrigger id="captureeditor-align" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left">{t("builder.left")}</SelectItem>
                <SelectItem value="center">{t("builder.center")}</SelectItem>
                <SelectItem value="right">{t("builder.right")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </>
      )}
      {supportsValidationRule(field.type) ? (
        <Field>
          <FieldLabel htmlFor="captureeditor-validation">
            {t("forms.validation")}
          </FieldLabel>
          <Select
            items={validationItems}
            value={field.validation}
            onValueChange={(value) =>
              onUpdate({
                ...field,
                validation: value as SiteField["validation"],
              })
            }
          >
            <SelectTrigger id="captureeditor-validation" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("forms.validationNone")}</SelectItem>
              <SelectItem value="email">{t("forms.email")}</SelectItem>
              <SelectItem value="phone">{t("forms.phone")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      {field.type === "select" ? (
        <OptionsEditor
          field={field}
          isQuiz={document.kind === "quizzes"}
          onUpdate={onUpdate}
        />
      ) : null}
      {document.slides.length > 1 && slideId ? (
        <Field>
          <FieldLabel htmlFor="captureeditor-slide">
            {t("forms.onSlide")}
          </FieldLabel>
          <Select
            items={slideItems}
            value={slideId}
            onValueChange={(value) => onMoveToSlide(value as string)}
          >
            <SelectTrigger id="captureeditor-slide" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {document.slides.map((slide, index) => (
                <SelectItem key={slide.id} value={slide.id}>
                  {index + 1}. {slide.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="outline" onClick={() => onMove(-1)}>
          <ArrowUpIcon className="size-3" /> {t("common.moveUp")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onMove(1)}>
          <ArrowDownIcon className="size-3" /> {t("common.moveDown")}
        </Button>
        <Button size="sm" variant="outline" onClick={onDuplicate}>
          <CopyIcon className="size-3" /> {t("forms.duplicateField")}
        </Button>
        <Button variant="destructive" size="sm" onClick={onDelete}>
          <Trash2Icon className="size-3" /> {t("forms.deleteField")}
        </Button>
      </div>
    </div>
  );
}

function omitHelpText(field: SiteField): SiteField {
  const next: SiteField = { ...field };
  delete next.helpText;
  return next;
}

const NO_TARGET = "none";

/** Which CRM field this answer fills. Empty means the answer is only stored. */
function CrmFieldSelect({
  field,
  onUpdate,
}: {
  field: SiteField;
  onUpdate: (field: SiteField) => void;
}) {
  const t = useTranslations("sites");
  const tm = useTranslations("marketing");
  const catalog = useMergeCatalog();
  const options = useMemo(
    () => captureTargetOptions(catalog.groups),
    [catalog.groups],
  );
  const labelOf = (option: (typeof options)[number]) =>
    option.labelKey
      ? tm(`mergeFields.contact.${option.labelKey}`)
      : option.label;
  const items: Record<string, string> = { [NO_TARGET]: t("forms.crmNone") };
  for (const option of options) items[option.id] = labelOf(option);
  // A saved target that is no longer offered (a deleted custom field) stays
  // visible so the owner can see and clear it.
  const current = field.crmField;
  if (current && !(current in items)) {
    items[current] = t("forms.crmMissing", { target: current });
  }
  const standard = options.filter((option) => option.labelKey);
  const custom = options.filter((option) => !option.labelKey);

  return (
    <Field>
      <FieldLabel htmlFor="captureeditor-crmfield">
        {t("forms.crmField")}
      </FieldLabel>
      <Select
        items={items}
        value={current ?? NO_TARGET}
        onValueChange={(value) =>
          onUpdate(
            setCaptureFieldTarget(
              field,
              value === NO_TARGET ? null : (value as string),
            ),
          )
        }
      >
        <SelectTrigger id="captureeditor-crmfield" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_TARGET}>{t("forms.crmNone")}</SelectItem>
          {standard.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {labelOf(option)}
            </SelectItem>
          ))}
          {custom.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {labelOf(option)}
            </SelectItem>
          ))}
          {current && !options.some((option) => option.id === current) ? (
            <SelectItem value={current}>{items[current]}</SelectItem>
          ) : null}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{t("forms.crmHint")}</p>
    </Field>
  );
}

function ChecksCard({
  issues,
  onJump,
}: {
  issues: CaptureIssue[];
  onJump: (issue: CaptureIssue) => void;
}) {
  const t = useTranslations("sites");
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return (
    <Card className="p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {t("forms.checksTitle")}
        {issues.length > 0 ? (
          <Badge variant={errors > 0 ? "destructive" : "secondary"}>
            {issues.length}
          </Badge>
        ) : null}
      </h3>
      {issues.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2Icon className="size-4 text-emerald-600" aria-hidden />
          {t("forms.checksOk")}
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {issues.map((issue, index) => {
            const actionable = Boolean(issue.fieldId || issue.slideId);
            const Icon =
              issue.severity === "error" ? XCircleIcon : AlertTriangleIcon;
            const body = (
              <>
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    issue.severity === "error"
                      ? "text-destructive"
                      : "text-amber-600",
                  )}
                  aria-hidden
                />
                <span>
                  <span className="sr-only">
                    {t(`forms.severity.${issue.severity}`)}:{" "}
                  </span>
                  {t(`forms.issue.${issue.code}`, issue.params ?? {})}
                </span>
              </>
            );
            return (
              <li
                key={`${issue.code}-${issue.fieldId ?? issue.slideId ?? index}-${index}`}
              >
                {actionable ? (
                  <button
                    type="button"
                    onClick={() => onJump(issue)}
                    className={cn(
                      sitesPressClass,
                      "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted",
                    )}
                  >
                    {body}
                  </button>
                ) : (
                  <p className="flex items-start gap-2 px-2 py-1.5 text-sm">
                    {body}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function QuizScoring({
  document,
  onChange,
}: {
  document: Extract<SiteDocument, { kind: "quizzes" }>;
  onChange: (next: SiteDocument) => void;
}) {
  const t = useTranslations("sites");
  const summary = quizScoringSummary(document);
  const coverage = quizTierCoverage(document.tiers);
  const setTier = (
    index: number,
    patch: Partial<(typeof document.tiers)[number]>,
  ) =>
    onChange({
      ...document,
      tiers: document.tiers.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });

  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold">{t("quiz.scoringTitle")}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("quiz.scoringHelp")}
      </p>
      {summary.selectFields > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("quiz.maxFromDropdowns", {
            points: Math.min(100, summary.selectMax),
          })}
          {summary.numberFields > 0 ? ` ${t("quiz.plusNumbers")}` : ""}
        </p>
      ) : null}

      <h4 className="mt-4 text-xs font-medium text-muted-foreground">
        {t("quiz.tiersTitle")}
      </h4>
      {document.tiers.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("quiz.tiersEmpty")}
        </p>
      ) : null}
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {document.tiers.map((tier, index) => {
          const inverted = coverage.invalid.includes(index);
          return (
            <li
              key={index}
              className="flex flex-col gap-2 rounded-md border p-2"
            >
              <div className="flex items-center gap-2">
                <Input
                  aria-label={t("quiz.tierLabel", { index: index + 1 })}
                  placeholder={t("quiz.tierLabelPlaceholder")}
                  value={tier.label}
                  maxLength={80}
                  aria-invalid={tier.label.trim() === "" || undefined}
                  onChange={(event) =>
                    setTier(index, { label: event.target.value })
                  }
                />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("quiz.removeTier", { index: index + 1 })}
                  onClick={() =>
                    onChange({
                      ...document,
                      tiers: document.tiers.filter((_, i) => i !== index),
                    })
                  }
                >
                  <Trash2Icon className="size-3.5" />
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={t("quiz.minimum")}
                  aria-invalid={inverted || undefined}
                  value={tier.min}
                  onChange={(event) =>
                    setTier(index, {
                      min: clampScore(Number(event.target.value)),
                    })
                  }
                />
                <span aria-hidden className="text-muted-foreground">
                  –
                </span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={t("quiz.maximum")}
                  aria-invalid={inverted || undefined}
                  value={tier.max}
                  onChange={(event) =>
                    setTier(index, {
                      max: clampScore(Number(event.target.value)),
                    })
                  }
                />
              </div>
              <MergeTextarea
                aria-label={t("quiz.tierMessage", { index: index + 1 })}
                placeholder={t("quiz.tierMessagePlaceholder")}
                value={tier.message}
                maxLength={1000}
                rows={2}
                onValueChange={(message) => setTier(index, { message })}
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          disabled={document.tiers.length >= 20}
          onClick={() =>
            onChange({ ...document, tiers: addQuizTier(document.tiers) })
          }
        >
          <PlusIcon className="size-3" /> {t("quiz.addTier")}
        </Button>
        {document.tiers.length > 0 &&
        coverage.gaps.length === 0 &&
        coverage.overlaps.length === 0 &&
        coverage.invalid.length === 0 ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2Icon
              className="size-3.5 text-emerald-600"
              aria-hidden
            />
            {t("quiz.coverageOk")}
          </p>
        ) : null}
      </div>

      <h4 className="mt-4 text-xs font-medium text-muted-foreground">
        {t("quiz.categoriesTitle")}
      </h4>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("quiz.categoriesHelp")}
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {document.categories.map((category, index) => (
          <li key={index} className="flex items-center gap-1">
            <Input
              className="h-8 w-40"
              aria-label={t("quiz.categoryName", { index: index + 1 })}
              value={category}
              maxLength={80}
              onChange={(event) =>
                onChange({
                  ...document,
                  categories: document.categories.map((item, i) =>
                    i === index ? event.target.value : item,
                  ),
                })
              }
            />
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("quiz.removeCategory", {
                name: category || index + 1,
              })}
              onClick={() =>
                onChange({
                  ...document,
                  categories: document.categories.filter((_, i) => i !== index),
                })
              }
            >
              <XIcon className="size-3.5" />
            </Button>
          </li>
        ))}
        <li>
          <Button
            size="sm"
            variant="outline"
            disabled={document.categories.length >= 30}
            onClick={() =>
              onChange({
                ...document,
                categories: [
                  ...document.categories,
                  t("quiz.categoryDefault", {
                    number: document.categories.length + 1,
                  }),
                ],
              })
            }
          >
            <PlusIcon className="size-3" /> {t("quiz.addCategory")}
          </Button>
        </li>
      </ul>
    </Card>
  );
}
