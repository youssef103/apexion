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
import { useId, useMemo, useState } from "react";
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
  Textarea,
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
import { QrCodeImage, QrPhonePreview } from "./qr-preview";
import { QrDownloadPanel, QrScanCheck } from "./qr-panels";
import { buildQrMatrix } from "./qr-matrix";
import {
  QR_DEFAULT_DESIGN,
  isValidColor,
  qrContrast,
  qrInputKind,
  qrLogoHref,
  qrPayload,
  qrValueIssues,
  type QrInputKind,
} from "./qr-preview-logic";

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
          spellCheck={false}
          aria-invalid={!isValidColor(value) || undefined}
          aria-describedby={isValidColor(value) ? undefined : `${id}-error`}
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
      {isValidColor(value) ? null : (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {t("qr.colorInvalid")}
        </p>
      )}
    </Field>
  );
}

const KIND_INPUT_MODE: Record<QrInputKind, "url" | "tel" | "email" | "text"> = {
  link: "url",
  phone: "tel",
  sms: "text",
  email: "email",
  whatsapp: "tel",
  text: "text",
};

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
  const [touched, setTouched] = useState(false);
  const idPrefix = useId().replace(/:/g, "");
  const design = document.design;
  const setDesign = (patch: Partial<QrDesign>) =>
    onChange({ ...document, design: { ...design, ...patch } });

  const payload = qrPayload(document);
  const hasValue = document.value.trim().length > 0;
  const issues = qrValueIssues(document);
  const blocking = issues.find((issue) => issue.severity === "error");
  const fits = useMemo(
    () =>
      !payload || buildQrMatrix(payload, qrLogoHref(design) !== null) !== null,
    [payload, design],
  );
  const tooLong = !fits;
  const contrast = qrContrast(design);
  const contentValid = hasValue && !blocking && !tooLong;
  const kind = qrInputKind(document.type);
  const showIssue = touched || hasValue;
  const nameMissing = name.trim().length === 0;
  const canSave = !nameMissing && contentValid && dirty;
  const valueId = `${idPrefix}-value`;
  const valueLabel =
    kind === "link"
      ? t("qr.url")
      : kind === "phone"
        ? t("qr.phoneNumber")
        : kind === "sms"
          ? t("qr.phoneAndMessage")
          : kind === "email"
            ? t("qr.emailAddress")
            : kind === "whatsapp"
              ? t("qr.phoneNumber")
              : t("qr.value");
  const valueProps = {
    id: valueId,
    value: document.value,
    maxLength: 2000,
    placeholder: t(`qr.placeholder.${kind}`),
    spellCheck: false,
    "aria-invalid": (showIssue && (blocking || tooLong) ? true : undefined) as
      true | undefined,
    "aria-describedby": `${valueId}-hint`,
    onBlur: () => setTouched(true),
  };

  const goTo = (index: number) => {
    if (index > step && index >= 1 && !contentValid && index >= 2) return;
    setStep(index);
  };

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {STEPS.map((label, index) => {
          const reachable =
            index <= step ||
            (index === step + 1 && (index < 2 || contentValid));
          return (
            <li
              key={label}
              aria-current={index === step ? "step" : undefined}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                disabled={!reachable}
                onClick={() => goTo(index)}
                aria-label={t("qr.goToStep", {
                  number: index + 1,
                  name: t(`qr.step.${label}`),
                })}
                className={cn(
                  sitesPressClass,
                  "flex items-center gap-2 rounded-md px-1 py-0.5",
                  reachable && index !== step && "hover:text-foreground",
                )}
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
                  className={cn(
                    index === step && "font-medium text-foreground",
                  )}
                >
                  {t(`qr.step.${label}`)}
                </span>
              </button>
              {index < STEPS.length - 1 ? (
                <span className="mx-1 h-px w-8 bg-border sm:w-12" aria-hidden />
              ) : null}
            </li>
          );
        })}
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
              <div role="group" aria-labelledby={`${idPrefix}-types`}>
                <p
                  id={`${idPrefix}-types`}
                  className="mb-2 text-sm font-medium"
                >
                  {t("qr.selectType")}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {QR_CODE_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setTouched(false);
                        onChange({ ...document, type });
                      }}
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
                <p className="mt-3 text-xs text-muted-foreground">
                  {t(`qr.hint.${qrInputKind(document.type)}`)}
                </p>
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
                <FieldLabel htmlFor={valueId}>{valueLabel}</FieldLabel>
                {kind === "text" || kind === "sms" ? (
                  <Textarea
                    {...valueProps}
                    rows={kind === "text" ? 6 : 3}
                    onChange={(event) =>
                      onChange({ ...document, value: event.target.value })
                    }
                  />
                ) : (
                  <Input
                    {...valueProps}
                    inputMode={KIND_INPUT_MODE[kind]}
                    autoComplete="off"
                    onChange={(event) =>
                      onChange({ ...document, value: event.target.value })
                    }
                  />
                )}
                <div
                  id={`${valueId}-hint`}
                  className="flex flex-col gap-1 text-xs"
                >
                  {showIssue && blocking ? (
                    <p role="alert" className="text-destructive">
                      {t(`qr.issue.${blocking.code}`)}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      {t(`qr.hint.${kind}`)}
                    </p>
                  )}
                  {issues
                    .filter((issue) => issue.severity === "warning")
                    .map((issue) => (
                      <p
                        key={issue.code}
                        className="text-amber-700 dark:text-amber-500"
                      >
                        {t(`qr.issue.${issue.code}`)}
                      </p>
                    ))}
                  {tooLong ? (
                    <p role="alert" className="text-destructive">
                      {t("qr.tooLong")}
                    </p>
                  ) : null}
                </div>
              </Field>
              {payload && !blocking ? (
                <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                  <p className="text-muted-foreground">{t("qr.encodes")}</p>
                  <code className="mt-1 block max-h-20 overflow-auto font-mono break-all">
                    {payload}
                  </code>
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {t("qr.dynamicNote")}
              </p>
            </>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
              <div
                className="flex flex-col gap-1"
                role="group"
                aria-label={t("qr.step.design")}
              >
                {DESIGN_SECTIONS.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setSection(entry)}
                    aria-pressed={section === entry}
                    className={cn(
                      sitesPressClass,
                      "rounded-lg px-3 py-2 text-start text-sm",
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
                    {contrast.low ||
                    contrast.inverted ||
                    contrast.invalid.length > 0 ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDesign({ ...QR_DEFAULT_DESIGN })}
                      >
                        {t("qr.scan.fixColors")}
                      </Button>
                    ) : null}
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
                        value={payload}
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
                      inputMode="url"
                      placeholder="https://example.com/logo.png"
                      aria-invalid={
                        design.logoKey && qrLogoHref(design) === null
                          ? true
                          : undefined
                      }
                      aria-describedby={`${idPrefix}-logo-note`}
                      onChange={(event) =>
                        setDesign({
                          logoKey: event.target.value.trim() || null,
                        })
                      }
                    />
                    <p
                      id={`${idPrefix}-logo-note`}
                      className={cn(
                        "text-xs",
                        design.logoKey && qrLogoHref(design) === null
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {design.logoKey && qrLogoHref(design) === null
                        ? t("qr.logoInvalid")
                        : t("qr.logoNote")}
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

        <div className="flex flex-col gap-5 rounded-xl border border-border bg-muted/30 p-4">
          <QrPhonePreview document={document} name={name} />
          <QrScanCheck document={document} />
          <QrDownloadPanel document={document} name={name} />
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
          <ArrowLeftIcon className="size-4 rtl:rotate-180" />{" "}
          {t("common.previous")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {step === STEPS.length - 1 && nameMissing ? (
            <p className="text-xs text-muted-foreground">
              {t("qr.nameRequired")}
            </p>
          ) : null}
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              {t("common.cancel")}
            </Button>
          ) : null}
          {step < STEPS.length - 1 ? (
            <Button
              onClick={() => {
                if (step === 1) setTouched(true);
                setStep((value) => value + 1);
              }}
              disabled={step === 1 && !contentValid}
            >
              {t("common.next")}{" "}
              <ArrowRightIcon className="size-4 rtl:rotate-180" />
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
