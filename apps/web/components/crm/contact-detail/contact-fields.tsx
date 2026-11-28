"use client";
import { useTranslations } from "next-intl";

import { isDefinedError, safe, type ORPCError } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
import { CheckIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import * as z from "zod";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Switch,
} from "@systemcraft/design-system/components";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
} from "@systemcraft/design-system/ui/combobox";
import {
  AGENT_AVATAR_MAX_BYTES,
  agentAvatarMimeTypeSchema,
  CRM_CONTACT_NAME_MAX_LENGTH,
  CRM_CONTACT_TYPES,
  CRM_JOB_TITLE_MAX_LENGTH,
  CRM_PHONE_MAX_LENGTH,
  saveCrmContactEmailSchema,
  saveCrmContactPhoneSchema,
  saveCrmContactSchema,
  type CrmContact,
  type CrmContactType,
  type CrmCustomField,
  type CrmTag,
  type SaveCrmContactInput,
  type SetContactCustomValuesInput,
} from "@systemcraft/shared";
import { allTimezones, includeZone } from "@/components/appointments/format";
import { client, orpc } from "@/lib/orpc/client";
import { putFile } from "@/components/widget-settings/put-file";

const CONTACT_TYPE_LABELS: Record<CrmContactType, string> = {
  lead: "Lead",
  customer: "Customer",
  prospect: "Prospect",
  partner: "Partner",
  vendor: "Vendor",
};

const imageRequirements = (
  t: (key: string, values?: Record<string, number>) => string,
) =>
  t("pngJpegWebpOrGifUpToMb", {
    max: Math.round(AGENT_AVATAR_MAX_BYTES / (1024 * 1024)),
  });

/** The form's sentinel for a contact without a company; saved as null. */
const NO_COMPANY = "none";

// ---------------------------------------------------------------------------
// The shared contact form: the detail page's identity form and the add drawer
// build on the same schema, defaults and save payload.
// ---------------------------------------------------------------------------

/**
 * The shared schema judges the save; the form keeps emails and phones as
 * required arrays for the field arrays, the company picker needs its own
 * empty message, and the custom values are the form's per-field text rows.
 */
export function buildContactFormSchema(
  customFields: readonly CrmCustomField[],
  t: (key: string) => string,
) {
  return saveCrmContactSchema
    .extend({
      companyId: z.union([z.literal(NO_COMPANY), z.string().uuid()]),
      emails: z.array(saveCrmContactEmailSchema),
      phones: z.array(saveCrmContactPhoneSchema),
      /** One raw text row per non-archived custom field; "" means no value. */
      customValues: z.array(
        z.object({ fieldId: z.string().uuid(), value: z.string() }),
      ),
      tagIds: z.array(z.string().uuid()),
    })
    .superRefine((values, ctx) => {
      for (const [index, row] of values.customValues.entries()) {
        const field = customFields.find((entry) => entry.id === row.fieldId);
        const value = row.value.trim();
        if (!field || value === "") continue;
        if (field.type === "number" && !Number.isFinite(Number(value))) {
          ctx.addIssue({
            code: "custom",
            path: ["customValues", index, "value"],
            input: value,
            message: t("enterANumber"),
          });
        } else if (
          field.type === "date" &&
          !/^\d{4}-\d{2}-\d{2}$/.test(value)
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["customValues", index, "value"],
            input: value,
            message: t("enterADate"),
          });
        } else if (
          field.type === "select" &&
          !(field.options ?? []).includes(value)
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["customValues", index, "value"],
            input: value,
            message: t("pickOneOfTheFieldSOptions"),
          });
        }
      }
    });
}

export type ContactFormInput = z.input<
  ReturnType<typeof buildContactFormSchema>
>;
export type ContactFormValues = z.output<
  ReturnType<typeof buildContactFormSchema>
>;
export type ContactForm = UseFormReturn<
  ContactFormInput,
  unknown,
  ContactFormValues
>;

/** The non-archived custom fields, in list order. */
export function activeCustomFields(
  customFields: readonly CrmCustomField[],
): CrmCustomField[] {
  return customFields.filter((field) => field.archivedAt === null);
}

/**
 * The form's values for a contact: one custom-value row per non-archived
 * field, and the tag ids in the record's order. A null contact gives a blank
 * form for the add drawer.
 */
export function contactFormValues(
  contact: CrmContact | null,
  customFields: readonly CrmCustomField[],
): ContactFormInput {
  return {
    companyId: contact?.companyId ?? NO_COMPANY,
    name: contact?.name ?? "",
    jobTitle: contact?.jobTitle ?? "",
    source: contact?.source ?? "",
    dateOfBirth: contact?.dateOfBirth ?? null,
    type: contact?.type ?? null,
    timeZone: contact?.timeZone ?? null,
    avatarKey: contact?.avatarKey ?? null,
    emails: contact?.emails.map((entry) => ({ value: entry.value })) ?? [],
    phones: contact?.phones.map((entry) => ({ value: entry.value })) ?? [],
    customValues: customFields.map((field) => ({
      fieldId: field.id,
      value:
        contact?.customValues.find(
          (entry) => entry.fieldId === field.id && entry.value !== null,
        )?.value ?? "",
    })),
    tagIds: contact?.tags.map((tag) => tag.id) ?? [],
    dnd: contact?.dnd ?? false,
    dndEmail: contact?.dndEmail ?? false,
    dndSms: contact?.dndSms ?? false,
    dndCalls: contact?.dndCalls ?? false,
    dndInbound: contact?.dndInbound ?? false,
  };
}

/**
 * The drawer and the identity form manage the whole record, so every key is
 * sent: the email and phone lists are the complete ordered sets, the
 * all-channels switch forces the four channel switches on, and empty optional
 * text is cleared.
 */
export function contactSavePayload(
  values: ContactFormValues,
): SaveCrmContactInput {
  const dnd = values.dnd;
  return {
    companyId: values.companyId === NO_COMPANY ? null : values.companyId,
    name: values.name,
    jobTitle: values.jobTitle ? values.jobTitle : null,
    source: values.source,
    dateOfBirth: values.dateOfBirth ? values.dateOfBirth : null,
    type: values.type ?? null,
    timeZone: values.timeZone ? values.timeZone : null,
    avatarKey: values.avatarKey ?? null,
    // A leftover empty row is dropped; a filled value still validates first.
    emails: values.emails.filter((email) => email.value.trim() !== ""),
    phones: values.phones.filter((phone) => phone.value.trim() !== ""),
    dnd,
    dndEmail: dnd || values.dndEmail,
    dndSms: dnd || values.dndSms,
    dndCalls: dnd || values.dndCalls,
    dndInbound: dnd || values.dndInbound,
  };
}

/** The custom values as a complete set: an empty row becomes an explicit null. */
export function customValuesPayload(
  values: ContactFormValues,
): SetContactCustomValuesInput["values"] {
  return values.customValues.map((row) => ({
    fieldId: row.fieldId,
    value: row.value.trim() === "" ? null : row.value.trim(),
  }));
}

// ---------------------------------------------------------------------------
// Image
// ---------------------------------------------------------------------------

/** Resolves a contact image key to its public URL through the confirm procedure. */
export function useContactImageUrl(key: string | null): {
  url: string | null;
  rejected: boolean;
} {
  const query = useQuery({
    ...orpc.crm.confirmContactImageUpload.queryOptions({
      input: { key: key ?? "" },
    }),
    enabled: key !== null,
    staleTime: Infinity,
    retry: false,
  });
  if (key === null) return { url: null, rejected: false };
  return {
    url: query.data?.url ?? null,
    rejected: query.isError,
  };
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

export function ContactAvatar({
  name,
  url,
  className,
}: {
  name: string;
  url: string | null;
  className?: string;
}) {
  return (
    <Avatar className={className}>
      {url ? <AvatarImage src={url} alt="" /> : null}
      <AvatarFallback>{initialsOf(name)}</AvatarFallback>
    </Avatar>
  );
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

export function CompanyField({
  form,
  companies,
}: {
  form: ContactForm;
  companies: readonly { id: string; name: string }[];
}) {
  const t = useTranslations("crm");
  const companyId = useWatch({ control: form.control, name: "companyId" });
  const selected = companies.find((entry) => entry.id === companyId);

  return (
    <Field>
      <FieldLabel htmlFor="crm-contact-company">{t("company")}</FieldLabel>
      <Select
        value={companyId}
        onValueChange={(value) => {
          if (value === null) return;
          void form.setValue("companyId", value, { shouldDirty: true });
        }}
      >
        <SelectTrigger id="crm-contact-company" className="w-full">
          <span>{selected?.name ?? t("noCompany")}</span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_COMPANY}>
            <span className="text-muted-foreground">{t("noCompany")}</span>
          </SelectItem>
          {companies.map((company) => (
            <SelectItem key={company.id} value={company.id}>
              {company.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function NameField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  return (
    <Field data-invalid={!!form.formState.errors.name}>
      <FieldLabel htmlFor="crm-contact-name">{t("name")}</FieldLabel>
      <Input
        id="crm-contact-name"
        maxLength={CRM_CONTACT_NAME_MAX_LENGTH}
        autoComplete="off"
        placeholder="Jana Nováková"
        aria-invalid={!!form.formState.errors.name}
        {...form.register("name")}
      />
      <FieldError errors={[form.formState.errors.name]} />
    </Field>
  );
}

/**
 * The contact image: picked, uploaded to storage and saved with the contact
 * as the avatarKey. Until an image is confirmed, the generated fallback shows.
 */
export function ContactImageField({
  form,
  name,
  avatarKey,
  onUploadingChange,
  disabled = false,
  alwaysEditable = false,
}: {
  form: ContactForm;
  name: string;
  avatarKey: string | null | undefined;
  /** Lets the footer block saving while an upload is in flight. */
  onUploadingChange: (uploading: boolean) => void;
  disabled?: boolean;
  /** Keeps the picker live while the rest of the form is read-only. */
  alwaysEditable?: boolean;
}) {
  const t = useTranslations("crm");
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const { url, rejected } = useContactImageUrl(avatarKey ?? null);
  const uploading = progress !== null;
  const controlsDisabled = uploading || (disabled && !alwaysEditable);

  useEffect(() => {
    onUploadingChange(uploading);
  }, [onUploadingChange, uploading]);

  function rejectionMessage(error: Error | ORPCError<string, unknown>): string {
    return isDefinedError(error) && error.code === "AVATAR_REJECTED"
      ? error.message
      : t("couldnTUploadTheImageTryAgain");
  }

  async function pickFile(file: File) {
    const contentType = agentAvatarMimeTypeSchema.safeParse(file.type);
    if (!contentType.success) {
      setUploadError(t("useAPngJpegWebpOrGifImage"));
      return;
    }
    if (file.size > AGENT_AVATAR_MAX_BYTES) {
      setUploadError(
        t("useAnImageUnderMb", {
          max: Math.round(AGENT_AVATAR_MAX_BYTES / (1024 * 1024)),
        }),
      );
      return;
    }

    setUploadError(null);
    setProgress(0);
    try {
      const [presignError, target] = await safe(
        client.crm.createContactImageUpload({
          contentType: contentType.data,
          size: file.size,
        }),
      );
      if (presignError) {
        setUploadError(rejectionMessage(presignError));
        return;
      }

      const stored = await putFile(
        target.uploadUrl,
        target.headers,
        file,
        setProgress,
      );
      if (!stored) {
        setUploadError(t("couldnTUploadTheImageTryAgain"));
        return;
      }
      form.setValue("avatarKey", target.key, { shouldDirty: true });
    } finally {
      setProgress(null);
    }
  }

  return (
    <Field>
      <FieldLabel>{t("contactImage")}</FieldLabel>
      <div className="flex flex-wrap items-center gap-3">
        <ContactAvatar
          name={name}
          url={url}
          className="size-14 ring-1 ring-foreground/10"
        />
        <label
          className="inline-flex h-8 cursor-pointer items-center rounded-md bg-muted px-3 text-sm font-medium ring-1 ring-foreground/10 transition-colors duration-150 outline-none focus-within:ring-2 focus-within:ring-ring hover:bg-muted/70 data-disabled:pointer-events-none data-disabled:opacity-50"
          data-disabled={controlsDisabled || undefined}
        >
          {uploading
            ? "Uploading…"
            : avatarKey
              ? t("replaceImage")
              : t("chooseImage")}
          <input
            type="file"
            accept={agentAvatarMimeTypeSchema.options.join(",")}
            disabled={controlsDisabled}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void pickFile(file);
            }}
          />
        </label>
        {avatarKey ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={controlsDisabled}
            onClick={() => {
              setUploadError(null);
              form.setValue("avatarKey", null, { shouldDirty: true });
            }}
          >
            {t("remove")}
          </Button>
        ) : null}
        {progress !== null ? (
          <Progress
            value={progress}
            aria-label={t("uploadProgress")}
            className="w-24"
          />
        ) : null}
      </div>
      {uploadError ? (
        <FieldError>{uploadError}</FieldError>
      ) : avatarKey && rejected ? (
        <FieldError>{t("theImageCouldnTBeUsed")}</FieldError>
      ) : (
        <FieldDescription>
          Optional. {imageRequirements(t)} Without one, an avatar is generated
          from the name.
        </FieldDescription>
      )}
    </Field>
  );
}

/** A repeatable email or phone row set; a missing value in a phone row is dropped on save. */
export function ValueListField({
  form,
  kind,
  label,
  placeholder,
  disabled = false,
  alwaysEditable = false,
}: {
  form: ContactForm;
  kind: "emails" | "phones";
  label: string;
  placeholder: string;
  disabled?: boolean;
  /** Keeps this list live while the rest of the form is read-only. */
  alwaysEditable?: boolean;
}) {
  const t = useTranslations("crm");
  const array = useFieldArray({ control: form.control, name: kind });
  const errors = form.formState.errors;
  const isSubmitting = form.formState.isSubmitting;
  const controlsDisabled = isSubmitting || (disabled && !alwaysEditable);
  const id = `crm-contact-${kind}`;
  const inputType = kind === "emails" ? "email" : "tel";
  const maxLength = kind === "emails" ? undefined : CRM_PHONE_MAX_LENGTH;

  return (
    <Field data-invalid={!!errors[kind]}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex flex-col gap-2">
        {array.fields.map((field, index) => (
          <div key={field.id} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <Input
                id={index === 0 ? id : undefined}
                type={inputType}
                maxLength={maxLength}
                autoComplete="off"
                placeholder={placeholder}
                aria-label={t("entry", { label: label, position: index + 1 })}
                aria-invalid={!!errors[kind]?.[index]?.value}
                disabled={controlsDisabled}
                {...form.register(`${kind}.${index}.value`)}
              />
              <IconButton
                label={`Remove ${kind === "emails" ? "email" : "phone"} ${index + 1}`}
                variant="ghost"
                size="icon-xs"
                disabled={controlsDisabled}
                onClick={() => array.remove(index)}
              >
                <Trash2Icon aria-hidden />
              </IconButton>
            </div>
            <FieldError errors={[errors[kind]?.[index]?.value]} />
          </div>
        ))}
      </div>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={controlsDisabled}
          onClick={() => array.append({ value: "" })}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          {kind === "emails" ? t("addEmail") : t("addPhone")}
        </Button>
      </div>
      <FieldError errors={[errors[kind]?.root ?? errors[kind]]} />
    </Field>
  );
}

export function ContactTypeField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  const type = useWatch({ control: form.control, name: "type" });

  return (
    <Field>
      <FieldLabel htmlFor="crm-contact-type">{t("contactType")}</FieldLabel>
      <Select
        value={type ?? ""}
        onValueChange={(value) => {
          if (value === null) return;
          const next =
            CRM_CONTACT_TYPES.find((entry) => entry === value) ?? null;
          void form.setValue("type", next, { shouldDirty: true });
        }}
      >
        <SelectTrigger id="crm-contact-type" className="w-full">
          <span>{type ? CONTACT_TYPE_LABELS[type] : t("noType")}</span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">
            <span className="text-muted-foreground">{t("noType")}</span>
          </SelectItem>
          {CRM_CONTACT_TYPES.map((entry) => (
            <SelectItem key={entry} value={entry}>
              {CONTACT_TYPE_LABELS[entry]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError errors={[form.formState.errors.type]} />
    </Field>
  );
}

export function TimeZoneField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  const timeZone = useWatch({ control: form.control, name: "timeZone" });

  return (
    <Field>
      <FieldLabel htmlFor="crm-contact-time-zone">{t("timeZone")}</FieldLabel>
      <TimeZoneCombobox
        timeZone={timeZone ?? null}
        onChange={(zone) => {
          void form.setValue("timeZone", zone, { shouldDirty: true });
        }}
      />
      <FieldError errors={[form.formState.errors.timeZone]} />
    </Field>
  );
}

function TimeZoneCombobox({
  timeZone,
  onChange,
}: {
  timeZone: string | null;
  onChange: (timeZone: string | null) => void;
}) {
  const t = useTranslations("crm");
  const zones = useMemo(
    () => includeZone(allTimezones(), timeZone ?? ""),
    [timeZone],
  );

  return (
    <Combobox
      items={zones}
      value={timeZone ?? ""}
      filter={(zone, query) => zone.toLowerCase().includes(query.toLowerCase())}
      onValueChange={(zone) => {
        onChange(zone || null);
      }}
      autoHighlight
    >
      <ComboboxInput
        id="crm-contact-time-zone"
        aria-label={t("searchTimeZones")}
        placeholder={t("searchTimeZones")}
        className="w-full"
      />
      <ComboboxContent sideOffset={6}>
        <ComboboxList>
          {(zone: string) => (
            <ComboboxItem key={zone} value={zone}>
              {zone === "" ? (
                <span className="text-muted-foreground">{t("noTimeZone")}</span>
              ) : (
                zone
              )}
              <ComboboxItemIndicator className="flex items-center justify-center text-primary">
                <CheckIcon aria-hidden />
              </ComboboxItemIndicator>
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>{t("noMatchingTimeZone")}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}

export function JobTitleField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  return (
    <Field data-invalid={!!form.formState.errors.jobTitle}>
      <FieldLabel htmlFor="crm-contact-job-title">{t("jobTitle")}</FieldLabel>
      <Input
        id="crm-contact-job-title"
        maxLength={CRM_JOB_TITLE_MAX_LENGTH}
        autoComplete="off"
        placeholder="Head of operations"
        aria-invalid={!!form.formState.errors.jobTitle}
        {...form.register("jobTitle")}
      />
      <FieldError errors={[form.formState.errors.jobTitle]} />
    </Field>
  );
}

export function DateOfBirthField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  return (
    <Field>
      <FieldLabel htmlFor="crm-contact-date-of-birth">
        {t("dateOfBirth")}
      </FieldLabel>
      <Input
        id="crm-contact-date-of-birth"
        type="date"
        {...form.register("dateOfBirth")}
      />
      <FieldError errors={[form.formState.errors.dateOfBirth]} />
    </Field>
  );
}

export function SourceField({ form }: { form: ContactForm }) {
  const t = useTranslations("crm");
  return (
    <Field data-invalid={!!form.formState.errors.source}>
      <FieldLabel htmlFor="crm-contact-source">{t("contactSource")}</FieldLabel>
      <Input
        id="crm-contact-source"
        maxLength={60}
        autoComplete="off"
        placeholder={t("referralColdEmail")}
        {...form.register("source")}
      />
      <FieldError errors={[form.formState.errors.source]} />
    </Field>
  );
}

/** One type-aware input per non-archived custom field. */
export function CustomValuesField({
  form,
  customFields,
}: {
  form: ContactForm;
  /** The non-archived fields, in the form's row order. */
  customFields: readonly CrmCustomField[];
}) {
  const t = useTranslations("crm");
  const rows = useWatch({ control: form.control, name: "customValues" });
  const errors = form.formState.errors;

  if (customFields.length === 0) return null;

  return (
    <Field>
      <FieldLabel>{t("customValues")}</FieldLabel>
      <div className="flex flex-col gap-3">
        {customFields.map((field, index) => {
          const rowValue = rows?.[index]?.value ?? "";
          const rowError = errors.customValues?.[index]?.value;
          return (
            <Field key={field.id} data-invalid={!!rowError}>
              <FieldLabel
                htmlFor={`crm-contact-custom-${index}`}
                className="text-[13px] font-normal text-muted-foreground"
              >
                {field.name}
              </FieldLabel>
              {field.type === "select" ? (
                <Select
                  value={rowValue}
                  onValueChange={(value) => {
                    if (value === null) return;
                    void form.setValue(`customValues.${index}.value`, value, {
                      shouldDirty: true,
                    });
                  }}
                >
                  <SelectTrigger
                    id={`crm-contact-custom-${index}`}
                    className="w-full"
                  >
                    <span>{rowValue || t("noValue")}</span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">
                      <span className="text-muted-foreground">
                        {t("noValue")}
                      </span>
                    </SelectItem>
                    {(field.options ?? []).map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id={`crm-contact-custom-${index}`}
                  inputMode={field.type === "number" ? "decimal" : undefined}
                  type={field.type === "date" ? "date" : "text"}
                  autoComplete="off"
                  {...form.register(`customValues.${index}.value`)}
                />
              )}
              <FieldError errors={[rowError]} />
            </Field>
          );
        })}
      </div>
    </Field>
  );
}

/**
 * The contact's tags: chips with a remove button, added through an
 * autocomplete over the workspace's tags. Saving runs `setContactTags`.
 */
export function TagsField({
  form,
  tags,
  disabled = false,
}: {
  form: ContactForm;
  tags: readonly CrmTag[];
  disabled?: boolean;
}) {
  const t = useTranslations("crm");
  const tagIds = useWatch({ control: form.control, name: "tagIds" });
  const selected = (tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is CrmTag => tag !== undefined);
  const available = tags.filter((tag) => !(tagIds ?? []).includes(tag.id));

  function addTag(tagId: string) {
    const next = form.getValues("tagIds");
    if (!next.includes(tagId)) {
      void form.setValue("tagIds", [...next, tagId], { shouldDirty: true });
    }
  }

  function removeTag(tagId: string) {
    void form.setValue(
      "tagIds",
      form.getValues("tagIds").filter((id) => id !== tagId),
      { shouldDirty: true },
    );
  }

  return (
    <Field>
      <FieldLabel>{t("tags")}</FieldLabel>
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-medium ring-1 ring-foreground/10"
            >
              {tag.color ? (
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
              ) : null}
              {tag.name}
              <IconButton
                label={t("removeTagTmpl", { name: tag.name })}
                variant="ghost"
                size="icon-xs"
                disabled={disabled}
                onClick={() => removeTag(tag.id)}
              >
                <XIcon aria-hidden />
              </IconButton>
            </span>
          ))}
        </div>
      ) : null}
      <TagsCombobox tags={available} onPick={addTag} disabled={disabled} />
      <FieldDescription>
        {t("savedWithTheContactSoTheWholeTagSetReplacesThePreviousOn")}
      </FieldDescription>
    </Field>
  );
}

function TagsCombobox({
  tags,
  onPick,
  disabled = false,
}: {
  tags: readonly CrmTag[];
  onPick: (tagId: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("crm");
  return (
    <Combobox
      items={tags}
      value={null as CrmTag | null}
      itemToStringLabel={(tag) => tag.name}
      filter={(tag, query) =>
        tag.name.toLowerCase().includes(query.toLowerCase())
      }
      onValueChange={(tag) => {
        if (tag) onPick(tag.id);
      }}
      autoHighlight
    >
      <ComboboxInput
        aria-label={t("searchTags")}
        placeholder={t("addATag")}
        disabled={disabled}
        className="w-full"
      />
      <ComboboxContent sideOffset={6}>
        <ComboboxList>
          {(tag: CrmTag) => (
            <ComboboxItem key={tag.id} value={tag}>
              {tag.color ? (
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
              ) : null}
              {tag.name}
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>{t("noMatchingTag")}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * Do not disturb: the all-channels switch sets every channel. Turning it off
 * clears all four channels; individual channels can then be re-enabled.
 */
export function DndGroup({
  form,
  dnd,
  dndEmail,
  dndSms,
  dndCalls,
  dndInbound,
  disabled = false,
  alwaysEditable = false,
}: {
  form: ContactForm;
  dnd: boolean;
  dndEmail: boolean;
  dndSms: boolean;
  dndCalls: boolean;
  dndInbound: boolean;
  disabled?: boolean;
  /** Keeps these switches live while the rest of the form is read-only. */
  alwaysEditable?: boolean;
}) {
  const t = useTranslations("crm");
  const fieldsDisabled = disabled && !alwaysEditable;
  const channels = [
    { name: "dndEmail", checked: dndEmail, label: t("email") },
    { name: "dndSms", checked: dndSms, label: t("textMessages") },
    { name: "dndCalls", checked: dndCalls, label: "Calls & voicemail" },
    {
      name: "dndInbound",
      checked: dndInbound,
      label: t("inboundCallsAndSms"),
    },
  ] as const;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl p-4 ring-1 ring-foreground/10">
      <span className="text-sm font-medium">{t("doNotDisturb")}</span>
      <label
        htmlFor="crm-contact-dnd"
        className="flex cursor-pointer items-center justify-between gap-2.5 text-sm"
      >
        {t("doNotDisturbOnAllChannels")}
        <Switch
          id="crm-contact-dnd"
          checked={dnd}
          disabled={fieldsDisabled}
          onCheckedChange={(checked) => {
            void form.setValue("dnd", checked, { shouldDirty: true });
            for (const channel of channels) {
              void form.setValue(channel.name, checked, { shouldDirty: true });
            }
          }}
        />
      </label>
      {channels.map((channel) => (
        <label
          key={channel.name}
          htmlFor={`crm-contact-${channel.name}`}
          className="flex cursor-pointer items-center justify-between gap-2.5 ps-6 text-sm text-muted-foreground"
        >
          {channel.label}
          <Switch
            id={`crm-contact-${channel.name}`}
            checked={dnd || channel.checked}
            disabled={dnd || fieldsDisabled}
            onCheckedChange={(checked) => {
              void form.setValue(channel.name, checked, {
                shouldDirty: true,
              });
            }}
          />
        </label>
      ))}
      <p className="text-[13px] text-muted-foreground">
        {t("dataOnlyForNowTheAgentDoesnTCheckThemYet")}
      </p>
    </div>
  );
}

/** The five DND switch states from a watched form, for `DndGroup`. */
export function useDndWatch(form: ContactForm) {
  const dnd = useWatch({ control: form.control, name: "dnd" });
  const dndEmail = useWatch({ control: form.control, name: "dndEmail" });
  const dndSms = useWatch({ control: form.control, name: "dndSms" });
  const dndCalls = useWatch({ control: form.control, name: "dndCalls" });
  const dndInbound = useWatch({ control: form.control, name: "dndInbound" });
  return {
    dnd: dnd ?? false,
    dndEmail: dndEmail ?? false,
    dndSms: dndSms ?? false,
    dndCalls: dndCalls ?? false,
    dndInbound: dndInbound ?? false,
  };
}
