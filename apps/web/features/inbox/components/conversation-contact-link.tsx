"use client";

import { safe } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Unlink2Icon, UserPlusIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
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
import { conversationKey } from "@/features/inbox/lib/cache";
import { client, orpc } from "@/lib/orpc/client";
import { crmContactRoute } from "@/lib/routes";

/** The Inbox details panel's link to the workspace's CRM contacts. */
export function ConversationContactLink({
  conversationId,
  contactId,
  contactName,
}: {
  conversationId: string;
  contactId: string | null;
  contactName: string | null;
}) {
  const t = useTranslations("inbox");
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<CrmContact[]>([]);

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
      setError(t("crmContact.linkFailed"));
      return;
    }
    if (result && "messages" in result) {
      queryClient.setQueryData(conversationKey(conversationId), result);
    }
    setMatches([]);
    refresh(contact?.id ?? null);
  }

  async function create(force: boolean) {
    if (pending) return;
    setPending(true);
    setError(null);
    const [failure, result] = await safe(
      client.crm.createContactFromConversation({ conversationId, force }),
    );
    setPending(false);
    if (failure) {
      setError(t("crmContact.createFailed"));
      return;
    }
    if (result.created) {
      setMatches([]);
      toast.success(t("crmContact.created"));
      void queryClient.invalidateQueries({
        queryKey: orpc.crm.listContacts.key(),
      });
      refresh(result.created.id);
      return;
    }
    setMatches(result.matches);
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-0.5 text-sm font-semibold tracking-[-0.01em]">
        {t("crmContact.sectionTitle")}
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
                {t("crmContact.linkedNote")}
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
              {t("crmContact.unlink")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {matches.length > 0 ? (
              <div role="status" className="rounded-lg bg-warning/10 p-2.5">
                <p className="text-xs font-medium text-warning-text">
                  {t("crmContact.duplicateTitle")}
                </p>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {matches.map((match) => (
                    <li
                      key={match.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <Link
                          href={crmContactRoute(match.id)}
                          className="truncate text-sm font-medium underline-offset-4 hover:underline"
                        >
                          {match.name}
                        </Link>
                        <p className="truncate text-xs text-warning-text">
                          {match.emails[0]?.value ?? match.phones[0]?.value}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => void change(match)}
                      >
                        {t("crmContact.linkExisting")}
                      </Button>
                    </li>
                  ))}
                </ul>
                {matches.length === 1 ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="mt-2 h-auto px-0"
                    disabled={pending}
                    onClick={() => void create(true)}
                  >
                    {t("crmContact.createAnyway")}
                  </Button>
                ) : (
                  <p className="mt-2 text-xs text-warning-text">
                    {t("crmContact.duplicateHint")}
                  </p>
                )}
              </div>
            ) : null}
            {contactName && matches.length === 0 ? (
              <div className="flex flex-col gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={pending}
                  onClick={() => void create(false)}
                >
                  <UserPlusIcon aria-hidden />
                  {t("crmContact.create")}
                </Button>
                <FieldDescription>
                  {t("crmContact.createHint")}
                </FieldDescription>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <FieldLabel>{t("crmContact.linkLabel")}</FieldLabel>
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
                  aria-label={t("crmContact.searchAria")}
                  placeholder={t("crmContact.searchPlaceholder")}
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
                  <ComboboxEmpty>{t("crmContact.searchEmpty")}</ComboboxEmpty>
                </ComboboxContent>
              </Combobox>
              <FieldDescription>{t("crmContact.linkHint")}</FieldDescription>
            </div>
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
