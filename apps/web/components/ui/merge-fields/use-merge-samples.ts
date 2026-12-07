"use client";

import { useQuery } from "@tanstack/react-query";
import {
  buildSampleContact,
  type MergeCustomField,
} from "@systemcraft/shared";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";
import {
  MERGE_SAMPLE_COUNT,
  selectMergeSampleContacts,
} from "./merge-sample-logic";
export type { MergeSampleOption } from "./merge-sample-logic";

/**
 * Contacts offered for previewing merge fields. Reads the first few contacts
 * when the viewer can (a failed or forbidden read just leaves the generic
 * sample), so the preview never depends on CRM access.
 */
export function useMergeSamples(
  customFields: readonly MergeCustomField[],
  enabled = true,
) {
  const query = useQuery({
    ...orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: MERGE_SAMPLE_COUNT },
    }),
    retry: false,
    staleTime: 60_000,
    enabled,
  });
  const contacts = query.data?.contacts;
  const generic = useMemo(
    () => buildSampleContact(customFields),
    [customFields],
  );
  const real = useMemo(
    () => selectMergeSampleContacts(contacts, enabled),
    [contacts, enabled],
  );
  return { generic, real, isLoading: query.isPending };
}
