"use client";
import { useTranslations } from "next-intl";

import { Badge } from "@systemcraft/design-system/components";
import type {
  CrmImportMode,
  CrmImportObject,
  CrmImportStatus,
} from "@systemcraft/shared";
import { cn } from "@/lib/utils";

function statusVariant(status: CrmImportStatus) {
  switch (status) {
    case "running":
      return "secondary";
    case "completed":
      return "default";
    case "completed_with_errors":
      return "outline";
    case "failed":
      return "destructive";
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled status: ${String(unhandled)}`);
    }
  }
}

function statusLabel(
  status: CrmImportStatus,
  t: (key: string) => string,
): string {
  switch (status) {
    case "running":
      return t("running");
    case "completed":
      return t("completed");
    case "completed_with_errors":
      return t("withErrors");
    case "failed":
      return t("failed");
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled status: ${String(unhandled)}`);
    }
  }
}

/** The run's state; only completed reads as filled, failed as destructive. */
export function ImportStatusBadge({
  status,
  className,
}: {
  status: CrmImportStatus;
  className?: string;
}) {
  const t = useTranslations("crm");
  const variant = statusVariant(status);
  return (
    <Badge
      variant={variant}
      className={cn(
        variant === "outline" && "text-muted-foreground",
        className,
      )}
    >
      {statusLabel(status, t)}
    </Badge>
  );
}

export function importObjectLabel(
  object: CrmImportObject,
  t: (key: string) => string,
): string {
  switch (object) {
    case "contact":
      return t("contacts");
    case "company":
      return t("companies");
    case "opportunity":
      return t("opportunities");
    default: {
      const unhandled: never = object;
      throw new Error(`Unhandled object: ${String(unhandled)}`);
    }
  }
}

export function importModeLabel(
  mode: CrmImportMode,
  t: (key: string) => string,
): string {
  switch (mode) {
    case "create":
      return t("create");
    case "create_update":
      return t("createAndUpdate");
    case "update":
      return t("update");
    default: {
      const unhandled: never = mode;
      throw new Error(`Unhandled mode: ${String(unhandled)}`);
    }
  }
}
