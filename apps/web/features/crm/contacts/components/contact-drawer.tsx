"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  FieldError,
  ScrollArea,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import {
  activeCustomFields,
  buildContactFormSchema,
  CompanyField,
  ContactImageField,
  ContactTypeField,
  contactFormValues,
  contactSavePayload,
  CustomValuesField,
  customValuesPayload,
  DateOfBirthField,
  DndGroup,
  JobTitleField,
  NameField,
  SourceField,
  TagsField,
  TimeZoneField,
  useDndWatch,
  ValueListField,
  type ContactFormInput,
  type ContactFormValues,
} from "./contact-detail/contact-fields";

/**
 * The CRM contacts' add drawer. Editing and viewing a contact lives on the
 * contact detail page now, so this drawer only creates: it holds the add
 * form with "Save and add another" and a plain save.
 */
export function ContactDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <ContactAddForm onOpenChange={onOpenChange} />
      </SheetContent>
    </Sheet>
  );
}

/** Mounted only while the sheet is open, so its form starts fresh each time. */
function ContactAddForm({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const {
    data: { companies },
  } = useSuspenseQuery(
    orpc.crm.listCompanies.queryOptions({
      input: { filters: { groups: [] } },
    }),
  );
  const {
    data: { customFields },
  } = useSuspenseQuery(orpc.crm.listCustomFields.queryOptions());
  const {
    data: { tags },
  } = useSuspenseQuery(orpc.crm.listTags.queryOptions());

  const activeFields = useMemo(
    () => activeCustomFields(customFields),
    [customFields],
  );
  const schema = useMemo(
    () => buildContactFormSchema(activeFields, t),
    [activeFields, t],
  );
  const [imageUploading, setImageUploading] = useState(false);

  const form = useForm<ContactFormInput, unknown, ContactFormValues>({
    resolver: zodResolver(schema),
    defaultValues: contactFormValues(null, activeFields),
  });
  const { errors, isSubmitting } = form.formState;
  const busy = isSubmitting || imageUploading;
  const dnd = useDndWatch(form);

  async function save(values: ContactFormValues, keepOpen: boolean) {
    const [error, saved] = await safe(
      client.crm.createContact(contactSavePayload(values)),
    );
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSaveThisContactTryAgain")),
      });
      return;
    }

    if (values.tagIds.length > 0) {
      const [tagsError, tagged] = await safe(
        client.crm.setContactTags({ id: saved.id, tagIds: values.tagIds }),
      );
      if (!tagged) {
        form.setError("root", {
          message: crmErrorMessage(
            tagsError,
            t("couldnTSaveThisContactTryAgain"),
          ),
        });
        return;
      }
    }
    if (values.customValues.some((row) => row.value.trim() !== "")) {
      const [customError, valued] = await safe(
        client.crm.setContactCustomValues({
          id: saved.id,
          values: customValuesPayload(values),
        }),
      );
      if (!valued) {
        form.setError("root", {
          message: crmErrorMessage(
            customError,
            t("couldnTSaveThisContactTryAgain"),
          ),
        });
        return;
      }
    }

    // The contacts tab shows the new contact: refetch the lists, which join
    // the contact's name, tags and custom values.
    await queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    if (keepOpen) {
      form.reset(contactFormValues(null, activeFields));
    } else {
      onOpenChange(false);
    }
  }

  // Enter in any field, or the save button, closes the drawer after saving.
  const submitAndClose = form.handleSubmit((values) => save(values, false));
  const submitAndAddAnother = form.handleSubmit((values) => save(values, true));
  const name = useWatch({ control: form.control, name: "name" });
  const avatarKey = useWatch({ control: form.control, name: "avatarKey" });

  return (
    <form
      onSubmit={submitAndClose}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <SheetHeader className="border-b">
        <SheetTitle>{t("addContact")}</SheetTitle>
        <SheetDescription>{t("addAPersonToYourContacts")}</SheetDescription>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-4">
          <CompanyField form={form} companies={companies} />
          <NameField form={form} />
          <ContactImageField
            form={form}
            name={name}
            avatarKey={avatarKey}
            onUploadingChange={setImageUploading}
          />
          <ValueListField
            form={form}
            kind="emails"
            label={t("emails")}
            placeholder="jana@example.com"
          />
          <ValueListField
            form={form}
            kind="phones"
            label={t("phones")}
            placeholder="+1 555 010 0100"
          />
          <ContactTypeField form={form} />
          <TimeZoneField form={form} />
          <DateOfBirthField form={form} />
          <SourceField form={form} />
          <JobTitleField form={form} />
          <CustomValuesField form={form} customFields={activeFields} />
          <TagsField form={form} tags={tags} />
          <DndGroup
            form={form}
            dnd={dnd.dnd}
            dndEmail={dnd.dndEmail}
            dndSms={dnd.dndSms}
            dndCalls={dnd.dndCalls}
            dndInbound={dnd.dndInbound}
            disabled={busy}
          />
          <FieldError errors={[errors.root]} />
        </div>
      </ScrollArea>
      <SheetFooter className="border-t">
        <div className="flex w-full items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void submitAndAddAnother()}
          >
            {t("saveAndAddAnother")}
          </Button>
          <Button type="submit" disabled={busy}>
            {isSubmitting ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : null}

            {t("addContact")}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}
