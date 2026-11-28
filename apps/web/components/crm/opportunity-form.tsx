"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { safe } from "@orpc/client";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Loader2Icon } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@systemcraft/design-system/components";
import {
  CrmOpportunityNotFoundError,
  CRM_OPPORTUNITY_TITLE_MAX_LENGTH,
  crmOpportunityStatusSchema,
  saveCrmOpportunitySchema,
  type CrmOpportunity,
  type CrmOpportunityList,
} from "@systemcraft/shared";
import { RichTextEditor } from "./rich-text/rich-text-editor";

import { crmErrorMessage } from "./crm-errors";

/** The Select sentinel for "no primary contact"; the schema maps it to null. */
const NO_CONTACT = "none";

/**
 * Form values are strings (and the sentinel) while every saved value is still
 * judged by the shared opportunity schema. The conversation the opportunity
 * came from isn't a field; the caller keeps it on edits.
 */
const opportunityFormSchema = z.object({
  title: saveCrmOpportunitySchema.shape.title,
  companyId: saveCrmOpportunitySchema.shape.companyId,
  primaryContactId: z
    .string()
    .transform((value) => (value === "" || value === NO_CONTACT ? null : value))
    .pipe(saveCrmOpportunitySchema.shape.primaryContactId.unwrap()),
  stageId: saveCrmOpportunitySchema.shape.stageId,
  status: crmOpportunityStatusSchema,
  amount: z
    .string()
    .transform((value) => (value === "" ? null : Number(value)))
    .pipe(saveCrmOpportunitySchema.shape.amount.unwrap()),
  expectedCloseDate: z
    .string()
    .transform((value) => (value === "" ? null : value))
    .pipe(saveCrmOpportunitySchema.shape.expectedCloseDate.unwrap()),
  notes: saveCrmOpportunitySchema.shape.notes,
});

type OpportunityFormInput = z.input<typeof opportunityFormSchema>;
type OpportunityFormValues = z.output<typeof opportunityFormSchema>;

export const opportunityStatusLabels = (
  t: (key: string) => string,
): Record<CrmOpportunity["status"], string> => ({
  open: t("open"),
  won: t("won"),
  lost: t("lost"),
  abandon: "Abandon",
});

/** The workspace's currency, formatted the same on server and client. */
export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(
    amount,
  );
}

function fieldValuesFromOpportunity(
  opportunity: CrmOpportunity | undefined,
  defaultStageId: string | undefined,
): OpportunityFormInput {
  return {
    title: opportunity?.title ?? "",
    companyId: opportunity?.companyId ?? "",
    primaryContactId: opportunity?.primaryContactId ?? NO_CONTACT,
    stageId: opportunity?.stageId ?? defaultStageId ?? "",
    status: opportunity?.status ?? "open",
    amount:
      opportunity?.amount === undefined || opportunity?.amount === null
        ? ""
        : String(opportunity.amount),
    expectedCloseDate: opportunity?.expectedCloseDate ?? "",
    notes: opportunity?.notes ?? "",
  };
}

/**
 * The opportunity create and edit form, shared by the board's new-opportunity
 * dialog and the opportunity drawer's edit mode.
 */
export function OpportunityForm({
  opportunity,
  defaultStageId,
  onSaved,
  onCancel,
}: {
  opportunity?: CrmOpportunity;
  defaultStageId?: string;
  onSaved: (record: CrmOpportunity) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("crm");
  const {
    data: { stages },
  } = useSuspenseQuery(orpc.crm.getSettings.queryOptions());
  const {
    data: { companies },
  } = useSuspenseQuery(
    orpc.crm.listCompanies.queryOptions({ input: { filters: { groups: [] } } }),
  );
  const {
    data: { contacts },
  } = useSuspenseQuery(
    orpc.crm.listContacts.queryOptions({ input: { filters: { groups: [] } } }),
  );
  const queryClient = useQueryClient();
  const form = useForm<OpportunityFormInput, unknown, OpportunityFormValues>({
    resolver: zodResolver(opportunityFormSchema),
    defaultValues: fieldValuesFromOpportunity(opportunity, defaultStageId),
  });
  const { errors, isSubmitting } = form.formState;
  const companyId = useWatch({ control: form.control, name: "companyId" });
  const primaryContactId = useWatch({
    control: form.control,
    name: "primaryContactId",
  });
  const stageId = useWatch({ control: form.control, name: "stageId" });
  const status = useWatch({ control: form.control, name: "status" }) ?? "open";
  const notes = useWatch({ control: form.control, name: "notes" });
  const companyChoices = [...companies].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const contactChoices = contacts.filter(
    (contact) => contact.companyId === companyId,
  );

  const onSubmit = form.handleSubmit(async (values) => {
    const [error, saved] = await safe(
      opportunity
        ? client.crm.updateOpportunity({
            id: opportunity.id,
            ...values,
            // A full save: keep the conversation the opportunity came from.
            conversationId: opportunity.conversationId,
          })
        : client.crm.createOpportunity(values),
    );
    if (!saved) {
      if (error instanceof CrmOpportunityNotFoundError) {
        void queryClient.invalidateQueries({
          queryKey: orpc.crm.listOpportunities.queryKey(),
        });
      }
      form.setError("root", {
        message: crmErrorMessage(
          error,
          t("couldnTSaveThisOpportunityTryAgain"),
        ),
      });
      return;
    }
    queryClient.setQueryData<CrmOpportunityList>(
      orpc.crm.listOpportunities.queryKey(),
      (current) => {
        const others = current?.opportunities.filter(
          (entry) => entry.id !== saved.id,
        );
        const opportunities = [...(others ?? []), saved].sort((a, b) =>
          a.createdAt < b.createdAt ? -1 : 1,
        );
        return { opportunities };
      },
    );
    onSaved(saved);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field data-invalid={!!errors.title}>
        <FieldLabel htmlFor="crm-opportunity-title">{t("title")}</FieldLabel>
        <Input
          id="crm-opportunity-title"
          maxLength={CRM_OPPORTUNITY_TITLE_MAX_LENGTH}
          autoComplete="off"
          placeholder="Website redesign"
          aria-invalid={!!errors.title}
          {...form.register("title")}
        />
        <FieldError errors={[errors.title]} />
      </Field>
      <Field data-invalid={!!errors.companyId}>
        <FieldLabel htmlFor="crm-opportunity-company">
          {t("company")}
        </FieldLabel>
        <Select
          value={companyId}
          onValueChange={(value) => {
            if (value === null) return;
            void form.setValue("companyId", value, { shouldDirty: true });
            const current = form.getValues("primaryContactId");
            if (
              current !== NO_CONTACT &&
              !contacts.some(
                (contact) =>
                  contact.id === current && contact.companyId === value,
              )
            ) {
              void form.setValue("primaryContactId", NO_CONTACT, {
                shouldDirty: true,
              });
            }
          }}
        >
          <SelectTrigger id="crm-opportunity-company" className="w-full">
            <span>
              {companies.find((company) => company.id === companyId)?.name ??
                t("pickACompany")}
            </span>
          </SelectTrigger>
          <SelectContent>
            {companyChoices.map((company) => (
              <SelectItem key={company.id} value={company.id}>
                {company.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {companies.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("opportunitiesBelongToACompanySoAddOneFirst")}
          </p>
        ) : null}
        <FieldError errors={[errors.companyId]} />
      </Field>
      <Field data-invalid={!!errors.primaryContactId}>
        <FieldLabel htmlFor="crm-opportunity-contact">
          {t("primaryContact")}
        </FieldLabel>
        <Select
          value={primaryContactId}
          disabled={companyId === ""}
          onValueChange={(value) => {
            if (value === null) return;
            void form.setValue("primaryContactId", value, {
              shouldDirty: true,
            });
          }}
        >
          <SelectTrigger id="crm-opportunity-contact" className="w-full">
            <span>
              {contactChoices.find((contact) => contact.id === primaryContactId)
                ?.name ?? t("noContact")}
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CONTACT}>{t("noContact")}</SelectItem>
            {contactChoices.map((contact) => (
              <SelectItem key={contact.id} value={contact.id}>
                {contact.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError errors={[errors.primaryContactId]} />
      </Field>
      <Field data-invalid={!!errors.stageId}>
        <FieldLabel htmlFor="crm-opportunity-stage">{t("stage")}</FieldLabel>
        <Select
          value={stageId ?? ""}
          onValueChange={(value) => {
            if (value === null) return;
            void form.setValue("stageId", value, { shouldDirty: true });
          }}
        >
          <SelectTrigger id="crm-opportunity-stage" className="w-full">
            <span>
              {stages.find((stage) => stage.id === stageId)?.name ??
                t("pickAStage")}
            </span>
          </SelectTrigger>
          <SelectContent>
            {stages.map((stage) => (
              <SelectItem key={stage.id} value={stage.id}>
                {stage.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {stages.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("setUpYourPipelineStagesInTheCrmSettingsFirst")}
          </p>
        ) : null}
        <FieldError errors={[errors.stageId]} />
      </Field>
      <Field data-invalid={!!errors.status}>
        <FieldLabel htmlFor="crm-opportunity-status">{t("status")}</FieldLabel>
        <Select
          value={status}
          onValueChange={(value) => {
            if (value === null) return;
            void form.setValue(
              "status",
              crmOpportunityStatusSchema.parse(value),
              { shouldDirty: true },
            );
          }}
        >
          <SelectTrigger id="crm-opportunity-status" className="w-full">
            <span>{opportunityStatusLabels(t)[status]}</span>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.keys(
                opportunityStatusLabels(t),
              ) as CrmOpportunity["status"][]
            ).map((status) => (
              <SelectItem key={status} value={status}>
                {opportunityStatusLabels(t)[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError errors={[errors.status]} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={!!errors.amount}>
          <FieldLabel htmlFor="crm-opportunity-amount">
            {t("amount")}
          </FieldLabel>
          <Input
            id="crm-opportunity-amount"
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            aria-invalid={!!errors.amount}
            {...form.register("amount")}
          />
          <FieldError errors={[errors.amount]} />
        </Field>
        <Field data-invalid={!!errors.expectedCloseDate}>
          <FieldLabel htmlFor="crm-opportunity-close-date">
            {t("expectedCloseDate")}
          </FieldLabel>
          <Input
            id="crm-opportunity-close-date"
            type="date"
            aria-invalid={!!errors.expectedCloseDate}
            {...form.register("expectedCloseDate")}
          />
          <FieldError errors={[errors.expectedCloseDate]} />
        </Field>
      </div>
      <Field data-invalid={!!errors.notes}>
        <FieldLabel>{t("notes")}</FieldLabel>
        <RichTextEditor
          ariaLabel={t("opportunityNotes")}
          placeholder={t("anythingWorthRememberingAboutThisDeal")}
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
      <div className="flex items-center justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={
            isSubmitting || companies.length === 0 || stages.length === 0
          }
        >
          {isSubmitting ? (
            <Loader2Icon
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : null}
          {opportunity ? t("saveChanges") : t("createOpportunity")}
        </Button>
      </div>
    </form>
  );
}
