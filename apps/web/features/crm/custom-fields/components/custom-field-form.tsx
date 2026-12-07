"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldError,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  CRM_CUSTOM_FIELD_NAME_MAX_LENGTH,
  CRM_CUSTOM_FIELD_TYPES,
  saveCrmCustomFieldSchema,
  type CrmCustomField,
  type CrmCustomFieldType,
  type SaveCrmCustomFieldInput,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";

const formSchema = (t: (key: string) => string) =>
  saveCrmCustomFieldSchema
    .safeExtend({
      options: z.array(z.string()).optional(),
    })
    .refine(
      (values) =>
        values.type !== "select" ||
        (values.options ?? []).some((option) => option.trim() !== ""),
      { path: ["options"], error: t("addAtLeastOneNonEmptyOption") },
    );
type FormInput = z.input<ReturnType<typeof formSchema>>;
type FormValues = z.output<ReturnType<typeof formSchema>>;

const TYPE_LABELS = (
  t: (key: string) => string,
): Record<CrmCustomFieldType, string> => ({
  text: t("text"),
  number: t("number"),
  date: t("date"),
  select: t("select"),
});

export function CustomFieldForm({
  field,
  onOpenChange,
}: {
  field: CrmCustomField | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [working, setWorking] = useState(false);
  const form = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(formSchema(t)),
    defaultValues: {
      name: field?.name ?? "",
      type: field?.type ?? "text",
      options: field?.options ?? [],
    },
  });
  const { errors } = form.formState;
  const name = useWatch({ control: form.control, name: "name" }) ?? "";
  const type = useWatch({ control: form.control, name: "type" }) ?? "text";
  const options = useWatch({ control: form.control, name: "options" }) ?? [];

  async function submit(values: FormValues) {
    setWorking(true);
    const optionsClean =
      values.type === "select"
        ? (values.options ?? []).map((option) => option.trim()).filter(Boolean)
        : undefined;
    const [error] = await safe(
      field
        ? client.crm.updateCustomField({
            id: field.id,
            name: values.name,
            ...(values.type === "select" ? { options: optionsClean } : {}),
          })
        : client.crm.createCustomField({
            name: values.name,
            type: values.type,
            ...(values.type === "select" ? { options: optionsClean } : {}),
          } satisfies SaveCrmCustomFieldInput),
    );
    setWorking(false);
    if (error) {
      form.setError("root", {
        message: crmErrorMessage(error, t("theFieldCouldnTBeSavedTryAgain")),
      });
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listCustomFields.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    onOpenChange(false);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent showCloseButton className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {field ? t("editCustomField") : t("createCustomField")}
          </DialogTitle>
          <DialogDescription>
            {field
              ? t("updateTheNameOrChoicesForThisContactField")
              : t("chooseWhatInformationThisContactFieldCaptures")}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(submit)}
          noValidate
          className="flex flex-col gap-5"
        >
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="flex flex-col gap-4">
              <Field data-invalid={!!errors.type}>
                <FieldLabel htmlFor="custom-field-type">
                  {t("fieldType")}
                </FieldLabel>
                <Select
                  value={type}
                  disabled={field !== null}
                  onValueChange={(value) => {
                    if (value) {
                      form.setValue("type", value as CrmCustomFieldType, {
                        shouldValidate: true,
                      });
                      form.setValue(
                        "options",
                        value === "select" ? [""] : undefined,
                        { shouldValidate: true },
                      );
                    }
                  }}
                >
                  <SelectTrigger id="custom-field-type">
                    <SelectValue>
                      {(value: unknown) =>
                        TYPE_LABELS(t)[value as CrmCustomFieldType] ??
                        String(value ?? "")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CRM_CUSTOM_FIELD_TYPES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {TYPE_LABELS(t)[item]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError errors={[errors.type]} />
              </Field>
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="custom-field-name">
                  {t("fieldName")}
                </FieldLabel>
                <Input
                  id="custom-field-name"
                  maxLength={CRM_CUSTOM_FIELD_NAME_MAX_LENGTH}
                  placeholder={t("referralSource")}
                  aria-invalid={!!errors.name}
                  {...form.register("name")}
                />
                <span className="text-end text-xs text-muted-foreground">
                  {name.length}/{CRM_CUSTOM_FIELD_NAME_MAX_LENGTH}
                </span>
                <FieldError errors={[errors.name]} />
              </Field>
              {type === "select" ? (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-sm font-medium">
                    {t("options")}
                  </legend>
                  {options.map((_, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <Input
                        placeholder={t("option", { position: index + 1 })}
                        aria-label={t("option", { position: index + 1 })}
                        {...form.register(`options.${index}`)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("removeOption", { position: index + 1 })}
                        disabled={options.length <= 1}
                        onClick={() =>
                          form.setValue(
                            "options",
                            options.filter((_, i) => i !== index),
                            { shouldValidate: true },
                          )
                        }
                      >
                        <XIcon aria-hidden />
                      </Button>
                    </div>
                  ))}
                  <FieldError errors={[errors.options]} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="self-start"
                    onClick={() =>
                      form.setValue("options", [...options, ""], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <PlusIcon data-icon="inline-start" aria-hidden />

                    {t("addOption")}
                  </Button>
                </fieldset>
              ) : null}
              {errors.root ? (
                <FieldError>{errors.root.message}</FieldError>
              ) : null}
            </div>
            <aside
              className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/10"
              aria-label={t("livePreview")}
            >
              <h3 className="text-sm font-medium">{t("livePreview")}</h3>
              <Field>
                <FieldLabel htmlFor="customfieldform-fieldname">
                  {t("fieldName")}
                </FieldLabel>
                {type === "select" ? (
                  <select
                    id="customfieldform-fieldname"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    disabled
                    value=""
                  >
                    <option value="">
                      {name.trim() || t("chooseAnOption")}
                    </option>
                    {options
                      .filter((option) => option.trim())
                      .map((option, index) => (
                        <option key={`${option}-${index}`} value={option}>
                          {option}
                        </option>
                      ))}
                  </select>
                ) : (
                  <Input
                    disabled
                    type={
                      type === "date"
                        ? "date"
                        : type === "number"
                          ? "number"
                          : "text"
                    }
                    placeholder={name.trim() || t("fieldValue")}
                  />
                )}
              </Field>
            </aside>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("cancel")}
            </DialogClose>
            <Button type="submit" disabled={working}>
              {working
                ? "Saving…"
                : field
                  ? t("saveChanges")
                  : t("createField")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
