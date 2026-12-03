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
import { CopyIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type SiteDocument, type SiteField } from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { sitesPressClass } from "./sites-ui";

const newId = () => crypto.randomUUID();

function newField(
  type: SiteField["type"] = "text",
  label = "New field",
): SiteField {
  return {
    id: newId(),
    type,
    label,
    placeholder: "",
    shortLabel: "",
    queryKey: "",
    width: 100,
    required: false,
    hidden: false,
    options: [],
    alignment: "left",
    validation: type === "email" ? "email" : "none",
  };
}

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
  const active =
    document.fields.find((field) => field.id === activeFieldId) ??
    document.fields[0] ??
    null;
  const activeSlide =
    document.slides.find((slide) => slide.id === activeSlideId) ??
    document.slides[0] ??
    null;

  const updateField = (field: SiteField) =>
    onChange({
      ...document,
      fields: document.fields.map((item) =>
        item.id === field.id ? field : item,
      ),
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-sm font-semibold">{t("forms.addElements")}</h2>
        <p className="text-xs text-muted-foreground">{t("common.quickAdd")}</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              "text",
              "email",
              "phone",
              "textarea",
              "select",
              "checkbox",
              "number",
              "date",
            ] as const
          ).map((type) => (
            <Button
              key={type}
              size="sm"
              variant="outline"
              onClick={() => {
                const field = newField(type, t("forms.newField"));
                onChange({ ...document, fields: [...document.fields, field] });
                setActiveFieldId(field.id);
              }}
            >
              <PlusIcon className="size-3" /> {t(`forms.fieldType.${type}`)}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("forms.addObjectFields")}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const field = {
              ...newField("text", t("forms.contactName")),
              label: t("forms.contactName"),
              queryKey: "contact.name",
            };
            onChange({ ...document, fields: [...document.fields, field] });
            setActiveFieldId(field.id);
          }}
        >
          <PlusIcon className="size-3" /> {t("forms.contactName")}
        </Button>
        <div className="mt-2 border-t pt-3">
          <p className="mb-2 text-xs text-muted-foreground">
            {t("forms.slides")}
          </p>
          {document.slides.map((slide, index) => (
            <div key={slide.id} className="mb-1 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSlideId(slide.id);
                  setActiveFieldId(null);
                }}
                aria-current={activeSlideId === slide.id ? "true" : undefined}
                className={cn(
                  sitesPressClass,
                  "flex-1 rounded px-2 py-1 text-left text-xs hover:bg-muted",
                  activeSlideId === slide.id && "bg-muted",
                )}
              >
                {index + 1}. {slide.title}
              </button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() =>
                  onChange({
                    ...document,
                    slides: [
                      ...document.slides,
                      {
                        ...slide,
                        id: newId(),
                        title: t("forms.slideCopy", { title: slide.title }),
                      },
                    ],
                  })
                }
                aria-label={t("forms.duplicateSlide")}
              >
                <CopyIcon className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() =>
                  onChange({
                    ...document,
                    slides: document.slides.filter(
                      (item) => item.id !== slide.id,
                    ),
                  })
                }
                aria-label={t("forms.deleteSlide")}
              >
                <Trash2Icon className="size-3" />
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              onChange({
                ...document,
                slides: [
                  ...document.slides,
                  {
                    id: newId(),
                    title: t("forms.slideTitle", {
                      count: document.slides.length + 1,
                    }),
                    fieldIds: [],
                    jumpTo: null,
                    submitMessage: "Thanks for your response.",
                  },
                ],
              })
            }
          >
            + {t("forms.addSlide")}
          </Button>
        </div>
      </Card>

      <Card className="min-h-80 p-5">
        <h2 className="text-sm font-semibold">{t("common.preview")}</h2>
        <div className="mt-4 space-y-3 rounded-lg border bg-muted/30 p-5">
          {document.fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("forms.addFieldHint")}
            </p>
          ) : (
            document.fields.map((field) => (
              <div key={field.id} className="text-sm">
                <label className="font-medium">
                  {field.label}
                  {field.required ? " *" : ""}
                </label>
                <Input
                  readOnly
                  placeholder={field.placeholder || field.type}
                  className="mt-1"
                />
              </div>
            ))
          )}
        </div>
        {activeSlide ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("forms.jumpToSlide")}</FieldLabel>
              <Select
                value={activeSlide.jumpTo ?? "none"}
                onValueChange={(value) =>
                  onChange({
                    ...document,
                    slides: document.slides.map((slide) =>
                      slide.id === activeSlide.id
                        ? { ...slide, jumpTo: value === "none" ? null : value }
                        : slide,
                    ),
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("forms.nextSlide")}</SelectItem>
                  {document.slides.map((slide) => (
                    <SelectItem key={slide.id} value={slide.id}>
                      {slide.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("forms.onSubmitMessage")}</FieldLabel>
              <Input
                aria-label={t("forms.onSubmitMessage")}
                value={activeSlide.submitMessage}
                onChange={(event) =>
                  onChange({
                    ...document,
                    slides: document.slides.map((slide) =>
                      slide.id === activeSlide.id
                        ? { ...slide, submitMessage: event.target.value }
                        : slide,
                    ),
                  })
                }
              />
            </Field>
          </div>
        ) : null}
        {document.kind === "quizzes" ? (
          <QuizScoring document={document} onChange={onChange} />
        ) : null}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">{t("forms.fieldSettings")}</h2>
        {active ? (
          <div className="mt-3 flex flex-col gap-3">
            <Field>
              <FieldLabel htmlFor="captureeditor-label">
                {t("common.label")}
              </FieldLabel>
              <Input
                id="captureeditor-label"
                value={active.label}
                onChange={(e) =>
                  updateField({ ...active, label: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-placeholder">
                {t("common.placeholder")}
              </FieldLabel>
              <Input
                id="captureeditor-placeholder"
                value={active.placeholder}
                onChange={(e) =>
                  updateField({ ...active, placeholder: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-shortlabel">
                {t("forms.shortLabel")}
              </FieldLabel>
              <Input
                id="captureeditor-shortlabel"
                value={active.shortLabel}
                onChange={(e) =>
                  updateField({ ...active, shortLabel: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-querykey">
                {t("forms.queryKey")}
              </FieldLabel>
              <Input
                id="captureeditor-querykey"
                value={active.queryKey}
                onChange={(e) =>
                  updateField({ ...active, queryKey: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-align">
                {t("builder.align")}
              </FieldLabel>
              <Select
                value={active.alignment}
                onValueChange={(value) =>
                  updateField({
                    ...active,
                    alignment: value as SiteField["alignment"],
                  })
                }
              >
                <SelectTrigger id="captureeditor-align">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">{t("builder.left")}</SelectItem>
                  <SelectItem value="center">{t("builder.center")}</SelectItem>
                  <SelectItem value="right">{t("builder.right")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-validation">
                {t("forms.validation")}
              </FieldLabel>
              <Select
                value={active.validation}
                onValueChange={(value) =>
                  updateField({
                    ...active,
                    validation: value as SiteField["validation"],
                  })
                }
              >
                <SelectTrigger id="captureeditor-validation">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t("forms.validationNone")}
                  </SelectItem>
                  <SelectItem value="email">{t("forms.email")}</SelectItem>
                  <SelectItem value="phone">{t("forms.phone")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="captureeditor-widthpercent">
                {t("forms.widthPercent")}
              </FieldLabel>
              <Input
                id="captureeditor-widthpercent"
                type="number"
                min={10}
                max={100}
                value={active.width}
                onChange={(e) =>
                  updateField({ ...active, width: Number(e.target.value) })
                }
              />
            </Field>
            <label className="flex items-center justify-between text-sm">
              <span>{t("forms.required")}</span>
              <Switch
                checked={active.required}
                onCheckedChange={(checked) =>
                  updateField({ ...active, required: checked })
                }
              />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span>{t("forms.hidden")}</span>
              <Switch
                checked={active.hidden}
                onCheckedChange={(checked) =>
                  updateField({ ...active, hidden: checked })
                }
              />
            </label>
            {active.type === "select" ? (
              <Field>
                <FieldLabel htmlFor="captureeditor-optionshint">
                  {t("forms.optionsHint")}
                </FieldLabel>
                <Textarea
                  id="captureeditor-optionshint"
                  value={active.options.join("\n")}
                  onChange={(e) =>
                    updateField({
                      ...active,
                      options: e.target.value.split("\n"),
                    })
                  }
                />
              </Field>
            ) : null}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                onChange({
                  ...document,
                  fields: document.fields.filter(
                    (field) => field.id !== active.id,
                  ),
                });
                setActiveFieldId(null);
              }}
            >
              <Trash2Icon className="size-3" /> {t("forms.deleteField")}
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("forms.selectField")}
          </p>
        )}
      </Card>
    </div>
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
  return (
    <Card className="mt-4 p-4">
      <h3 className="text-sm font-semibold">{t("quiz.scoringTitle")}</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {document.categories.map((category) => (
          <Badge key={category} variant="secondary">
            {category}
          </Badge>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({
              ...document,
              categories: [
                ...document.categories,
                `Category ${document.categories.length + 1}`,
              ],
            })
          }
        >
          <PlusIcon className="size-3" /> {t("quiz.addCategory")}
        </Button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {document.tiers.map((tier, index) => (
          <div key={index} className="rounded-md border p-2">
            <Input
              className="mb-2"
              value={tier.label}
              onChange={(event) =>
                onChange({
                  ...document,
                  tiers: document.tiers.map((item, i) =>
                    i === index ? { ...item, label: event.target.value } : item,
                  ),
                })
              }
            />
            <div className="flex gap-2">
              <Input
                type="number"
                aria-label={t("quiz.minimum")}
                value={tier.min}
                onChange={(event) =>
                  onChange({
                    ...document,
                    tiers: document.tiers.map((item, i) =>
                      i === index
                        ? { ...item, min: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
              />
              <Input
                type="number"
                aria-label={t("quiz.maximum")}
                value={tier.max}
                onChange={(event) =>
                  onChange({
                    ...document,
                    tiers: document.tiers.map((item, i) =>
                      i === index
                        ? { ...item, max: Number(event.target.value) }
                        : item,
                    ),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
