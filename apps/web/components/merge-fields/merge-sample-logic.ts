import type { MergeContact } from "@systemcraft/shared";

export type MergeSampleOption = {
  id: string | null;
  label: string;
  contact: MergeContact;
};

export const MERGE_SAMPLE_COUNT = 5;

export function selectMergeSampleContacts<
  T extends MergeContact & { id: string; name: string },
>(contacts: readonly T[] | undefined, enabled: boolean): MergeSampleOption[] {
  if (!enabled) return [];
  return (contacts ?? []).slice(0, MERGE_SAMPLE_COUNT).map((contact) => ({
    id: contact.id,
    label: contact.name,
    contact,
  }));
}
