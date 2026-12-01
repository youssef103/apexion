"use client";

import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarIcon,
  ClipboardListIcon,
  ContactIcon,
  CreditCardIcon,
  GitBranchIcon,
  GlobeIcon,
  HomeIcon,
  LinkIcon,
  MailIcon,
  MessageSquareIcon,
  PhoneIcon,
  PlusIcon,
  StarIcon,
  WrenchIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Switch,
} from "@systemcraft/design-system/components";
import {
  QR_CODE_TYPES,
  SITE_AREAS,
  type SiteDocument,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";
import { sitesPressClass } from "./sites-ui";
import { client, orpc } from "@/lib/orpc/client";
import { sitesObjectRoute } from "@/lib/routes";
import { defaultDocument } from "./defaults";
import { QrCodeImage, QrPhonePreview, qrPayload } from "./qr-preview";

type QrDocument = Extract<SiteDocument, { kind: "qrCodes" }>;
type QrDesign = QrDocument["design"];
type DesignSection =
  "color" | "shape" | "logo" | "pageBackground" | "rim" | "branding";

const STEPS = ["chooseType", "details", "design"] as const;
const DESIGN_SECTIONS: DesignSection[] = [
  "color",
  "shape",
  "logo",
  "pageBackground",
  "rim",
  "branding",
];

function TypeIcon({ type }: { type: (typeof QR_CODE_TYPES)[number] }) {
  if (type === "call") return <PhoneIcon className="size-5" />;
  if (type === "sms" || type === "whatsapp")
    return <MessageSquareIcon className="size-5" />;
  if (type === "email") return <MailIcon className="size-5" />;
  if (type === "payment") return <CreditCardIcon className="size-5" />;
  if (type === "funnel") return <GitBranchIcon className="size-5" />;
  if (type === "website" || type === "app")
    return <GlobeIcon className="size-5" />;
  if (type === "form" || type === "survey" || type === "quiz")
    return <ClipboardListIcon className="size-5" />;
  if (type === "profileCard" || type === "vcard" || type === "businessCard")
    return <ContactIcon className="size-5" />;
  if (type === "calendar") return <CalendarIcon className="size-5" />;
  if (type === "service") return <WrenchIcon className="size-5" />;
  if (type === "rental") return <HomeIcon className="size-5" />;
  if (type === "reviewLink") return <StarIcon className="size-5" />;
  return <LinkIcon className="size-5" />;
}

function ColorField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("sites");
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          maxLength={30}
          onChange={(event) => onChange(event.target.value)}
        />
        <Input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          className="size-9 shrink-0 cursor-pointer p-1"
          aria-label={t("qr.colorPicker", { label })}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </Field>
  );
}

export function QrWizard({
  document,
  onChange,
  name,
  onNameChange,
  onSave,
  onCancel,
  saving = false,
  error = null,
  saveLabel,
  dirty = true,
  initialStep = 0,
}: {
  document: QrDocument;
  onChange: (next: QrDocument) => void;
  name: string;
  onNameChange: (value: string) => void;
  onSave: () => void;
  onCancel?: () => void;
  saving?: boolean;
  error?: string | null;
  saveLabel?: string;
  dirty?: boolean;
  initialStep?: number;
}) {
  const t = useTranslations("sites");
  const [step, setStep] = useState(initialStep);
  const [section, setSection] = useState<DesignSection>("color");
  const idPrefix = useId().replace(/:/g, "");
  const design = document.design;
  const setDesign = (patch: Partial<QrDesign>) =>
    onChange({ ...document, design: { ...design, ...patch } });

  const hasValue = document.value.trim().length > 0;
  const payloadBytes = new TextEncoder().encode(qrPayload(document)).length;
  const tooLong = payloadBytes > 2300;
  const canSave = name.trim().length > 0 && hasValue && !tooLong && dirty;

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {STEPS.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className="flex items-center gap-2"
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full border text-[10px] font-medium",
                index <= step
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border",
              )}
            >
              {index + 1}
            </span>
            <span
              className={cn(index === step && "font-medium text-foreground")}
            >
              {t(`qr.step.${label}`)}
            </span>
            {index < STEPS.length - 1 ? (
              <span className="mx-1 h-px w-8 bg-border sm:w-12" aria-hidden />
            ) : null}
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {step === 0 ? (
            <>
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-name`}>
                  {t("qr.name")}
                </FieldLabel>
                <Input
                  id={`${idPrefix}-name`}
                  value={name}
                  maxLength={200}
                  placeholder="QR-1234567890"
                  onChange={(event) => onNameChange(event.target.value)}
                />
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium">{t("qr.selectType")}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {QR_CODE_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => onChange({ ...document, type })}
                      aria-pressed={document.type === type}
                      className={cn(
                        sitesPressClass,
                        "flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border px-2 py-3 text-center text-xs",
                        document.type === type
                          ? "border-primary bg-primary/5 text-primary"
                          : "hover:bg-muted",
                      )}
                    >
                      <TypeIcon type={type} />
                      <span>{t(`qr.typeLabel.${type}`)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  {t("common.type")}:{" "}
                </span>
                <span className="font-medium">
                  {t(`qr.typeLabel.${document.type}`)}
                </span>
              </div>
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-value`}>
                  {document.type === "url" || document.type === "website"
                    ? t("qr.url")
                    : document.type === "call"
                      ? t("qr.phoneNumber")
                      : document.type === "sms"
                        ? t("qr.phoneAndMessage")
                        : document.type === "email"
                          ? t("qr.emailAddress")
                          : t("qr.value")}
                </FieldLabel>
                <Input
                  id={`${idPrefix}-value`}
                  value={document.value}
                  maxLength={2000}
                  placeholder={t("qr.valuePlaceholder")}
                  onChange={(event) =>
                    onChange({ ...document, value: event.target.value })
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-usage`}>
                  {t("qr.usageLimit")}
                </FieldLabel>
                <Input
                  id={`${idPrefix}-usage`}
                  type="number"
                  min={0}
                  max={1_000_000}
                  step={1}
                  value={document.usageLimit}
                  onChange={(event) =>
                    onChange({
                      ...document,
                      usageLimit: Math.min(
                        1_000_000,
                        Math.max(
                          0,
                          Math.round(Number(event.target.value) || 0),
                        ),
                      ),
                    })
                  }
                />
              </Field>
              {tooLong ? (
                <p role="alert" className="text-xs text-destructive">
                  {t("qr.tooLong")}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t("qr.dynamicNote")}
                </p>
              )}
            </>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
              <div className="flex flex-col gap-1">
                {DESIGN_SECTIONS.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setSection(entry)}
                    aria-pressed={section === entry}
                    className={cn(
                      sitesPressClass,
                      "rounded-lg px-3 py-2 text-left text-sm",
                      section === entry
                        ? "bg-primary/10 font-medium text-primary"
                        : "hover:bg-muted",
                    )}
                  >
                    {t(`qr.section.${entry}`)}
                  </button>
                ))}
              </div>
              <div className="min-w-0 space-y-4">
                {section === "color" ? (
                  <>
                    <ColorField
                      id={`${idPrefix}-background`}
                      label={t("qr.backgroundColor")}
                      value={design.background}
                      onChange={(value) => setDesign({ background: value })}
                    />
                    <ColorField
                      id={`${idPrefix}-dots`}
                      label={t("qr.dotsColor")}
                      value={design.color}
                      onChange={(value) => setDesign({ color: value })}
                    />
                    <ColorField
                      id={`${idPrefix}-marker-border`}
                      label={t("qr.markerBorderColor")}
                      value={design.markerBorder}
                      onChange={(value) => setDesign({ markerBorder: value })}
                    />
                    <ColorField
                      id={`${idPrefix}-marker-center`}
                      label={t("qr.markerCenterColor")}
                      value={design.markerCenter}
                      onChange={(value) => setDesign({ markerCenter: value })}
                    />
                  </>
                ) : null}
                {section === "shape" ? (
                  <div>
                    <p className="mb-2 text-sm font-medium">{t("qr.shape")}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(["square", "rounded", "circle"] as const).map(
                        (shape) => (
                          <button
                            key={shape}
                            type="button"
                            onClick={() => setDesign({ shape })}
                            aria-pressed={design.shape === shape}
                            className={cn(
                              sitesPressClass,
                              "rounded-lg border px-3 py-4 text-sm",
                              design.shape === shape
                                ? "border-primary bg-primary/5 text-primary"
                                : "hover:bg-muted",
                            )}
                          >
                            {t(`qr.shapeOption.${shape}`)}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="mt-4 flex justify-center rounded-lg border bg-muted/30 p-4">
                      <QrCodeImage
                        value={qrPayload(document)}
                        design={design}
                        size={140}
                        decorative
                      />
                    </div>
                  </div>
                ) : null}
                {section === "logo" ? (
                  <Field>
                    <FieldLabel htmlFor={`${idPrefix}-logo`}>
                      {t("qr.logoUrl")}
                    </FieldLabel>
                    <Input
                      id={`${idPrefix}-logo`}
                      value={design.logoKey ?? ""}
                      maxLength={300}
                      placeholder="https://example.com/logo.png"
                      onChange={(event) =>
                        setDesign({ logoKey: event.target.value || null })
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      {t("qr.logoNote")}
                    </p>
                  </Field>
                ) : null}
                {section === "pageBackground" ? (
                  <ColorField
                    id={`${idPrefix}-page-background`}
                    label={t("qr.pageBackgroundColor")}
                    value={design.pageBackground}
                    onChange={(value) => setDesign({ pageBackground: value })}
                  />
                ) : null}
                {section === "rim" ? (
                  <Field>
                    <FieldLabel htmlFor={`${idPrefix}-rim`}>
                      {t("qr.rimContent")}
                    </FieldLabel>
                    <Input
                      id={`${idPrefix}-rim`}
                      value={design.rimContent}
                      maxLength={200}
                      placeholder={t("qr.rimPlaceholder")}
                      onChange={(event) =>
                        setDesign({ rimContent: event.target.value })
                      }
                    />
                  </Field>
                ) : null}
                {section === "branding" ? (
                  <label className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
                    <span>{t("qr.useBrandSettings")}</span>
                    <Switch
                      checked={design.brand}
                      onCheckedChange={(checked) =>
                        setDesign({ brand: checked })
                      }
                    />
                  </label>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <QrPhonePreview document={document} name={name} />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <Button
          variant="outline"
          disabled={step === 0}
          onClick={() => setStep((value) => Math.max(0, value - 1))}
        >
          <ArrowLeftIcon className="size-4" /> {t("common.previous")}
        </Button>
        <div className="flex gap-2">
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              {t("common.cancel")}
            </Button>
          ) : null}
          {step < STEPS.length - 1 ? (
            <Button
              onClick={() => setStep((value) => value + 1)}
              disabled={step === 1 && (!hasValue || tooLong)}
            >
              {t("common.next")} <ArrowRightIcon className="size-4" />
            </Button>
          ) : (
            <Button onClick={onSave} disabled={saving || !canSave}>
              {saving ? t("common.saving") : (saveLabel ?? t("common.save"))}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function QrCreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("sites");
  const [name, setName] = useState("");
  const [document, setDocument] = useState<QrDocument>(
    () => defaultDocument("qrCodes") as QrDocument,
  );
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const router = useRouter();
  const area = SITE_AREAS.find((entry) => entry.kind === "qrCodes")!;

  const close = () => {
    setError(null);
    setName("");
    setDocument(defaultDocument("qrCodes") as QrDocument);
    onOpenChange(false);
  };

  const create = useMutation({
    mutationFn: async () => {
      const [err, created] = await safe(
        client.sites.create({ name, folderId: null, document }),
      );
      if (err) throw err;
      return created;
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: orpc.sites.key() });
      close();
      router.push(sitesObjectRoute(area.slug, created.id));
    },
    onError: (err: Error) => setError(err.message || t("qr.createFailed")),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("qr.createTitle")}</DialogTitle>
          <DialogDescription>{t("qr.createDescription")}</DialogDescription>
        </DialogHeader>
        <QrWizard
          document={document}
          onChange={(next) => {
            setError(null);
            setDocument(next);
          }}
          name={name}
          onNameChange={(next) => {
            setError(null);
            setName(next);
          }}
          onSave={() => create.mutate()}
          onCancel={close}
          saving={create.isPending}
          error={error}
          saveLabel={t("common.create")}
        />
      </DialogContent>
    </Dialog>
  );
}

export function QrCreateButton() {
  const t = useTranslations("sites");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon className="size-4" /> {t("qr.createTitle")}
      </Button>
      <QrCreateDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
