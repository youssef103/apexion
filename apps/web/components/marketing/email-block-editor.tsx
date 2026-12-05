"use client";

import { useTranslations } from "next-intl";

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
  Textarea,
} from "@systemcraft/design-system/components";
import {
  renderEmailTemplateBlocks,
  type EmailTemplateBlock,
  type EmailTemplateBlockAlignment,
  type EmailTemplateBlockType,
} from "@systemcraft/shared";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  GripVerticalIcon,
  ImageIcon,
  MinusIcon,
  MousePointer2Icon,
  PlusIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";

const ALIGNMENTS = ["left", "center", "right"] as const;

const ADDABLE: {
  type: EmailTemplateBlockType;
  labelKey: string;
  icon: typeof TypeIcon;
}[] = [
  { type: "heading", labelKey: "blockHeading", icon: TypeIcon },
  { type: "text", labelKey: "blockText", icon: TypeIcon },
  { type: "button", labelKey: "blockButton", icon: MousePointer2Icon },
  { type: "image", labelKey: "blockImage", icon: ImageIcon },
  { type: "divider", labelKey: "blockDivider", icon: MinusIcon },
  { type: "spacer", labelKey: "blockSpacer", icon: GripVerticalIcon },
];

function newBlock(type: EmailTemplateBlockType): EmailTemplateBlock {
  const id = crypto.randomUUID();
  switch (type) {
    case "heading":
      return { id, type, text: "", level: "h2", align: "left" };
    case "text":
      return { id, type, text: "", align: "left" };
    case "button":
      return { id, type, label: "", url: "", align: "left" };
    case "image":
      return { id, type, url: "", alt: "", width: 100, align: "left" };
    case "divider":
      return { id, type };
    case "spacer":
      return { id, type, height: 24 };
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}

type Props = {
  blocks: EmailTemplateBlock[];
  onChange: (blocks: EmailTemplateBlock[]) => void;
};

export function EmailBlockEditor({ blocks, onChange }: Props) {
  const t = useTranslations("marketing");
  const html = useMemo(
    () => renderEmailTemplateBlocks({ version: 1, blocks }),
    [blocks],
  );
  const previewDoc = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;background:#f3f4f6;">${html}</body></html>`;

  function update(id: string, patch: Partial<EmailTemplateBlock>) {
    onChange(
      blocks.map((block) =>
        block.id === id ? ({ ...block, ...patch } as EmailTemplateBlock) : block,
      ),
    );
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {ADDABLE.map((option) => (
            <Button
              key={option.type}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange([...blocks, newBlock(option.type)])}
            >
              <option.icon className="size-4" />
              <PlusIcon className="size-3" />
              {t(`emails.${option.labelKey}`)}
            </Button>
          ))}
        </div>

        {blocks.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t("emails.blockEditorEmpty")}
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {blocks.map((block, index) => (
              <li
                key={block.id}
                className="rounded-xl border bg-card p-3 text-card-foreground"
              >
                <div className="mb-3 flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {index + 1}
                  </span>
                  <span className="flex-1 text-sm font-medium">
                    {t(`emails.${ADDABLE.find((a) => a.type === block.type)!.labelKey}`)}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === 0}
                    aria-label={t("emails.moveBlockUp")}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === blocks.length - 1}
                    aria-label={t("emails.moveBlockDown")}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("emails.removeBlock")}
                    onClick={() =>
                      onChange(blocks.filter((item) => item.id !== block.id))
                    }
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {(block.type === "heading" || block.type === "text") && (
                    <Field className="sm:col-span-2">
                      <FieldLabel>{t("emails.blockContent")}</FieldLabel>
                      {block.type === "heading" ? (
                        <Input
                          value={block.text}
                          onChange={(event) =>
                            update(block.id, { text: event.target.value })
                          }
                        />
                      ) : (
                        <Textarea
                          rows={3}
                          value={block.text}
                          onChange={(event) =>
                            update(block.id, { text: event.target.value })
                          }
                        />
                      )}
                    </Field>
                  )}

                  {block.type === "heading" && (
                    <Field>
                      <FieldLabel>{t("emails.blockHeadingLevel")}</FieldLabel>
                      <Select
                        value={block.level}
                        items={[
                          { value: "h1", label: t("emails.headingLevel1") },
                          { value: "h2", label: t("emails.headingLevel2") },
                          { value: "h3", label: t("emails.headingLevel3") },
                        ]}
                        onValueChange={(value) =>
                          value && update(block.id, { level: value as "h1" | "h2" | "h3" })
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="h1">
                            {t("emails.headingLevel1")}
                          </SelectItem>
                          <SelectItem value="h2">
                            {t("emails.headingLevel2")}
                          </SelectItem>
                          <SelectItem value="h3">
                            {t("emails.headingLevel3")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  {block.type === "button" && (
                    <>
                      <Field>
                        <FieldLabel>{t("emails.blockButtonLabel")}</FieldLabel>
                        <Input
                          value={block.label}
                          onChange={(event) =>
                            update(block.id, { label: event.target.value })
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>{t("emails.blockButtonUrl")}</FieldLabel>
                        <Input
                          type="url"
                          placeholder="https://example.com"
                          value={block.url}
                          onChange={(event) =>
                            update(block.id, { url: event.target.value })
                          }
                        />
                      </Field>
                    </>
                  )}

                  {block.type === "image" && (
                    <>
                      <Field className="sm:col-span-2">
                        <FieldLabel>{t("emails.blockImageUrl")}</FieldLabel>
                        <Input
                          type="url"
                          placeholder="https://example.com/image.png"
                          value={block.url}
                          onChange={(event) =>
                            update(block.id, { url: event.target.value })
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>{t("emails.blockImageAlt")}</FieldLabel>
                        <Input
                          value={block.alt}
                          onChange={(event) =>
                            update(block.id, { alt: event.target.value })
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>{t("emails.blockImageWidth")}</FieldLabel>
                        <Input
                          type="number"
                          min={10}
                          max={100}
                          value={block.width}
                          onChange={(event) =>
                            update(block.id, {
                              width: Math.min(
                                100,
                                Math.max(10, Number(event.target.value) || 10),
                              ),
                            })
                          }
                        />
                      </Field>
                    </>
                  )}

                  {block.type === "spacer" && (
                    <Field>
                      <FieldLabel>{t("emails.blockSpacerHeight")}</FieldLabel>
                      <Input
                        type="number"
                        min={8}
                        max={160}
                        value={block.height}
                        onChange={(event) =>
                          update(block.id, {
                            height: Math.min(
                              160,
                              Math.max(8, Number(event.target.value) || 8),
                            ),
                          })
                        }
                      />
                    </Field>
                  )}

                  {block.type !== "divider" && block.type !== "spacer" && (
                    <Field>
                      <FieldLabel>{t("emails.blockAlignment")}</FieldLabel>
                      <Select
                        value={block.align}
                        items={ALIGNMENTS.map((value) => ({
                          value,
                          label: t(`emails.align${value}`),
                        }))}
                        onValueChange={(value) =>
                          value &&
                          update(block.id, {
                            align: value as EmailTemplateBlockAlignment,
                          })
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ALIGNMENTS.map((value) => (
                            <SelectItem key={value} value={value}>
                              {t(`emails.align${value}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className={cn("text-sm font-medium")}>{t("emails.bodyPreview")}</p>
        <div className="overflow-hidden rounded-xl border bg-muted/40">
          <iframe
            title={t("emails.bodyPreview")}
            srcDoc={previewDoc}
            sandbox=""
            className="h-[420px] w-full bg-white"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t("emails.bodyPreviewHint")}
        </p>
      </div>
    </div>
  );
}
