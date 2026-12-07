"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@systemcraft/design-system/components";
import { client } from "@/lib/orpc/client";
import { crmContactRoute, routes } from "@/lib/routes";
import {
  DetailUtilityPanel,
  DetailUtilityRail,
  type RailPanel,
} from "./detail-utility-rail";
import { ContactChat } from "./contact-chat";
import { ContactIdentity } from "./contact-identity";
import {
  contactDetailQueryKey,
  fetchAllContactsForDetail,
  fetchContactById,
} from "@/features/crm/contacts/lib/contact-data";

/**
 * A contact's detail page: the identity form on the left, a conversations
 * pointer in the middle, and notes plus tasks on the right. The contact is
 * loaded by scanning the contacts list; see `contact-data.ts` for why.
 */
export function ContactDetail({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const router = useRouter();
  const [activePanel, setActivePanel] = useState<RailPanel | null>(null);
  const { data: contact } = useSuspenseQuery({
    queryKey: contactDetailQueryKey(contactId),
    queryFn: () =>
      fetchContactById((input) => client.crm.listContacts(input), contactId),
  });
  const {
    data: { contacts, total: contactTotal },
  } = useSuspenseQuery({
    queryKey: ["crm-contact-list-for-detail"] as const,
    queryFn: () =>
      fetchAllContactsForDetail((input) => client.crm.listContacts(input)),
  });
  const index = contacts.findIndex((entry) => entry.id === contactId);
  const previous = index > 0 ? contacts[index - 1] : null;
  const next =
    index >= 0 && index < contacts.length - 1 ? contacts[index + 1] : null;

  if (!contact) {
    return (
      <Empty className="bg-card ring-1 ring-foreground/10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ArrowLeftIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("thisContactDoesnTExist")}</EmptyTitle>
          <EmptyDescription>
            {t("itMayHaveBeenDeletedOrTheLinkIsStale")}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={routes.crm} />}
          >
            {t("backToContacts")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2">
      <ContactHeader
        position={index >= 0 ? `${index + 1}/${contactTotal}` : null}
        onPrevious={
          previous ? () => router.push(crmContactRoute(previous.id)) : null
        }
        onNext={next ? () => router.push(crmContactRoute(next.id)) : null}
      />
      <div className="flex h-full min-h-0 flex-1 gap-2">
        <ResizablePanelGroup
          orientation="horizontal"
          className="h-full min-h-0 flex-1"
        >
          <ResizablePanel defaultSize="30" minSize="18%" maxSize="48%">
            <div className="h-full min-h-0 overflow-y-auto">
              <ContactIdentity contact={contact} />
            </div>
          </ResizablePanel>
          <DetailHandle />
          <ResizablePanel defaultSize="40" minSize="25%">
            <div className="h-full min-h-0">
              <ContactChat contactId={contact.id} />
            </div>
          </ResizablePanel>
          {activePanel ? (
            <>
              <DetailHandle />
              <ResizablePanel defaultSize="30" minSize="18%" maxSize="48%">
                <DetailUtilityPanel
                  panel={activePanel}
                  contactId={contact.id}
                  onClose={() => setActivePanel(null)}
                />
              </ResizablePanel>
            </>
          ) : null}
        </ResizablePanelGroup>
        <DetailUtilityRail active={activePanel} onSelect={setActivePanel} />
      </div>
    </div>
  );
}

/** Slim grip: the screenshot's columns sit close together. */
function DetailHandle() {
  return (
    <ResizableHandle
      withHandle
      className="w-3 bg-transparent after:inset-y-[40%] after:w-1.5 after:rounded-full after:bg-border/70 hover:after:bg-brand/60"
    />
  );
}

/** Back arrow, GHL-style title, and prev/next navigation. */
function ContactHeader({
  position,
  onPrevious,
  onNext,
}: {
  position: string | null;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
}) {
  const t = useTranslations("crm");
  return (
    <header className="flex shrink-0 items-center gap-2">
      <Link
        href={routes.crm}
        className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-[-0.01em] transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />

        {t("contactDetails")}
      </Link>
      <div className="ms-auto flex items-center gap-1 text-xs text-muted-foreground">
        {position ? <span>{position}</span> : null}
        <button
          type="button"
          aria-label={t("previousContact")}
          disabled={!onPrevious}
          onClick={onPrevious ?? undefined}
          className="rounded p-1 hover:bg-muted disabled:opacity-30"
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={t("nextContact")}
          disabled={!onNext}
          onClick={onNext ?? undefined}
          className="rounded p-1 hover:bg-muted disabled:opacity-30"
        >
          <ChevronRightIcon className="size-4" aria-hidden />
        </button>
      </div>
    </header>
  );
}
