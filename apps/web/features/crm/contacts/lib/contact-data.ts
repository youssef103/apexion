import type { CrmContact, CrmContactList } from "@systemcraft/shared";

/**
 * The detail page's cache key. The filter engine has no `id` field, so a
 * single contact is found by scanning `listContacts` pages.
 * TODO: a `getContact(id)` procedure (or an `id` filter in the engine) would
 * replace this scan; it works at v1 scale.
 */
export function contactDetailQueryKey(contactId: string) {
  return ["crm-contact-detail", contactId] as const;
}

const PAGE_SIZE = 100;
/** A runaway scan guard: 50 pages of 100 contacts. */
const MAX_PAGES = 50;

export async function fetchContactById(
  listContacts: (input: {
    filters: { groups: [] };
    page: number;
    pageSize: number;
  }) => Promise<CrmContactList>,
  contactId: string,
): Promise<CrmContact | null> {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { contacts, pageCount } = await listContacts({
      filters: { groups: [] },
      page,
      pageSize: PAGE_SIZE,
    });
    const found = contacts.find((contact) => contact.id === contactId);
    if (found) return found;
    if (page >= pageCount) return null;
  }
  return null;
}

/** Every contact across pages, for correct detail-page position and neighbours. */
export async function fetchAllContactsForDetail(
  listContacts: (input: {
    filters: { groups: [] };
    page: number;
    pageSize: number;
  }) => Promise<CrmContactList>,
): Promise<CrmContactList> {
  const contacts: CrmContact[] = [];
  let total = 0;
  let pageCount = 1;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await listContacts({
      filters: { groups: [] },
      page,
      pageSize: PAGE_SIZE,
    });
    contacts.push(...result.contacts);
    total = result.total;
    pageCount = result.pageCount;
    if (page >= pageCount) break;
  }
  return { contacts, total, pageCount };
}
