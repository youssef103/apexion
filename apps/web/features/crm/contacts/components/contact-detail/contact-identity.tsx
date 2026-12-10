"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  ChevronDownIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  IconButton,
  Input,
} from "@systemcraft/design-system/components";
import type { CrmContact, CrmOpportunity } from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { Link } from "@/i18n/navigation";
import { agencySettingsSectionRoute, routes } from "@/lib/routes";
import { useRouter } from "next/navigation";
import { crmErrorMessage } from "@/features/crm/shared";
import { formatDate } from "@/features/crm/shared";
import { OpportunityModal } from "@/features/crm/opportunities";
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
  TimeZoneField,
  useDndWatch,
  useContactImageUrl,
  ContactAvatar,
  TagsField,
  ValueListField,
  type ContactFormInput,
  type ContactFormValues,
} from "./contact-fields";
import { contactDetailQueryKey } from "@/features/crm/contacts/lib/contact-data";

type IdentityTab = "fields" | "dnd" | "actions";

/**
 * The contact's identity form: the record's own fields, tags and custom
 * values. Saving writes the record, then the tag and custom-value sets only
 * when they changed.
 */
export function ContactIdentity({ contact }: { contact: CrmContact }) {
  const t = useTranslations("crm");
  const {
    data: { customFields },
  } = useSuspenseQuery(orpc.crm.listCustomFields.queryOptions());
  const {
    data: { companies },
  } = useSuspenseQuery(
    orpc.crm.listCompanies.queryOptions({
      input: { filters: { groups: [] } },
    }),
  );
  const {
    data: { tags },
  } = useSuspenseQuery(orpc.crm.listTags.queryOptions());
  const ownerQuery = useQuery(orpc.owner.getCurrent.queryOptions());
  // The audit trail is workspace-wide sensitive data; the link matches the
  // page's gate (settings.manage) so it never points somewhere forbidden.
  const canSeeAuditLogs =
    ownerQuery.data?.isSuperadmin === true ||
    (ownerQuery.data?.capabilities.includes("settings.manage") ?? false);

  const activeFields = useMemo(
    () => activeCustomFields(customFields),
    [customFields],
  );
  const schema = useMemo(
    () => buildContactFormSchema(activeFields, t),
    [activeFields, t],
  );
  const [tab, setTab] = useState<IdentityTab>("fields");
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();
  const remove = useMutation({
    mutationFn: async () => {
      const [error, result] = await safe(
        client.crm.deleteContact({ id: contact.id }),
      );
      if (!result)
        throw error ?? new Error(t("couldnTDeleteThisContactTryAgain"));
      return result;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.crm.listContacts.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listTasks.key(),
      });
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContactNotes.key(),
      });
      router.push(routes.crm);
    },
  });
  const [imageUploading, setImageUploading] = useState(false);

  const form = useForm<ContactFormInput, unknown, ContactFormValues>({
    resolver: zodResolver(schema),
    defaultValues: contactFormValues(contact, activeFields),
  });
  const { errors, isSubmitting } = form.formState;
  const busy = isSubmitting || imageUploading;
  const dnd = useDndWatch(form);
  const [fieldSearch, setFieldSearch] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    contact: true,
    details: false,
    additional: false,
  });

  // A refetch (or another save) brings a new record; adopt it unless the
  // form is mid-edit.
  const lastUpdatedAt = useRef(contact.updatedAt);
  useEffect(() => {
    if (contact.updatedAt === lastUpdatedAt.current) return;
    lastUpdatedAt.current = contact.updatedAt;
    if (form.formState.isDirty || form.formState.isSubmitting) return;
    form.reset(contactFormValues(contact, activeFields));
  }, [contact, activeFields, form]);

  async function save(values: ContactFormValues) {
    const [error, saved] = await safe(
      client.crm.updateContact({
        id: contact.id,
        ...contactSavePayload(values),
      }),
    );
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(error, t("couldnTSaveThisContactTryAgain")),
      });
      return;
    }
    let record = saved;

    const initialTagIds = new Set(contact.tags.map((tag) => tag.id));
    const nextTagIds = new Set(values.tagIds);
    const tagsChanged =
      initialTagIds.size !== nextTagIds.size ||
      values.tagIds.some((id) => !initialTagIds.has(id));
    if (tagsChanged) {
      const [tagsError, tagged] = await safe(
        client.crm.setContactTags({ id: contact.id, tagIds: values.tagIds }),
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
      record = tagged;
    }

    const initialCustomValues = activeFields.map(
      (field) =>
        contact.customValues.find(
          (entry) => entry.fieldId === field.id && entry.value !== null,
        )?.value ?? null,
    );
    const nextCustomValues = customValuesPayload(values).map(
      (entry) => entry.value,
    );
    const customChanged =
      JSON.stringify(initialCustomValues) !== JSON.stringify(nextCustomValues);
    if (customChanged) {
      const [customError, valued] = await safe(
        client.crm.setContactCustomValues({
          id: contact.id,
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
      record = valued;
    }

    // The detail query is this page's own cache entry; the lists join the
    // contact's name, tags and custom values.
    queryClient.setQueryData(contactDetailQueryKey(contact.id), record);
    await queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTasks.key() });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContactNotes.key(),
    });
    form.reset(contactFormValues(record, activeFields));
    setEditing(false);
  }

  const submit = form.handleSubmit(save);

  // Direct edits (DND, emails, phones, avatar) happen outside Edit mode. Save
  // them shortly after the last change, without touching the explicit flow.
  useEffect(() => {
    if (editing || !form.formState.isDirty || busy) return;
    const timer = setTimeout(() => void submit(), 500);
    return () => clearTimeout(timer);
  }, [editing, busy, form.formState, submit]);
  const name = useWatch({ control: form.control, name: "name" });
  const avatarKey = useWatch({ control: form.control, name: "avatarKey" });
  const { url: imageUrl } = useContactImageUrl(avatarKey ?? null);
  const owner = ownerQuery.data?.owner;
  const ownerName =
    contact.ownerId === null
      ? "—"
      : owner && contact.ownerId === owner.id
        ? owner.name
        : t("member");

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex min-w-0 flex-col rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <div className="flex items-center gap-3 border-b p-4">
        <ContactAvatar
          name={name || contact.name}
          url={imageUrl}
          className="size-11 ring-1 ring-foreground/10"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {name || contact.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {contact.companyName}
          </p>
        </div>
        {!editing ? (
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            {t("edit")}
          </Button>
        ) : null}
        <IconButton
          label={t("deleteContact")}
          variant="ghost"
          size="icon-xs"
          disabled={busy}
          onClick={() => setConfirmOpen(true)}
        >
          <Trash2Icon aria-hidden />
        </IconButton>
      </div>
      <div className="flex flex-col gap-3 border-b p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{t("owner")}</span>
          <span className="truncate text-sm">{ownerName}</span>
        </div>
        <TagsField form={form} tags={tags} disabled={!editing || busy} />
      </div>
      <div
        role="tablist"
        aria-label={t("contactSections")}
        className="flex border-b"
      >
        <IdentityTabButton
          tab="fields"
          active={tab}
          onSelect={setTab}
          disabled={busy}
        >
          {t("allFields")}
        </IdentityTabButton>
        <IdentityTabButton
          tab="dnd"
          active={tab}
          onSelect={setTab}
          disabled={busy}
        >
          {t("dnd")}
        </IdentityTabButton>
        <IdentityTabButton
          tab="actions"
          active={tab}
          onSelect={setTab}
          disabled={busy}
        >
          {t("actions")}
        </IdentityTabButton>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        {tab === "fields" ? (
          <>
            <div className="flex min-w-0 flex-col gap-4">
              <div className="relative">
                <SearchIcon
                  className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  aria-label={t("searchFields")}
                  placeholder={t("searchFieldsAndFolders")}
                  value={fieldSearch}
                  onChange={(event) => setFieldSearch(event.target.value)}
                  className="ps-9"
                />
              </div>
              <FieldGroup
                title={t("contact")}
                open={openGroups.contact}
                onToggle={() =>
                  setOpenGroups((current) => ({
                    ...current,
                    contact: !current.contact,
                  }))
                }
                match={(label) => matchesField(label, fieldSearch)}
              >
                <ReadOnly editing={editing}>
                  <NameField form={form} />
                </ReadOnly>
                <ValueListField
                  form={form}
                  kind="emails"
                  label={t("emails")}
                  placeholder="jana@example.com"
                  disabled={busy || !editing}
                  alwaysEditable
                />
                <ValueListField
                  form={form}
                  kind="phones"
                  label={t("phones")}
                  placeholder="+1 555 010 0100"
                  disabled={busy || !editing}
                  alwaysEditable
                />
                <ReadOnly editing={editing}>
                  <DateOfBirthField form={form} />
                </ReadOnly>
                <ReadOnly editing={editing}>
                  <SourceField form={form} />
                </ReadOnly>
                <ReadOnly editing={editing}>
                  <ContactTypeField form={form} />
                </ReadOnly>
              </FieldGroup>
              <FieldGroup
                title={t("generalInfo")}
                open={openGroups.details}
                onToggle={() =>
                  setOpenGroups((current) => ({
                    ...current,
                    details: !current.details,
                  }))
                }
                match={(label) => matchesField(label, fieldSearch)}
              >
                <ReadOnly editing={editing}>
                  <CompanyField form={form} companies={companies} />
                </ReadOnly>
                <ReadOnly editing={editing}>
                  <JobTitleField form={form} />
                </ReadOnly>
                <ReadOnly editing={editing}>
                  <TimeZoneField form={form} />
                </ReadOnly>
                <ContactImageField
                  form={form}
                  name={name || contact.name}
                  avatarKey={avatarKey}
                  onUploadingChange={setImageUploading}
                  disabled={busy || !editing}
                  alwaysEditable
                />
              </FieldGroup>
              <FieldGroup
                title={t("additionalInfo")}
                open={openGroups.additional}
                onToggle={() =>
                  setOpenGroups((current) => ({
                    ...current,
                    additional: !current.additional,
                  }))
                }
                match={(label) => matchesField(label, fieldSearch)}
              >
                <ReadOnly editing={editing}>
                  <CustomValuesField form={form} customFields={activeFields} />
                </ReadOnly>
              </FieldGroup>
            </div>
            <FieldError errors={[errors.root]} />
            <div className="flex items-center justify-end gap-2">
              {editing ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      form.reset(contactFormValues(contact, activeFields));
                      setEditing(false);
                    }}
                  >
                    {t("cancel")}
                  </Button>
                  <Button type="submit" disabled={busy}>
                    {isSubmitting ? (
                      <Loader2Icon
                        className="animate-spin"
                        data-icon="inline-start"
                        aria-hidden
                      />
                    ) : null}

                    {t("saveChanges")}
                  </Button>
                </>
              ) : null}
            </div>
          </>
        ) : null}
        {tab === "dnd" ? (
          <DndGroup
            form={form}
            dnd={dnd.dnd}
            dndEmail={dnd.dndEmail}
            dndSms={dnd.dndSms}
            dndCalls={dnd.dndCalls}
            dndInbound={dnd.dndInbound}
            disabled={busy || !editing}
            alwaysEditable
          />
        ) : null}
        {tab === "actions" ? (
          <div className="flex flex-col gap-3">
            <OpportunitiesSection contact={contact} />
            <CollapsibleSection title={t("workflows")}>
              <div className="flex flex-col gap-2 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>{t("activeWorkflows")}</span>
                  <PlusIcon
                    className="size-4 text-brand"
                    aria-label={t("addWorkflow")}
                  />
                </div>
                <p className="text-muted-foreground">{t("pastWorkflows")}</p>
                <p className="text-muted-foreground">{t("noPastWorkflows")}</p>
              </div>
            </CollapsibleSection>
            <CollapsibleSection title={t("clientPortal")}>
              <div className="flex flex-col gap-3 p-3 text-sm">
                <div className="flex flex-col gap-1.5">
                  <span>{t("courseAccess")}</span>
                  <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                    {t("searchAndManageOffers")}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span>{t("communityGroups")}</span>
                  <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                    {t("searchAndManageGroups")}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span>{t("clientPortalEmail")}</span>
                  <p className="rounded-md border px-3 py-2 text-xs break-all">
                    {owner?.email ?? contact.emails[0]?.value ?? "—"}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-brand">
                  <span>{t("changePassword")}</span>
                  <span>{t("sendResetLink")}</span>
                </div>
              </div>
            </CollapsibleSection>
            <div className="rounded-xl ring-1 ring-foreground/10">
              <p className="border-b bg-muted/50 px-3 py-2.5 text-sm font-medium">
                {t("dangerZone")}
              </p>
              <div className="flex flex-col gap-2 p-3">
                <p className="text-xs text-muted-foreground">
                  {t(
                    "permanentlyRemoveThisContactAndItsLinksToOpportunitiesTa",
                  )}
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => setConfirmOpen(true)}
                >
                  <Trash2Icon data-icon="inline-start" aria-hidden />

                  {t("deleteContact")}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      <div className="mt-auto flex flex-col gap-2 border-t p-4 text-xs text-muted-foreground">
        <p>
          Created on {formatDate(contact.createdAt)} · Updated{" "}
          {formatDate(contact.updatedAt)}
        </p>
        {canSeeAuditLogs ? (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            nativeButton={false}
            render={<Link href={agencySettingsSectionRoute("audit-logs")} />}
          >
            {t("auditLogs75aip")}
          </Button>
        ) : null}
      </div>
      <Dialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (remove.isPending) return;
          setConfirmOpen(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="leading-snug">
              {t("deleteThisContact")}
            </DialogTitle>
            <DialogDescription className="break-words">
              <span className="font-medium text-foreground">
                {contact.name}
              </span>{" "}
              will be removed from the CRM. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {remove.isError ? (
            <FieldError>
              {crmErrorMessage(
                remove.error,
                t("couldnTDeleteThisContactTryAgain"),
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
    </form>
  );
}

function CollapsibleSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between bg-muted/50 px-3 py-2.5 text-start text-sm font-medium hover:bg-muted/80"
      >
        {title}
        <ChevronDownIcon
          className={
            "size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none " +
            (open ? "rotate-180" : "")
          }
          aria-hidden
        />
      </button>
      {open ? children : null}
    </section>
  );
}

function OpportunitiesSection({ contact }: { contact: CrmContact }) {
  const t = useTranslations("crm");
  const contactId = contact.id;
  const [open, setOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const queryClient = useQueryClient();
  const {
    data: { opportunities },
  } = useSuspenseQuery(orpc.crm.listOpportunities.queryOptions());
  const mine = opportunities.filter(
    (opportunity) => opportunity.primaryContactId === contactId,
  );
  const linkable = opportunities.filter(
    (opportunity) => opportunity.primaryContactId !== contactId,
  );

  const link = useMutation({
    mutationFn: async (opportunity: CrmOpportunity) => {
      const [error, saved] = await safe(
        client.crm.updateOpportunity({
          id: opportunity.id,
          title: opportunity.title,
          companyId: opportunity.companyId,
          primaryContactId: contactId,
          stageId: opportunity.stageId,
          status: opportunity.status,
          amount: opportunity.amount ?? null,
          expectedCloseDate: opportunity.expectedCloseDate ?? null,
          notes: opportunity.notes ?? null,
          conversationId: opportunity.conversationId ?? null,
          pipelineId: opportunity.pipelineId ?? undefined,
          primaryEmail: opportunity.primaryEmail ?? null,
          primaryPhone: opportunity.primaryPhone ?? null,
          businessName: opportunity.businessName ?? null,
          source: opportunity.source ?? null,
          lostReason: opportunity.lostReason ?? null,
          probability: opportunity.probability ?? null,
          tagIds: opportunity.tagIds,
          contactIds: opportunity.contactIds,
          followerIds: opportunity.followerIds,
          customValues: opportunity.customValues,
        }),
      );
      if (!saved) throw error ?? new Error(t("couldnTLinkThisOpportunity"));
      return saved;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.crm.listOpportunities.key(),
      });
      setLinkOpen(false);
    },
  });

  return (
    <section className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between bg-muted/50 px-3 py-2.5 text-start text-sm font-medium hover:bg-muted/80"
      >
        {t("opportunities")}
        <span className="flex items-center gap-2">
          <span
            role="button"
            tabIndex={0}
            aria-label={t("addOpportunity")}
            onClick={(event) => {
              event.stopPropagation();
              setCreateOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                setCreateOpen(true);
              }
            }}
            className="inline-flex items-center gap-0.5 text-xs font-normal text-brand hover:underline"
          >
            <PlusIcon className="size-3.5" aria-hidden />

            {t("add")}
          </span>
          <ChevronDownIcon
            className={
              "size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none " +
              (open ? "rotate-180" : "")
            }
            aria-hidden
          />
        </span>
      </button>
      {open ? (
        <div className="p-3">
          {mine.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <p className="text-sm font-medium">{t("noOpportunityFound")}</p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                >
                  {t("createNew")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setLinkOpen(true)}
                >
                  {t("linkExisting")}
                </Button>
              </div>
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {mine.map((opportunity) => (
                <li
                  key={opportunity.id}
                  className="flex items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="min-w-0 truncate">{opportunity.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {opportunity.stageName}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLinkOpen(true)}
            >
              {t("linkExisting")}
            </Button>
          </div>
        </div>
      ) : null}
      <OpportunityModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultCompanyId={contact.companyId ?? undefined}
        onSaved={() =>
          void queryClient.invalidateQueries({
            queryKey: orpc.crm.listOpportunities.key(),
          })
        }
      />
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("linkAnExistingOpportunity")}</DialogTitle>
            <DialogDescription>
              {t("chooseAnOpportunityToLinkToThisContact")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {linkable.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {t("everyOpportunityIsAlreadyLinkedToThisContact")}
              </p>
            ) : (
              linkable.map((opportunity) => (
                <Button
                  key={opportunity.id}
                  type="button"
                  variant="ghost"
                  className="justify-start"
                  disabled={link.isPending}
                  onClick={() => link.mutate(opportunity)}
                >
                  <span className="min-w-0 truncate">{opportunity.title}</span>
                  <span className="ms-auto shrink-0 text-xs text-muted-foreground">
                    {opportunity.companyName}
                  </span>
                </Button>
              ))
            )}
          </div>
          {link.isError ? (
            <FieldError
              errors={[{ message: t("couldnTLinkThisOpportunity") }]}
            />
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("cancel")}
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function matchesField(label: string, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (needle === "") return true;
  const aliases: Record<string, string> = {
    contact:
      "name emails phones date of birth contact source contact type tags",
    "general info": "company job title time zone image",
    "additional info": "custom fields",
  };
  return `${label} ${aliases[label.toLowerCase()] ?? ""}`
    .toLowerCase()
    .includes(needle);
}

function ReadOnly({
  editing,
  children,
}: {
  editing: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset
      disabled={!editing}
      className="contents disabled:pointer-events-none"
    >
      {children}
    </fieldset>
  );
}

function FieldGroup({
  title,
  open,
  onToggle,
  match,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  match: (label: string) => boolean;
  children: ReactNode;
}) {
  if (!match(title)) return null;
  return (
    <section className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between bg-muted/50 px-3 py-2.5 text-start text-sm font-medium hover:bg-muted/80"
      >
        {title}
        <ChevronDownIcon
          className={
            "size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none " +
            (open ? "rotate-180" : "")
          }
          aria-hidden
        />
      </button>
      {open ? <div className="flex flex-col gap-4 p-3">{children}</div> : null}
    </section>
  );
}

function IdentityTabButton({
  tab,
  active,
  onSelect,
  disabled,
  children,
}: {
  tab: IdentityTab;
  active: IdentityTab;
  onSelect: (tab: IdentityTab) => void;
  disabled?: boolean;
  children: string;
}) {
  const isActive = tab === active;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      disabled={disabled}
      onClick={() => onSelect(tab)}
      className={
        "flex-1 px-3 py-2 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset motion-reduce:transition-none " +
        (isActive
          ? "border-b-2 border-brand font-medium text-foreground"
          : "border-b-2 border-transparent text-muted-foreground hover:text-foreground")
      }
    >
      {children}
    </button>
  );
}
