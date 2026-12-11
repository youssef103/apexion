"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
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

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  records: ReadonlyMap<string, CrmContact>;
  onFinished: (result: CrmBulkResult) => void;
};

/** Creates one open opportunity per selected contact, in a chosen pipeline stage. */
export function BulkOpportunityDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <OpportunityForm {...props} />}
    </Dialog>
  );
}

function OpportunityForm({
  onOpenChange,
  selectedIds,
  records,
  onFinished,
}: Props) {
  const t = useTranslations("crm");
  const [pipelineChoice, setPipelineChoice] = useState<string | null>(null);
  const [stageChoice, setStageChoice] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CrmBulkResult | null>(null);

  const pipelines = useQuery(orpc.crm.listPipelines.queryOptions());
  const list = pipelines.data?.pipelines ?? [];
  const pipeline =
    list.find((item) => item.id === pipelineChoice) ?? list[0] ?? null;
  const stages = [...(pipeline?.stages ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const stage =
    stages.find((item) => item.id === stageChoice) ?? stages[0] ?? null;
  const overLimit = selectedIds.length > CRM_BULK_ACTION_LIMIT;

  const create = async () => {
    if (!stage) return;
    setWorking(true);
    setError(null);
    const [createError, created] = await safe(
      client.crm.createOpportunitiesForContacts({
        contactIds: [...selectedIds],
        stageId: stage.id,
      }),
    );
    setWorking(false);
    if (!created) {
      setError(
        crmErrorMessage(
          createError,
          t("theOpportunitiesCouldnTBeCreatedTryAgain"),
        ),
      );
      return;
    }
    setResult(created);
    onFinished(created);
  };

  return (
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{t("manageOpportunities")}</DialogTitle>
        <DialogDescription>
          {t("bulkOpportunitiesDescription", { count: selectedIds.length })}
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
            <FieldLabel htmlFor="bulk-opportunity-pipeline">
              {t("pipeline")}
            </FieldLabel>
            <Select
              value={pipeline?.id ?? null}
              onValueChange={(value) => {
                setPipelineChoice(value);
                setStageChoice(null);
              }}
            >
              <SelectTrigger id="bulk-opportunity-pipeline" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    list.find((item) => item.id === value)?.name ?? ""
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {list.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="bulk-opportunity-stage">
              {t("stage")}
            </FieldLabel>
            <Select
              value={stage?.id ?? null}
              onValueChange={(value) => setStageChoice(value)}
            >
              <SelectTrigger id="bulk-opportunity-stage" className="w-full">
                <SelectValue>
                  {(value: unknown) =>
                    stages.find((item) => item.id === value)?.name ?? ""
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stages.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {pipelines.isError && (
            <p className="text-sm text-destructive">
              {t("bulkPipelinesLoadFailed")}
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
              disabled={working || overLimit || stage === null}
              onClick={() => void create()}
            >
              {working ? t("bulkCreating") : t("create")}
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
