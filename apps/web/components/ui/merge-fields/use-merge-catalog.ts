"use client";

import { useQuery } from "@tanstack/react-query";
import {
  buildMergeCatalog,
  type MergeCatalogGroup,
  type MergeCustomField,
  type MergeCustomValue,
  type MergeNamespace,
} from "@systemcraft/shared";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";

export type MergeCatalogStatus =
  /** Custom fields and values are still loading; standard fields work. */
  | "loading"
  /** Everything loaded. */
  | "ready"
  /** One source failed (permission, feature off, network): standard fields plus the other source. */
  | "partial"
  /** Both failed: standard fields only. */
  | "error";

export type MergeCatalog = {
  groups: MergeCatalogGroup[];
  customFields: MergeCustomField[];
  customValues: MergeCustomValue[];
  status: MergeCatalogStatus;
  /**
   * Namespaces whose data is not available. Pass to `validateMergeTokens` so a
   * list that could not load never produces "unknown field" false alarms.
   */
  skipNamespaces: MergeNamespace[];
};

const STALE_MS = 60_000;

/**
 * The merge fields a person may insert: the standard contact fields plus the
 * workspace's active custom fields (`orpc.crm.listCustomFields`) and custom
 * values (`orpc.customValues.list`). Never throws and never blocks: while the
 * lists load, or when they cannot be read (no permission, contacts area off),
 * the standard fields are still offered.
 */
export function useMergeCatalog(): MergeCatalog {
  const fields = useQuery({
    ...orpc.crm.listCustomFields.queryOptions(),
    retry: false,
    staleTime: STALE_MS,
  });
  const values = useQuery({
    ...orpc.customValues.list.queryOptions(),
    retry: false,
    staleTime: STALE_MS,
  });

  const fieldRows = fields.data?.customFields;
  const valueRows = values.data?.values;

  return useMemo(() => {
    const customFields = fieldRows ?? [];
    const customValues = valueRows ?? [];
    const skipNamespaces: MergeNamespace[] = [];
    if (!fieldRows) skipNamespaces.push("custom_fields");
    if (!valueRows) skipNamespaces.push("custom_values");
    const loading = fields.isPending || values.isPending;
    const status: MergeCatalogStatus = loading
      ? "loading"
      : skipNamespaces.length === 0
        ? "ready"
        : skipNamespaces.length === 2
          ? "error"
          : "partial";
    return {
      groups: buildMergeCatalog({ customFields, customValues }),
      customFields,
      customValues,
      status,
      skipNamespaces,
    };
  }, [fieldRows, valueRows, fields.isPending, values.isPending]);
}
