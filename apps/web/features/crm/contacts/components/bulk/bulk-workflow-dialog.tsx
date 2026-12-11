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

/** Enrolls the selection in a published workflow, as if its trigger fired. */
export function BulkWorkflowDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <WorkflowForm {...props} />}
    </Dialog>
  );
}

function WorkflowForm({
  onOpenChange,
  selectedIds,
  records,
  onFinished,
}: Props) {
  const t = useTranslations("crm");
  const [workflowId, setWorkflowId] = useState<string | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CrmBulkResult | null>(null);

  const workflows = useQuery(
    orpc.workflows.list.queryOptions({
      input: {
        folderId: null,
        view: "all",
        search: "",
        page: 1,
        pageSize: 100,
      },
    }),
  );
  const published = (workflows.data?.items ?? []).filter(
    (item) => item.status === "published",
  );
  const overLimit = selectedIds.length > CRM_BULK_ACTION_LIMIT;

  const enroll = async () => {
    if (workflowId === null) return;
    setWorking(true);
    setError(null);
    const [enrollError, enrolled] = await safe(
      client.crm.enrollContactsInWorkflow({
        workflowId,
        contactIds: [...selectedIds],
        requestId,
      }),
    );
    setWorking(false);
    if (!enrolled) {
      setError(
        crmErrorMessage(enrollError, t("theContactsCouldnTBeEnrolledTryAgain")),
      );
      return;
    }
    setResult(enrolled);
    onFinished(enrolled);
  };

  return (
    <DialogContent showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{t("triggerAutomation")}</DialogTitle>
        <DialogDescription>
          {t("bulkWorkflowDescription", { count: selectedIds.length })}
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
            <FieldLabel htmlFor="bulk-workflow">{t("workflow")}</FieldLabel>
            <Select
              value={workflowId}
              onValueChange={(value) => setWorkflowId(value)}
            >
              <SelectTrigger id="bulk-workflow" className="w-full">
                <SelectValue placeholder={t("bulkChooseWorkflow")}>
                  {(value: unknown) =>
                    published.find((item) => item.id === value)?.name ??
                    t("bulkChooseWorkflow")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {published.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {workflows.isPending ? (
            <p className="text-sm text-muted-foreground">{t("loading")}</p>
          ) : workflows.isError ? (
            <p className="text-sm text-destructive">
              {t("bulkWorkflowsLoadFailed")}
            </p>
          ) : published.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("bulkNoPublishedWorkflows")}
            </p>
          ) : null}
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
              disabled={working || overLimit || workflowId === null}
              onClick={() => void enroll()}
            >
              {working ? t("bulkEnrolling") : t("bulkEnroll")}
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
