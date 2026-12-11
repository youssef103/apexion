"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CRM_BULK_ACTION_LIMIT,
  type CrmBulkResult,
  type CrmContact,
} from "@systemcraft/shared";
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
} from "@systemcraft/design-system/components";
import { Input } from "@systemcraft/design-system/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/ui/select";
import { client, orpc } from "@/lib/orpc/client";
import { crmErrorMessage } from "@/features/crm/shared";
import { BulkOutcome } from "./bulk-outcome";

const NO_COMPANY = "none";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  records: ReadonlyMap<string, CrmContact>;
  onFinished: (result: CrmBulkResult) => void;
};

/** Sets one company on the selection, or removes the company from each contact. */
export function BulkCompanyDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <CompanyForm {...props} />}
    </Dialog>
  );
}

function CompanyForm({
  onOpenChange,
  selectedIds,
  records,
  onFinished,
}: Props) {
  const t = useTranslations("crm");
  const [search, setSearch] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CrmBulkResult | null>(null);

  const companies = useQuery({
    ...orpc.crm.listCompanies.queryOptions({
      input: {
        filters: { groups: [] },
        page: 1,
        pageSize: 100,
        ...(search.trim() === "" ? {} : { search: search.trim() }),
      },
    }),
    placeholderData: keepPreviousData,
  });
  const items = companies.data?.companies ?? [];
  const overLimit = selectedIds.length > CRM_BULK_ACTION_LIMIT;

  const apply = async () => {
    if (choice === null) return;
    setWorking(true);
    setError(null);
    const [applyError, applied] = await safe(
      client.crm.setContactsCompany({
        contactIds: [...selectedIds],
        companyId: choice === NO_COMPANY ? null : choice,
      }),
    );
    setWorking(false);
    if (!applied) {
      setError(
        crmErrorMessage(applyError, t("theCompanyCouldnTBeChangedTryAgain")),
      );
      return;
    }
    setResult(applied);
    onFinished(applied);
  };

  return (
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{t("manageCompanies")}</DialogTitle>
        <DialogDescription>
          {t("bulkCompaniesDescription", { count: selectedIds.length })}
        </DialogDescription>
      </DialogHeader>
      {result !== null ? (
        <>
          <BulkOutcome result={result} records={records} />
          <DialogFooter>
            <DialogClose render={<Button />}>{t("done")}</DialogClose>
          </DialogFooter>
        </>
      ) : (
        <>
          <Field>
            <FieldLabel htmlFor="bulk-company-search">
              {t("searchCompanies")}
            </FieldLabel>
            <Input
              id="bulk-company-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="bulk-company">{t("company")}</FieldLabel>
            <Select value={choice} onValueChange={(value) => setChoice(value)}>
              <SelectTrigger id="bulk-company" className="w-full">
                <SelectValue placeholder={t("bulkChooseCompany")}>
                  {(value: unknown) =>
                    value === NO_COMPANY
                      ? t("bulkRemoveCompany")
                      : (items.find((item) => item.id === value)?.name ??
                        t("bulkChooseCompany"))
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_COMPANY}>
                  {t("bulkRemoveCompany")}
                </SelectItem>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {companies.isError && (
            <p className="text-sm text-destructive">
              {t("bulkCompaniesLoadFailed")}
            </p>
          )}
          {overLimit && (
            <p className="text-sm text-destructive">
              {t("bulkLimitExceeded", { limit: CRM_BULK_ACTION_LIMIT })}
            </p>
          )}
          {error !== null && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={working || overLimit || choice === null}
              onClick={() => void apply()}
            >
              {working ? t("applying") : t("apply")}
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
