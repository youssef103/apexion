"use client";
import { useTranslations } from "next-intl";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
  CalendarDaysIcon,
  CircleAlertIcon,
  ClockIcon,
  DollarSignIcon,
  FileTextIcon,
  ListTodoIcon,
  NetworkIcon,
  PencilIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Suspense, type ReactNode } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  IconButton,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";
import { routes } from "@/lib/routes";
import { AuditEventList } from "@/features/crm/shared";
import { ContactNotes } from "./contact-notes";
import { ContactTasks } from "./contact-tasks";

type RailPanel =
  | "history"
  | "relationships"
  | "participants"
  | "tasks"
  | "notes"
  | "appointments"
  | "documents"
  | "payments"
  | "errors";

const RAIL_ITEMS = (
  t: (key: string) => string,
): ReadonlyArray<{
  id: RailPanel;
  label: string;
  icon: typeof ClockIcon;
}> => [
  { id: "history", label: t("history"), icon: ClockIcon },
  { id: "relationships", label: "Relationships", icon: NetworkIcon },
  { id: "participants", label: "Participants", icon: UsersIcon },
  { id: "tasks", label: t("tasks"), icon: ListTodoIcon },
  { id: "notes", label: t("notes"), icon: PencilIcon },
  { id: "appointments", label: t("appointments"), icon: CalendarDaysIcon },
  { id: "documents", label: t("documents"), icon: FileTextIcon },
  { id: "payments", label: t("payments"), icon: DollarSignIcon },
  { id: "errors", label: t("errors"), icon: CircleAlertIcon },
];

const PANEL_TITLES = (
  t: (key: string) => string,
): Record<RailPanel, string> => ({
  history: t("history"),
  relationships: "Relationships",
  participants: "Participants",
  tasks: t("tasks"),
  notes: t("notes"),
  appointments: t("appointments"),
  documents: t("documents"),
  payments: t("payments"),
  errors: t("errors"),
});

/** The slim utility strip; clicking an icon opens or closes that panel. */
export function DetailUtilityRail({
  active,
  onSelect,
}: {
  active: RailPanel | null;
  onSelect: (panel: RailPanel | null) => void;
}) {
  const t = useTranslations("crm");
  return (
    <nav
      aria-label={t("contactUtilities")}
      className="flex w-11 shrink-0 flex-col items-center gap-1 rounded-xl bg-card py-2 ring-1 ring-foreground/10"
    >
      {RAIL_ITEMS(t).map((item) => {
        const Icon = item.icon;
        const selected = active === item.id;
        return (
          <IconButton
            key={item.id}
            label={item.label}
            variant={selected ? "secondary" : "ghost"}
            size="icon-sm"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : item.id)}
          >
            <Icon aria-hidden />
          </IconButton>
        );
      })}
    </nav>
  );
}

export type { RailPanel };

/** Header + content for the open utility panel. */
export function DetailUtilityPanel({
  panel,
  contactId,
  onClose,
}: {
  panel: RailPanel;
  contactId: string;
  onClose: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex shrink-0 items-center justify-between border-b px-3 py-2">
        <h2 className="text-sm font-medium">{PANEL_TITLES(t)[panel]}</h2>
        <IconButton
          label={t("closePanel")}
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Suspense fallback={<PanelLoading />}>
          <PanelBody panel={panel} contactId={contactId} />
        </Suspense>
      </div>
    </div>
  );
}

/** Swapping rail panels only loads the new content into the third column. */
function PanelLoading() {
  return (
    <div className="flex flex-col gap-2 p-4" aria-busy="true">
      <div className="h-4 w-1/2 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <div className="h-16 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
    </div>
  );
}

function PanelBody({
  panel,
  contactId,
}: {
  panel: RailPanel;
  contactId: string;
}) {
  const t = useTranslations("crm");
  switch (panel) {
    case "history":
      return <HistoryPanel contactId={contactId} />;
    case "relationships":
      return <RelationshipsPanel contactId={contactId} />;
    case "participants":
      return <ParticipantsPanel contactId={contactId} />;
    case "tasks":
      return <ContactTasks contactId={contactId} bare />;
    case "notes":
      return <ContactNotes contactId={contactId} bare />;
    case "appointments":
      return (
        <RailEmpty
          title={t("noAppointmentsYet")}
          description={t("appointmentsAreBookedByVisitorsNotFromACrmContact")}
          action={t("openCalendar")}
          href={routes.appointments}
        />
      );
    case "documents":
      return (
        <RailEmpty
          title={t("noDocumentsYet")}
          description={t(
            "filesAttachedToNotesAndTasksWillAppearHereInALaterVersio",
          )}
        />
      );
    case "payments":
      return <PaymentsPanel />;
    case "errors":
      return (
        <RailEmpty
          title={t("noErrors")}
          description={t("nothingHasGoneWrongWithThisContact")}
        />
      );
    default: {
      const exhaustive: never = panel;
      return exhaustive;
    }
  }
}

function HistoryPanel({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const {
    data: { events },
  } = useSuspenseQuery(orpc.crm.listAuditEvents.queryOptions());
  const mine = events.filter(
    (event) => event.entityId === contactId && event.entityType === "contact",
  );
  if (mine.length === 0) {
    return (
      <RailEmpty
        title={t("noHistoryYet")}
        description={t("changesToThisContactWillBeRecordedHere")}
      />
    );
  }
  return <AuditEventList events={mine} />;
}

function RelationshipsPanel({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const {
    data: { opportunities },
  } = useSuspenseQuery(orpc.crm.listOpportunities.queryOptions());
  const mine = opportunities.filter(
    (opportunity) => opportunity.primaryContactId === contactId,
  );
  if (mine.length === 0) {
    return (
      <RailEmpty
        title={t("noLinkedOpportunities")}
        description={t("linkThisContactToAnOpportunityFromTheActionsTab")}
        action={t("openPipeline")}
        href={routes.crmPipeline}
      />
    );
  }
  return (
    <ul className="divide-y p-3 text-sm">
      {mine.map((opportunity) => (
        <li key={opportunity.id} className="py-2">
          <Link
            href={routes.crmPipeline}
            className="font-medium hover:text-brand hover:underline"
          >
            {opportunity.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {opportunity.stageName} · {opportunity.companyName}
          </p>
        </li>
      ))}
    </ul>
  );
}

function ParticipantsPanel({ contactId }: { contactId: string }) {
  const t = useTranslations("crm");
  const {
    data: { contacts },
  } = useSuspenseQuery(
    orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: 100 },
    }),
  );
  const contact = contacts.find((entry) => entry.id === contactId);
  return (
    <div className="flex flex-col gap-3 p-3 text-sm">
      <div className="rounded-lg bg-muted/40 p-3">
        <p className="text-xs text-muted-foreground">{t("contact")}</p>
        <p className="font-medium">{contact?.name ?? t("thisContact")}</p>
        <p className="text-xs text-muted-foreground">
          {contact?.emails[0]?.value ?? t("noEmail")}
        </p>
      </div>
      <div className="rounded-lg bg-muted/40 p-3">
        <p className="text-xs text-muted-foreground">{t("company")}</p>
        <p className="font-medium">{contact?.companyName ?? "—"}</p>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("followersRequireTeamFeaturesWhichArenTPartOfV1")}
      </p>
    </div>
  );
}

function PaymentsPanel() {
  const t = useTranslations("crm");
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{t("noTransactionsYet")}</p>
          <p className="text-xs text-muted-foreground">
            {t("createANewPaymentNow")}
          </p>
        </div>
        <Button variant="outline" size="sm" disabled>
          {t("actions")}
        </Button>
      </div>
      <PanelCard title={t("transactions")}>
        <p className="py-6 text-center text-xs text-muted-foreground">
          {t("noTransactionsFound")}
        </p>
      </PanelCard>
      <PanelCard title={t("subscriptions")}>
        <p className="py-6 text-center text-xs text-muted-foreground">
          {t("noSubscriptionsFound")}
        </p>
      </PanelCard>
      <p className="text-xs text-muted-foreground">
        {t("paymentsArenTIncludedInThisVersionOfSystemcraft")}
      </p>
    </div>
  );
}

function PanelCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <h3 className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">
        {title}
      </h3>
      {children}
    </section>
  );
}

function RailEmpty({
  title,
  description,
  action,
  href,
}: {
  title: string;
  description: string;
  action?: string;
  href?: string;
}) {
  return (
    <Empty className="m-3 bg-transparent ring-0">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && href ? (
        <div className="pt-3">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href={href} />}
          >
            {action}
          </Button>
        </div>
      ) : null}
    </Empty>
  );
}
