"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@systemcraft/design-system/components";
import { TriangleAlertIcon } from "lucide-react";

/** A warning icon for sources that contradict each other (2+ items). */
export function ConflictWarning({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;
  const label = `Conflicts with ${count} other ${count === 1 ? "source" : "sources"}`;
  const detail = `${label}. These sources give different answers to the same question. Review both and correct the knowledge base so the agent doesn't give conflicting replies.`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            tabIndex={0}
            className={`flex size-7 shrink-0 items-center justify-center rounded-md text-destructive outline-none transition-colors duration-150 ease-out-expo focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none ${className ?? ""}`}
          />
        }
      >
        <TriangleAlertIcon className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent side="bottom">{detail}</TooltipContent>
    </Tooltip>
  );
}

/** A warning icon with a tooltip explaining unanswered knowledge gaps. */
export function GapWarning({
  count,
  subject,
  className,
}: {
  count: number;
  /** What the gaps are about, e.g. "this source" or "this knowledge base". */
  subject: string;
  className?: string;
}) {
  if (count <= 0) return null;
  const label = `${count} unanswered ${count === 1 ? "question" : "questions"} about ${subject}`;
  const detail = `${label}. The agent couldn't find the answer, so this text is not part of the knowledge base it reads. Add the answer to fix the gap.`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            tabIndex={0}
            className={`flex size-7 shrink-0 items-center justify-center rounded-md text-warning outline-none transition-colors duration-150 ease-out-expo focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none ${className ?? ""}`}
          />
        }
      >
        <TriangleAlertIcon className="size-4" aria-hidden />
      </TooltipTrigger>
      <TooltipContent side="bottom">{detail}</TooltipContent>
    </Tooltip>
  );
}
