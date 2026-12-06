"use client";

import { useQuery } from "@tanstack/react-query";
import {
  buildSampleContact,
  type MergeContact,
  type MergeCustomField,
} from "@systemcraft/shared";
import { useMemo } from "react";
import { orpc } from "@/lib/orpc/client";

export type MergeSampleOption = {
  /** `null` is the generic sample contact. */
  id: string | null;
  label: string;
  contact: MergeContact;
};

const SAMPLE_COUNT = 5;

/**
 * Contacts offered for previewing merge fields. Reads the first few contacts
 * when the viewer can (a failed or forbidden read just leaves the generic
 * sample), so the preview never depends on CRM access.
 */
export function useMergeSamples(customFields: readonly MergeCustomField[]) {
  const query = useQuery({
    ...orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: SAMPLE_COUNT },
    }),
    retry: false,
    staleTime: 60_000,
  });
  const contacts = query.data?.contacts;
  const generic = useMemo(
    () => buildSampleContact(customFields),
    [customFields],
  );
  const real = useMemo(
    () =>
      (contacts ?? [])
        .slice(0, SAMPLE_COUNT)
        .map((contact): MergeSampleOption => ({
          id: contact.id,
          label: contact.name,
          contact,
        })),
    [contacts],
  );
  return { generic, real, isLoading: query.isPending };
}
