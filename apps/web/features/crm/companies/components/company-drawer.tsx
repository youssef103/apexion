"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
  Input,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import {
  RichTextContent,
  RichTextEditor,
} from "@/components/ui/rich-text/rich-text-editor";
import {
  CrmCompanyNotFoundError,
  CRM_CITY_MAX_LENGTH,
  CRM_COMPANY_NAME_MAX_LENGTH,
  CRM_DOMAIN_MAX_LENGTH,
  CRM_PHONE_MAX_LENGTH,
  CRM_POSTAL_CODE_MAX_LENGTH,
  CRM_STREET_MAX_LENGTH,
  CRM_WEBSITE_MAX_LENGTH,
  saveCrmCompanySchema,
  type CrmCompany,
  type SaveCrmCompanyInput,
} from "@systemcraft/shared";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";

type CompanyFormInput = z.input<typeof saveCrmCompanySchema>;
type CompanyFormValues = z.output<typeof saveCrmCompanySchema>;

/**
 * The drawer manages the whole record, so every field is sent. The clearable
 * fields already turn their own empty strings into null; website and notes
 * are plain optional strings, so an emptied input clears to null here rather
 * than storing "".
 */
function savePayload(values: CompanyFormValues): SaveCrmCompanyInput {
  return {
    ...values,
    website: values.website ? values.website : null,
    notes: values.notes ? values.notes : null,
  };
}

/**
 * In add mode the clearable fields stay undefined, so an untouched save
 * sends no value at all; in edit mode they start from the stored value so it
 * passes through, and an emptied input saves null instead of "".
 */
function fieldValuesFromCompany(company: CrmCompany | null): CompanyFormInput {
  if (company === null) {
    return { name: "", website: "", notes: "" };
  }
  return {
    name: company.name,
    website: company.website ?? "",
    notes: company.notes ?? "",
    domain: company.domain ?? "",
    phone: company.phone ?? "",
    email: company.email ?? "",
    street: company.street ?? "",
    city: company.city ?? "",
    state: company.state ?? "",
    country: company.country ?? "",
    postalCode: company.postalCode ?? "",
  };
}

/**
 * A CRM company's drawer: the record for an existing company (with edit and
 * delete), or the add form when `company` is null. The parent remounts it per
 * opened record, so its editing state and form start fresh each time.
 */
export function CompanyDrawer({
  company,
  open,
  onOpenChange,
  onCreated,
}: {
  company: CrmCompany | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (company: CrmCompany) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(company === null);
  const form = useForm<CompanyFormInput, unknown, CompanyFormValues>({
    resolver: zodResolver(saveCrmCompanySchema),
    defaultValues: fieldValuesFromCompany(company),
  });
  const { errors, isSubmitting } = form.formState;
  const notes = useWatch({ control: form.control, name: "notes" });
  const isAdd = company === null;

  async function save(values: CompanyFormValues, keepOpen: boolean) {
    const [error, saved] = await safe(
      company
        ? client.crm.updateCompany({
            id: company.id,
            ...savePayload(values),
          })
        : client.crm.createCompany(savePayload(values)),
    );
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSaveThisCompanyTryAgain")),
      });
      return;
    }
    // The list is a paginated, filtered table query, so a surgical cache
    // patch can't keep total and pageCount honest across query variants;
    // refetching every cached variant is the correct update.
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listCompanies.key(),
    });
    if (company) {
      // The contact list joins the company's name, so it changes with a rename.
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContacts.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      setEditing(false);
    } else if (keepOpen) {
      form.reset(fieldValuesFromCompany(null));
    } else {
      onCreated?.(saved);
      onOpenChange(false);
    }
  }

  // Enter in any field, or the save button, closes the drawer after saving.
  const submitAndClose = form.handleSubmit((values) => save(values, false));
  const submitAndAddAnother = form.handleSubmit((values) => save(values, true));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        {company && !editing ? (
          <CompanyView
            company={company}
            onOpenChange={onOpenChange}
            onEdit={() => setEditing(true)}
          />
        ) : (
          <form
            onSubmit={(event) => {
              event.stopPropagation();
              void submitAndClose(event);
            }}
            noValidate
            className="flex min-h-0 flex-1 flex-col"
          >
            <SheetHeader className="border-b">
              <SheetTitle>
                {isAdd
                  ? t("addCompany")
                  : editing
                    ? t("editCompany")
                    : t("company")}
              </SheetTitle>
              <SheetDescription>
                {isAdd
                  ? t("trackABusinessYouSellTo")
                  : t("opportunitiesKeepTheCompanyTheyWereCreatedWith")}
              </SheetDescription>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 p-4">
                <Field data-invalid={!!errors.name}>
                  <FieldLabel htmlFor="crm-company-name">
                    {t("name")}
                  </FieldLabel>
                  <Input
                    id="crm-company-name"
                    maxLength={CRM_COMPANY_NAME_MAX_LENGTH}
                    autoComplete="off"
                    placeholder="Acme Inc."
                    aria-invalid={!!errors.name}
                    {...form.register("name")}
                  />
                  <FieldError errors={[errors.name]} />
                </Field>
                <Field data-invalid={!!errors.domain}>
                  <FieldLabel htmlFor="crm-company-domain">
                    {t("domain")}
                  </FieldLabel>
                  <Input
                    id="crm-company-domain"
                    maxLength={CRM_DOMAIN_MAX_LENGTH}
                    autoComplete="off"
                    placeholder="acme.com"
                    aria-invalid={!!errors.domain}
                    {...form.register("domain")}
                  />
                  <FieldError errors={[errors.domain]} />
                </Field>
                <Field data-invalid={!!errors.phone}>
                  <FieldLabel htmlFor="crm-company-phone">
                    {t("phone")}
                  </FieldLabel>
                  <Input
                    id="crm-company-phone"
                    type="tel"
                    maxLength={CRM_PHONE_MAX_LENGTH}
                    autoComplete="off"
                    placeholder="+1 555 010 0100"
                    aria-invalid={!!errors.phone}
                    {...form.register("phone")}
                  />
                  <FieldError errors={[errors.phone]} />
                </Field>
                <Field data-invalid={!!errors.email}>
                  <FieldLabel htmlFor="crm-company-email">
                    {t("email")}
                  </FieldLabel>
                  <Input
                    id="crm-company-email"
                    type="email"
                    autoComplete="off"
                    placeholder="billing@acme.com"
                    aria-invalid={!!errors.email}
                    {...form.register("email")}
                  />
                  <FieldError errors={[errors.email]} />
                </Field>
                <Field data-invalid={!!errors.website}>
                  <FieldLabel htmlFor="crm-company-website">
                    {t("website")}
                  </FieldLabel>
                  <Input
                    id="crm-company-website"
                    type="url"
                    maxLength={CRM_WEBSITE_MAX_LENGTH}
                    autoComplete="off"
                    placeholder="https://example.com"
                    aria-invalid={!!errors.website}
                    {...form.register("website")}
                  />
                  <FieldError errors={[errors.website]} />
                </Field>
                <Field data-invalid={!!errors.street}>
                  <FieldLabel htmlFor="crm-company-street">
                    {t("street")}
                  </FieldLabel>
                  <Input
                    id="crm-company-street"
                    maxLength={CRM_STREET_MAX_LENGTH}
                    autoComplete="off"
                    placeholder="100 Main Street"
                    aria-invalid={!!errors.street}
                    {...form.register("street")}
                  />
                  <FieldError errors={[errors.street]} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={!!errors.city}>
                    <FieldLabel htmlFor="crm-company-city">
                      {t("city")}
                    </FieldLabel>
                    <Input
                      id="crm-company-city"
                      maxLength={CRM_CITY_MAX_LENGTH}
                      autoComplete="off"
                      aria-invalid={!!errors.city}
                      {...form.register("city")}
                    />
                    <FieldError errors={[errors.city]} />
                  </Field>
                  <Field data-invalid={!!errors.state}>
                    <FieldLabel htmlFor="crm-company-state">
                      {t("state")}
                    </FieldLabel>
                    <Input
                      id="crm-company-state"
                      maxLength={CRM_CITY_MAX_LENGTH}
                      autoComplete="off"
                      aria-invalid={!!errors.state}
                      {...form.register("state")}
                    />
                    <FieldError errors={[errors.state]} />
                  </Field>
                  <Field data-invalid={!!errors.postalCode}>
                    <FieldLabel htmlFor="crm-company-postal-code">
                      {t("postalCode")}
                    </FieldLabel>
                    <Input
                      id="crm-company-postal-code"
                      maxLength={CRM_POSTAL_CODE_MAX_LENGTH}
                      autoComplete="off"
                      aria-invalid={!!errors.postalCode}
                      {...form.register("postalCode")}
                    />
                    <FieldError errors={[errors.postalCode]} />
                  </Field>
                  <Field data-invalid={!!errors.country}>
                    <FieldLabel htmlFor="crm-company-country">
                      {t("country")}
                    </FieldLabel>
                    <Input
                      id="crm-company-country"
                      maxLength={CRM_CITY_MAX_LENGTH}
                      autoComplete="off"
                      placeholder="United States"
                      aria-invalid={!!errors.country}
                      {...form.register("country")}
                    />
                    <FieldError errors={[errors.country]} />
                  </Field>
                </div>
                <Field data-invalid={!!errors.notes}>
                  <FieldLabel>{t("notes")}</FieldLabel>
                  <RichTextEditor
                    ai="note"
                    ariaLabel={t("companyNotes")}
                    placeholder={t("anythingWorthRememberingAboutThisCompany")}
                    value={notes ?? ""}
                    onChange={(html) => {
                      form.setValue("notes", html, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                  />
                  <FieldError errors={[errors.notes]} />
                </Field>
                <FieldError errors={[errors.root]} />
              </div>
            </ScrollArea>
            <SheetFooter className="border-t">
              <div className="flex w-full items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => {
                    if (isAdd) {
                      onOpenChange(false);
                      return;
                    }
                    form.reset(fieldValuesFromCompany(company));
                    setEditing(false);
                  }}
                >
                  {t("cancel")}
                </Button>
                {isAdd ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => void submitAndAddAnother()}
                  >
                    {t("saveAndAddAnother")}
                  </Button>
                ) : null}
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <Loader2Icon
                      className="animate-spin"
                      data-icon="inline-start"
                      aria-hidden
                    />
                  ) : null}
                  {isAdd ? t("addCompany") : t("saveChanges")}
                </Button>
              </div>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CompanyView({
  company,
  onOpenChange,
  onEdit,
}: {
  company: CrmCompany;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteCompany({ id: company.id }),
      );
      if (!result)
        throw error ?? new Error(t("couldnTDeleteThisCompanyTryAgain"));
      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listCompanies.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      onOpenChange(false);
    },
    onError: (error) => {
      if (error instanceof CrmCompanyNotFoundError) {
        // The company is gone server-side; another owner may have deleted it
        // between our loads, so refresh every list that shows it.
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listCompanies.key(),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listOpportunities.key(),
        });
        onOpenChange(false);
      }
    },
  });

  const addressLines = [
    company.street,
    [company.city, company.state, company.postalCode]
      .filter((part) => part)
      .join(" "),
    company.country,
  ].filter((line) => line);
  const hasAddress = addressLines.length > 0;

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="break-words">{company.name}</SheetTitle>
        <SheetDescription className="break-words">
          {company.domain || t("company")}
        </SheetDescription>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <dl className="flex flex-col gap-4 p-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("phone")}</dt>
            <dd className="break-words">{company.phone || "—"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("email")}</dt>
            <dd className="break-words">{company.email || "—"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("website")}</dt>
            <dd className="break-words">{company.website || "—"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("address")}</dt>
            <dd className="break-words whitespace-pre-line">
              {hasAddress ? addressLines.join("\n") : "—"}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("notes")}</dt>
            <dd>
              {company.notes ? <RichTextContent html={company.notes} /> : "—"}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("created")}</dt>
            <dd>{formatDate(company.createdAt)}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("updated")}</dt>
            <dd>{formatDate(company.updatedAt)}</dd>
          </div>
        </dl>
      </ScrollArea>
      <SheetFooter className="border-t">
        <div className="flex w-full items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onEdit}>
            {t("edit")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={remove.isPending}
            onClick={() => {
              remove.reset();
              setConfirmOpen(true);
            }}
          >
            <Trash2Icon data-icon="inline-start" aria-hidden />

            {t("delete")}
          </Button>
        </div>
      </SheetFooter>
      <Dialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (remove.isPending) return;
          if (next) remove.reset();
          setConfirmOpen(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {t("deleteThisCompany")}
            </DialogTitle>
            <DialogDescription className="break-words">
              <span className="font-medium text-foreground">
                {company.name}
              </span>{" "}
              will be removed from the CRM. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.isError ? (
            <FieldError>
              {crmErrorMessage(
                remove.error,
                t("couldnTDeleteThisCompanyTryAgain"),
              )}
            </FieldError>
          ) : null}
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" />}
              disabled={remove.isPending}
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : null}

              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
