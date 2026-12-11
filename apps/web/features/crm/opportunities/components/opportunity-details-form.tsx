"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useForm, useWatch, type Path, type PathValue } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@systemcraft/design-system/ui/combobox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@systemcraft/design-system/ui/popover";
import {
  CRM_NOTES_MAX_LENGTH,
  CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX,
  CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH,
  CRM_OPPORTUNITY_SOURCE_MAX_LENGTH,
  CRM_OPPORTUNITY_TITLE_MAX_LENGTH,
  crmOpportunityStatusSchema,
  type CrmContact,
  type CrmOpportunity,
  type CrmTag,
  type SaveFullCrmOpportunityInput,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { RichTextEditor } from "@/components/ui/rich-text/rich-text-editor";
import { CompanyDrawer } from "@/features/crm/companies";

const NO_CONTACT = "";
const NO_COMPANY = "__none__";
const NO_PIPELINE = "none";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const statusLabels = (
  t: (key: string) => string,
): Record<CrmOpportunity["status"], string> => ({
  open: t("open"),
  lost: t("lost"),
  won: t("won"),
  abandon: t("abandon"),
});

const detailsSchema = (t: (key: string) => string) =>
  z.object({
    title: z
      .string()
      .trim()
      .min(1, { error: t("giveTheOpportunityAName") })
      .max(CRM_OPPORTUNITY_TITLE_MAX_LENGTH),
    companyId: z.union([z.string().uuid(), z.literal(NO_COMPANY)]),
    primaryContactId: z.string(),
    primaryEmail: z.union([z.literal(""), z.email()]),
    primaryPhone: z.string().max(50),
    pipelineId: z.string(),
    stageId: z.string().uuid(),
    status: crmOpportunityStatusSchema,
    amount: z
      .string()
      .refine(
        (value) =>
          value.trim() === "" ||
          (Number.isFinite(Number(value)) && Number(value) >= 0),
        { error: t("enterAValidAmount") },
      ),
    businessName: z.string().max(160),
    source: z.string().max(CRM_OPPORTUNITY_SOURCE_MAX_LENGTH),
    expectedCloseDate: z.string(),
    tagIds: z.array(z.string().uuid()),
    contactIds: z
      .array(z.string().uuid())
      .max(CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX),
    followerIds: z.array(z.string().uuid()),
    probability: z
      .string()
      .refine(
        (value) =>
          value.trim() === "" ||
          (Number.isInteger(Number(value)) &&
            Number(value) >= 0 &&
            Number(value) <= 100),
        { error: t("useANumberBetween0And100") },
      ),
    lostReason: z.string().max(CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH),
    notes: z.string().max(CRM_NOTES_MAX_LENGTH),
  });

type DetailsInput = z.input<ReturnType<typeof detailsSchema>>;
type DetailsValues = z.output<ReturnType<typeof detailsSchema>>;

function formValuesFrom(
  opportunity: CrmOpportunity | undefined,
  defaultCompanyId: string | undefined,
  defaultStageId: string | undefined,
  defaultPipelineId: string | undefined,
): DetailsInput {
  return {
    title: opportunity?.title ?? "",
    companyId: opportunity?.companyId ?? defaultCompanyId ?? NO_COMPANY,
    primaryContactId: opportunity?.primaryContactId ?? NO_CONTACT,
    primaryEmail: opportunity?.primaryEmail ?? "",
    primaryPhone: opportunity?.primaryPhone ?? "",
    pipelineId: opportunity?.pipelineId ?? defaultPipelineId ?? "",
    stageId: opportunity?.stageId ?? defaultStageId ?? "",
    status: opportunity?.status ?? "open",
    amount:
      opportunity?.amount === undefined || opportunity?.amount === null
        ? ""
        : String(opportunity.amount),
    businessName: opportunity?.businessName ?? "",
    source: opportunity?.source ?? "",
    expectedCloseDate: opportunity?.expectedCloseDate ?? "",
    tagIds: opportunity?.tagIds ?? [],
    contactIds: opportunity?.contactIds ?? [],
    followerIds: opportunity?.followerIds ?? [],
    probability:
      opportunity?.probability === undefined ||
      opportunity?.probability === null
        ? ""
        : String(opportunity.probability),
    lostReason: opportunity?.lostReason ?? "",
    notes: opportunity?.notes ?? "",
  };
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** The full editor for the opportunity's own fields. */
export function OpportunityDetailsForm({
  opportunity,
  defaultCompanyId,
  defaultStageId,
  defaultPipelineId,
  onSaved,
}: {
  opportunity?: CrmOpportunity;
  defaultCompanyId?: string;
  defaultStageId?: string;
  defaultPipelineId?: string;
  onSaved: (record: CrmOpportunity) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const { data: settingsData } = useQuery(orpc.crm.getSettings.queryOptions());
  const { data: pipelinesData } = useQuery({
    ...orpc.crm.listPipelines.queryOptions(),
    retry: false,
  });
  const { data: companiesData } = useQuery(
    orpc.crm.listCompanies.queryOptions({
      input: { filters: { groups: [] }, pageSize: 100 },
    }),
  );
  const { data: contactsData } = useQuery(
    orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: 100 },
    }),
  );
  const { data: tagsData } = useQuery(orpc.crm.listTags.queryOptions());
  const { data: ownerData } = useQuery(orpc.owner.getCurrent.queryOptions());

  const form = useForm<DetailsInput, unknown, DetailsValues>({
    resolver: zodResolver(detailsSchema(t)),
    defaultValues: formValuesFrom(
      opportunity,
      defaultCompanyId,
      defaultStageId,
      defaultPipelineId,
    ),
  });
  const { errors } = form.formState;
  const values = useWatch({ control: form.control }) as DetailsValues;
  const [hideEmptyFields, setHideEmptyFields] = useState(false);
  const [companyDrawerOpen, setCompanyDrawerOpen] = useState(false);

  const pipelines = pipelinesData?.pipelines ?? [];
  const companies = [...(companiesData?.companies ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const contacts = [...(contactsData?.contacts ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const tags = tagsData?.tags ?? [];
  const settingsStages = settingsData?.stages ?? [];
  const selectedPipeline = pipelines.find(
    (pipeline) => pipeline.id === values.pipelineId,
  );
  const stageOptions: { id: string; name: string; probability?: number }[] =
    selectedPipeline
      ? selectedPipeline.stages.map((stage) => ({
          id: stage.id,
          name: stage.name,
          probability: stage.probability,
        }))
      : settingsStages.map((stage) => ({ id: stage.id, name: stage.name }));
  if (
    values.stageId &&
    !stageOptions.some((stage) => stage.id === values.stageId) &&
    opportunity
  ) {
    stageOptions.push({
      id: opportunity.stageId,
      name: opportunity.stageName,
      probability: opportunity.probability ?? undefined,
    });
  }

  const owner = ownerData?.owner;
  const memberOptions =
    owner && UUID_PATTERN.test(owner.id)
      ? [{ id: owner.id, label: owner.name }]
      : [];

  const visible = (field: unknown) => !hideEmptyFields || !isEmpty(field);
  const selectedContact = contacts.find(
    (contact) => contact.id === values.primaryContactId,
  );

  const onSubmit = form.handleSubmit(async (input) => {
    const payload: SaveFullCrmOpportunityInput = {
      title: input.title,
      companyId: input.companyId === NO_COMPANY ? null : input.companyId,
      primaryContactId: input.primaryContactId || null,
      primaryEmail: input.primaryEmail === "" ? null : input.primaryEmail,
      primaryPhone:
        input.primaryPhone.trim() === "" ? null : input.primaryPhone.trim(),
      pipelineId: input.pipelineId === "" ? undefined : input.pipelineId,
      stageId: input.stageId,
      status: input.status,
      amount: input.amount.trim() === "" ? null : Number(input.amount),
      businessName:
        input.businessName.trim() === "" ? null : input.businessName.trim(),
      source: input.source.trim() === "" ? null : input.source.trim(),
      expectedCloseDate:
        input.expectedCloseDate === "" ? null : input.expectedCloseDate,
      tagIds: input.tagIds,
      contactIds: input.contactIds,
      followerIds: input.followerIds,
      probability:
        input.probability.trim() === "" ? null : Number(input.probability),
      lostReason:
        input.status === "lost" && input.lostReason.trim() !== ""
          ? input.lostReason.trim()
          : null,
      notes: input.notes.trim() === "" ? null : input.notes,
      conversationId: opportunity?.conversationId ?? undefined,
      customValues: opportunity?.customValues ?? [],
    };
    const [error, saved] = await safe(
      opportunity
        ? client.crm.updateOpportunity({ id: opportunity.id, ...payload })
        : client.crm.createOpportunity(payload),
    );
    if (!saved) {
      form.setError("root", {
        message: crmErrorMessage(
          error,
          t("couldnTSaveThisOpportunityTryAgain"),
        ),
      });
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    onSaved(saved);
  });

  function setField<K extends keyof DetailsInput>(
    name: K,
    value: DetailsInput[K],
  ) {
    void form.setValue(
      name as Path<DetailsInput>,
      value as PathValue<DetailsInput, Path<DetailsInput>>,
      { shouldDirty: true, shouldValidate: true },
    );
  }

  const detailsForm = (
    <form
      id="opportunity-details-form"
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-5 p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={!!errors.title} className="sm:col-span-2">
          <FieldLabel htmlFor="opportunity-name">
            {t("opportunityName")}
          </FieldLabel>
          <Input
            id="opportunity-name"
            maxLength={CRM_OPPORTUNITY_TITLE_MAX_LENGTH}
            autoComplete="off"
            placeholder="Website redesign"
            aria-invalid={!!errors.title}
            {...form.register("title")}
          />
          <FieldError errors={[errors.title]} />
        </Field>

        <Field data-invalid={!!errors.companyId}>
          <FieldLabel htmlFor="opportunity-company">{t("company")}</FieldLabel>
          <div className="flex items-center gap-2">
            <Select
              value={values.companyId}
              onValueChange={(value) => {
                if (value === null) return;
                setField("companyId", value);
              }}
            >
              <SelectTrigger id="opportunity-company" className="w-full">
                <span>
                  {companies.find((company) => company.id === values.companyId)
                    ?.name ?? t("noCompany")}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_COMPANY}>{t("noCompany")}</SelectItem>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("addCompany")}
              title={t("addCompany")}
              onClick={() => setCompanyDrawerOpen(true)}
            >
              +
            </Button>
          </div>
          {companies.length === 0 ? (
            <FieldDescription>{t("addACompanyInTheCrmFirst")}</FieldDescription>
          ) : null}
          <FieldError errors={[errors.companyId]} />
        </Field>
        <Field data-invalid={!!errors.stageId}>
          <FieldLabel htmlFor="opportunity-stage">{t("stage")}</FieldLabel>
          <Select
            value={values.stageId ?? ""}
            onValueChange={(value) => {
              if (value === null) return;
              setField("stageId", value);
            }}
          >
            <SelectTrigger id="opportunity-stage" className="w-full">
              <span>
                {stageOptions.find((stage) => stage.id === values.stageId)
                  ?.name ?? t("pickAStage")}
              </span>
            </SelectTrigger>
            <SelectContent>
              {stageOptions.map((stage) => (
                <SelectItem key={stage.id} value={stage.id}>
                  {stage.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError errors={[errors.stageId]} />
        </Field>

        <Field>
          <FieldLabel htmlFor="opportunity-pipeline">
            {t("pipeline")}
          </FieldLabel>
          <Select
            value={values.pipelineId || NO_PIPELINE}
            onValueChange={(value) => {
              if (value === null) return;
              setField("pipelineId", value === NO_PIPELINE ? "" : value);
              const next = pipelines.find((pipeline) => pipeline.id === value);
              if (next?.stages[0]) setField("stageId", next.stages[0].id);
            }}
          >
            <SelectTrigger id="opportunity-pipeline" className="w-full">
              <span>
                {pipelines.find((pipeline) => pipeline.id === values.pipelineId)
                  ?.name ?? t("defaultPipeline")}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PIPELINE}>
                {t("defaultPipeline")}
              </SelectItem>
              {pipelines.map((pipeline) => (
                <SelectItem key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            {t("stagesFollowTheSelectedPipeline")}
          </FieldDescription>
        </Field>

        <Field data-invalid={!!errors.status}>
          <FieldLabel htmlFor="opportunity-status">{t("status")}</FieldLabel>
          <Select
            value={values.status}
            onValueChange={(value) => {
              if (value === null) return;
              setField("status", crmOpportunityStatusSchema.parse(value));
            }}
          >
            <SelectTrigger id="opportunity-status" className="w-full">
              <span>{statusLabels(t)[values.status]}</span>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(statusLabels(t)) as CrmOpportunity["status"][]).map(
                (status) => (
                  <SelectItem key={status} value={status}>
                    {statusLabels(t)[status]}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
          <FieldError errors={[errors.status]} />
        </Field>

        {values.status === "lost" || visible(values.lostReason) ? (
          <Field data-invalid={!!errors.lostReason} className="sm:col-span-2">
            <FieldLabel htmlFor="opportunity-lost-reason">
              {t("lostReason")}
            </FieldLabel>
            <Input
              id="opportunity-lost-reason"
              maxLength={CRM_OPPORTUNITY_LOST_REASON_MAX_LENGTH}
              placeholder={t("whyThisDealWasLost")}
              {...form.register("lostReason")}
            />
            <FieldError errors={[errors.lostReason]} />
          </Field>
        ) : null}
      </div>

      <SectionBlock title={t("primaryContact")}>
        <Field>
          <FieldLabel>{t("contact")}</FieldLabel>
          <Combobox
            items={contacts}
            value={selectedContact ?? null}
            itemToStringLabel={(contact: CrmContact) => contact.name}
            filter={(contact: CrmContact, query) =>
              contact.name.toLowerCase().includes(query.toLowerCase())
            }
            onValueChange={(contact) => {
              setField("primaryContactId", contact?.id ?? NO_CONTACT);
              if (contact) {
                if (!values.primaryEmail && contact.emails[0]) {
                  setField("primaryEmail", contact.emails[0].value);
                }
                if (!values.primaryPhone && contact.phones[0]) {
                  setField("primaryPhone", contact.phones[0].value);
                }
              }
            }}
            autoHighlight
          >
            <ComboboxInput
              aria-label={t("searchContacts")}
              placeholder={t("searchContacts1g8me")}
              className="w-full"
            />
            <ComboboxContent sideOffset={6}>
              <ComboboxList>
                {(contact: CrmContact) => (
                  <ComboboxItem key={contact.id} value={contact}>
                    {contact.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
              <ComboboxEmpty>{t("noMatchingContact")}</ComboboxEmpty>
            </ComboboxContent>
          </Combobox>
          <FieldDescription>
            {t("thePersonThisOpportunityIsWith")}
          </FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {visible(values.primaryEmail) ? (
            <Field data-invalid={!!errors.primaryEmail}>
              <FieldLabel htmlFor="opportunity-email">
                {t("primaryEmail")}
              </FieldLabel>
              <Input
                id="opportunity-email"
                type="email"
                placeholder="name@example.com"
                aria-invalid={!!errors.primaryEmail}
                {...form.register("primaryEmail")}
              />
              <FieldError errors={[errors.primaryEmail]} />
            </Field>
          ) : null}
          {visible(values.primaryPhone) ? (
            <Field data-invalid={!!errors.primaryPhone}>
              <FieldLabel htmlFor="opportunity-phone">
                {t("primaryPhone")}
              </FieldLabel>
              <Input
                id="opportunity-phone"
                placeholder="(555) 000-0000"
                aria-invalid={!!errors.primaryPhone}
                {...form.register("primaryPhone")}
              />
              <FieldError errors={[errors.primaryPhone]} />
            </Field>
          ) : null}
        </div>
        <MultiSelectField
          label={t("additionalContacts")}
          summary={`${values.contactIds?.length ?? 0} of ${CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX}`}
          options={contacts
            .filter(
              (contact) =>
                contact.id !== values.primaryContactId &&
                !(values.contactIds ?? []).includes(contact.id),
            )
            .map((contact) => ({ id: contact.id, label: contact.name }))}
          selected={values.contactIds ?? []}
          disabled={
            (values.contactIds?.length ?? 0) >=
            CRM_OPPORTUNITY_ADDITIONAL_CONTACTS_MAX
          }
          onToggle={(id) => {
            const current = values.contactIds ?? [];
            setField(
              "contactIds",
              current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
            );
          }}
          emptyLabel={t("noMoreContactsToAdd")}
        />
        {errors.contactIds ? <FieldError errors={[errors.contactIds]} /> : null}
      </SectionBlock>

      <SectionBlock title={t("details")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {visible(values.amount) ? (
            <Field data-invalid={!!errors.amount}>
              <FieldLabel htmlFor="opportunity-value">{t("value")}</FieldLabel>
              <Input
                id="opportunity-value"
                type="number"
                min={0}
                step="0.01"
                placeholder="0.00"
                aria-invalid={!!errors.amount}
                {...form.register("amount")}
              />
              <FieldError errors={[errors.amount]} />
            </Field>
          ) : null}
          {visible(values.expectedCloseDate) ? (
            <Field data-invalid={!!errors.expectedCloseDate}>
              <FieldLabel htmlFor="opportunity-close-date">
                {t("expectedCloseDate")}
              </FieldLabel>
              <Input
                id="opportunity-close-date"
                type="date"
                aria-invalid={!!errors.expectedCloseDate}
                {...form.register("expectedCloseDate")}
              />
              <FieldError errors={[errors.expectedCloseDate]} />
            </Field>
          ) : null}
          {visible(values.probability) ? (
            <Field data-invalid={!!errors.probability}>
              <FieldLabel htmlFor="opportunity-probability">
                {t("probabilityOverride")}
              </FieldLabel>
              <Input
                id="opportunity-probability"
                type="number"
                min={0}
                max={100}
                step="1"
                placeholder={`${stageOptions.find((stage) => stage.id === values.stageId)?.probability ?? 0}%`}
                aria-invalid={!!errors.probability}
                {...form.register("probability")}
              />
              <FieldDescription>
                {t("leaveEmptyToUseTheStageProbability")}
              </FieldDescription>
              <FieldError errors={[errors.probability]} />
            </Field>
          ) : null}
          {visible(values.businessName) ? (
            <Field data-invalid={!!errors.businessName}>
              <FieldLabel htmlFor="opportunity-business-name">
                {t("businessName")}
              </FieldLabel>
              <Input
                id="opportunity-business-name"
                maxLength={160}
                placeholder="Acme Inc."
                {...form.register("businessName")}
              />
              <FieldError errors={[errors.businessName]} />
            </Field>
          ) : null}
          {visible(values.source) ? (
            <Field data-invalid={!!errors.source}>
              <FieldLabel htmlFor="opportunity-source">
                {t("source")}
              </FieldLabel>
              <Input
                id="opportunity-source"
                maxLength={CRM_OPPORTUNITY_SOURCE_MAX_LENGTH}
                placeholder="Referral"
                {...form.register("source")}
              />
              <FieldError errors={[errors.source]} />
            </Field>
          ) : null}
        </div>

        <Field>
          <FieldLabel htmlFor="opportunity-owner">{t("owner")}</FieldLabel>
          <Input
            id="opportunity-owner"
            value={owner?.name ?? t("workspaceOwner")}
            readOnly
            disabled
          />
          <FieldDescription>
            {t("theWorkspaceOwnerOwnsEveryOpportunityInV1")}
          </FieldDescription>
        </Field>

        <MultiSelectField
          label={t("followers")}
          summary={t("selected", { count: values.followerIds?.length ?? 0 })}
          options={memberOptions}
          selected={values.followerIds ?? []}
          disabled={memberOptions.length === 0}
          onToggle={(id) => {
            const current = values.followerIds ?? [];
            setField(
              "followerIds",
              current.includes(id)
                ? current.filter((entry) => entry !== id)
                : [...current, id],
            );
          }}
          emptyLabel={t("followersArenTAvailableInThisWorkspaceYet")}
        />

        <TagsField
          tags={tags}
          tagIds={values.tagIds ?? []}
          onChange={(tagIds) => setField("tagIds", tagIds)}
        />
      </SectionBlock>

      <Field data-invalid={!!errors.notes}>
        <FieldLabel>{t("notes")}</FieldLabel>
        <RichTextEditor
          ai="note"
          ariaLabel={t("opportunityNotes")}
          placeholder={t("anythingWorthRememberingAboutThisDeal")}
          value={values.notes ?? ""}
          onChange={(html) => setField("notes", html)}
        />
        <FieldError errors={[errors.notes]} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <label
          htmlFor="opportunity-hide-empty"
          className="flex cursor-pointer items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/10"
        >
          {t("hideEmptyFields")}
          <Switch
            id="opportunity-hide-empty"
            checked={hideEmptyFields}
            onCheckedChange={setHideEmptyFields}
          />
        </label>
      </div>

      <FieldError errors={[errors.root]} />
    </form>
  );

  return (
    <>
      {detailsForm}
      <CompanyDrawer
        company={null}
        open={companyDrawerOpen}
        onOpenChange={setCompanyDrawerOpen}
        onCreated={(company) => setField("companyId", company.id)}
      />
    </>
  );
}

/** Disabled by design: CRM field settings live on the CRM page in v1. */
export function ManageFieldsControl() {
  const t = useTranslations("crm");
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="inline-flex" />}>
        <Button type="button" variant="outline" disabled>
          {t("manageFields")}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">
        {t("fieldSettingsOpenFromTheCrmPage")}
      </TooltipContent>
    </Tooltip>
  );
}

function SectionBlock({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
        {children}
      </div>
    </section>
  );
}

function MultiSelectField({
  label,
  summary,
  options,
  selected,
  disabled,
  onToggle,
  emptyLabel,
}: {
  label: string;
  summary: string;
  options: { id: string; label: string }[];
  selected: string[];
  disabled?: boolean;
  onToggle: (id: string) => void;
  emptyLabel: string;
}) {
  const t = useTranslations("crm");
  const [query, setQuery] = useState("");
  const chosen = options.filter((option) => selected.includes(option.id));
  const available = options.filter((option) => !selected.includes(option.id));
  const matches = available.filter((option) =>
    option.label.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      {chosen.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((option) => (
            <span
              key={option.id}
              className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs ring-1 ring-foreground/10"
            >
              {option.label}
              <IconButton
                label={t("removeTmpl", { label: option.label })}
                variant="ghost"
                size="icon-xs"
                disabled={disabled}
                onClick={() => onToggle(option.id)}
              >
                <XIcon aria-hidden />
              </IconButton>
            </span>
          ))}
        </div>
      ) : null}
      <Popover>
        <PopoverTrigger
          render={<Button type="button" variant="outline" size="sm" />}
          disabled={disabled}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          {label} · {summary}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-2">
          <Input
            aria-label={t("searchTmpl", { label: label.toLowerCase() })}
            placeholder={t("search4fto3")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ul className="mt-2 flex max-h-60 flex-col overflow-y-auto">
            {matches.length === 0 ? (
              <li className="py-2 text-[13px] text-muted-foreground">
                {emptyLabel}
              </li>
            ) : (
              matches.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-accent"
                    onClick={() => {
                      onToggle(option.id);
                      setQuery("");
                    }}
                  >
                    <span
                      aria-hidden
                      className="size-3.5 shrink-0 rounded-sm border border-input"
                    />
                    {option.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        </PopoverContent>
      </Popover>
    </Field>
  );
}

function TagsField({
  tags,
  tagIds,
  onChange,
}: {
  tags: readonly CrmTag[];
  tagIds: string[];
  onChange: (tagIds: string[]) => void;
}) {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [savingTag, setSavingTag] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const selected = tagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is CrmTag => tag !== undefined);
  const available = tags.filter((tag) => !tagIds.includes(tag.id));

  async function createTag() {
    const name = newTag.trim();
    if (name === "") return;
    setError(null);
    setSavingTag(true);
    const [createError, tag] = await safe(
      client.crm.createTag({ name, color: null }),
    );
    setSavingTag(false);
    if (!tag) {
      setError(crmErrorMessage(createError, t("couldnTCreateThisTag")));
      return;
    }
    onChange([...tagIds, tag.id]);
    setNewTag("");
    void queryClient.invalidateQueries({ queryKey: orpc.crm.listTags.key() });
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
                onClick={() => onChange(tagIds.filter((id) => id !== tag.id))}
              >
                <XIcon aria-hidden />
              </IconButton>
            </span>
          ))}
        </div>
      ) : null}
      <Combobox
        items={available}
        value={null as CrmTag | null}
        itemToStringLabel={(tag: CrmTag) => tag.name}
        filter={(tag: CrmTag, query) =>
          tag.name.toLowerCase().includes(query.toLowerCase())
        }
        onValueChange={(tag) => {
          if (tag && !tagIds.includes(tag.id)) onChange([...tagIds, tag.id]);
        }}
        autoHighlight
      >
        <ComboboxInput
          aria-label={t("searchTags")}
          placeholder={t("addATag")}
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
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setCreating((current) => !current)}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />

          {t("newTag")}
        </Button>
        {creating ? (
          <>
            <Input
              aria-label={t("newTagName")}
              placeholder={t("tagName")}
              value={newTag}
              maxLength={60}
              disabled={savingTag}
              onChange={(event) => setNewTag(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              disabled={savingTag || newTag.trim() === ""}
              onClick={() => void createTag()}
            >
              {savingTag ? "Creating…" : t("createTag")}
            </Button>
          </>
        ) : null}
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}
