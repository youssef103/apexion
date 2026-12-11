"use client";
import { useTranslations } from "next-intl";

import type {
  CrmBulkReason,
  CrmBulkResult,
  CrmContact,
} from "@systemcraft/shared";
import { Badge } from "@systemcraft/design-system/components";
import { ScrollArea } from "@systemcraft/design-system/ui/scroll-area";

type Translate = (key: string) => string;

const REASON_KEYS: Record<CrmBulkReason, string> = {
  notFound: "bulkReasonNotFound",
  dnd: "bulkReasonDnd",
  noAddress: "bulkReasonNoAddress",
  channelOff: "bulkReasonChannelOff",
  channelNotConnected: "bulkReasonChannelNotConnected",
  noMailbox: "bulkReasonNoMailbox",
  noOpenConversation: "bulkReasonNoOpenConversation",
  workflowNotPublished: "bulkReasonWorkflowNotPublished",
  unavailable: "bulkReasonUnavailable",
};

export function bulkReasonLabel(
  reason: CrmBulkReason | null,
  translate: Translate,
): string {
  return translate(REASON_KEYS[reason ?? "unavailable"]);
}

/** True when every picked contact was handled: the selection can be cleared. */
export function bulkFullyDone(
  result: Pick<CrmBulkResult, "skipped" | "failed">,
) {
  return result.skipped === 0 && result.failed === 0;
}

/**
 * The outcome of a bulk action: the counts, then each contact that was
 * skipped or failed with its reason. Never reads as success unless every
 * contact was done.
 */
export function BulkOutcome({
  result,
  records,
}: {
  result: CrmBulkResult;
  records: ReadonlyMap<string, CrmContact>;
}) {
  const t = useTranslations("crm");
  const problems = result.results.filter((item) => item.status !== "done");
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <p className="text-sm font-medium">
        {t("bulkOutcomeSummary", {
          done: result.done,
          skipped: result.skipped,
          failed: result.failed,
        })}
      </p>
      {problems.length > 0 && (
        <ScrollArea className="max-h-48">
          <ul className="flex flex-col gap-1.5">
            {problems.map((item) => (
              <li
                key={item.contactId}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="truncate">
                  {records.get(item.contactId)?.name ?? item.contactId}
                </span>
                <Badge
                  variant={
                    item.status === "failed" ? "destructive" : "secondary"
                  }
                  className="shrink-0"
                >
                  {bulkReasonLabel(item.reason, t)}
                </Badge>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  );
}
