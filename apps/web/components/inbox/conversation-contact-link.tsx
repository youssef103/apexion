"use client";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Unlink2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  Button,
  FieldDescription,
  FieldLabel,
} from "@systemcraft/design-system/components";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@systemcraft/design-system/ui/combobox";
import type { ConversationDetail, CrmContact } from "@systemcraft/shared";
import { conversationKey } from "@/lib/inbox/cache";
import { client, orpc } from "@/lib/orpc/client";
import { crmContactRoute } from "@/lib/routes";

const LINK_FAILED = "Couldn't update the link. Try again.";

/** The Inbox details panel's link to the workspace's CRM contacts. */
export function ConversationContactLink({
  conversationId,
  contactId,
}: {
  conversationId: string;
  contactId: string | null;
}) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: linked } = useQuery({
    queryKey: ["crm-conversation-contact", contactId],
    queryFn: () => client.crm.getContact({ id: contactId ?? "" }),
    enabled: contactId !== null,
  });
  const { data: contactsData } = useQuery(
    orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: 100 },
    }),
  );
  const contacts = contactsData?.contacts ?? [];

  function refresh(nextContactId: string | null) {
    void queryClient.invalidateQueries({
      queryKey: conversationKey(conversationId),
    });
    void queryClient.invalidateQueries({ queryKey: orpc.inbox.list.key() });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContactConversations.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: ["crm-conversation-contact", nextContactId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["crm-conversation-contact", contactId],
    });
  }

  async function change(contact: CrmContact | null) {
    if (pending) return;
    setPending(true);
    setError(null);
    let result: ConversationDetail | { success: true } | null | undefined;
    let failure: unknown;
    if (contact) {
      const [linkError, linked] = await safe(
        client.crm.linkConversation({
          conversationId,
          contactId: contact.id,
        }),
      );
      result = linked;
      failure = linkError;
    } else {
      const [unlinkError, unlinked] = await safe(
        client.crm.unlinkConversation({
          conversationId,
          contactId: contactId ?? "",
        }),
      );
      result = unlinked;
      failure = unlinkError;
    }
    setPending(false);
    if (failure) {
      setError(LINK_FAILED);
      return;
    }
    if (result && "messages" in result) {
      queryClient.setQueryData(conversationKey(conversationId), result);
    }
    refresh(contact?.id ?? null);
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-0.5 text-sm font-semibold tracking-[-0.01em]">
        CRM contact
      </h3>
      <div className="rounded-lg bg-muted/40 p-3">
        {contactId && linked ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={crmContactRoute(linked.id)}
                className="truncate text-sm font-medium underline-offset-4 hover:underline"
              >
                {linked.name}
              </Link>
              <p className="truncate text-xs text-muted-foreground">
                Linked to this conversation
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => void change(null)}
            >
              <Unlink2Icon aria-hidden />
              Unlink
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <FieldLabel>Link to a contact</FieldLabel>
            <Combobox
              items={contacts}
              value={null}
              itemToStringLabel={(contact: CrmContact) => contact.name}
              filter={(contact: CrmContact, query) =>
                contact.name.toLowerCase().includes(query.toLowerCase()) ||
                contact.emails.some((email) =>
                  email.value.toLowerCase().includes(query.toLowerCase()),
                )
              }
              onValueChange={(contact) => {
                if (contact) void change(contact);
              }}
              autoHighlight
            >
              <ComboboxInput
                aria-label="Search contacts to link"
                placeholder="Search contacts…"
                className="w-full"
              />
              <ComboboxContent sideOffset={6}>
                <ComboboxList>
                  {(contact: CrmContact) => (
                    <ComboboxItem key={contact.id} value={contact}>
                      {contact.name}
                    </ComboboxItem>
                  )}
                </ComboboxList>
                <ComboboxEmpty>No matching contact.</ComboboxEmpty>
              </ComboboxContent>
            </Combobox>
            <FieldDescription>
              The whole conversation will appear on the contact&apos;s page.
            </FieldDescription>
          </div>
        )}
        {error ? (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
