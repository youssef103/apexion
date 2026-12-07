"use client";
import { useTranslations } from "next-intl";

import { useQuery } from "@tanstack/react-query";
import {
  Building2Icon,
  TagsIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { ReactNode } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@systemcraft/design-system/components";
import type { CrmOpportunity, CrmTag } from "@systemcraft/shared";
import { orpc } from "@/lib/orpc/client";
import { crmContactRoute, routes } from "@/lib/routes";

/**
 * The company and contacts saved on the opportunity. Extended opportunity
 * fields carry the ids; names come from the workspace's lists.
 */
export function OpportunityAssociatedSection({
  opportunity,
}: {
  opportunity?: CrmOpportunity;
}) {
  const t = useTranslations("crm");
  const { data: contactsData } = useQuery(
    orpc.crm.listContacts.queryOptions({
      input: { filters: { groups: [] }, pageSize: 100 },
    }),
  );
  const { data: tagsData } = useQuery(orpc.crm.listTags.queryOptions());
  const { data: ownerData } = useQuery(orpc.owner.getCurrent.queryOptions());

  const contacts = contactsData?.contacts ?? [];
  const tags = tagsData?.tags ?? [];
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const tagById = new Map<string, CrmTag>(tags.map((tag) => [tag.id, tag]));
  const owner = ownerData?.owner;
  const primaryId = opportunity?.primaryContactId;
  const additionalIds = (opportunity?.contactIds ?? []).filter(
    (id) => id !== primaryId,
  );
  const followerIds = opportunity?.followerIds ?? [];
  const selectedTags = (opportunity?.tagIds ?? [])
    .map((id) => tagById.get(id))
    .filter((tag): tag is CrmTag => tag !== undefined);

  return (
    <section
      aria-label={t("associatedObjects")}
      className="flex flex-col gap-4 p-4"
    >
      <AssociationCard
        title={t("company")}
        icon={<Building2Icon aria-hidden />}
      >
        {opportunity ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{opportunity.companyName}</span>
            <Link
              href={routes.crmCompanies}
              className="shrink-0 text-xs text-muted-foreground underline-offset-4 hover:underline"
            >
              {t("openCompanies")}
            </Link>
          </div>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            {t("chooseACompanyInOpportunityDetails")}
          </p>
        )}
      </AssociationCard>

      <AssociationCard title={t("contacts")} icon={<UsersIcon aria-hidden />}>
        {!primaryId && additionalIds.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("addAPrimaryContactAndUpTo10AdditionalContactsInOpportuni")}
          </p>
        ) : (
          <ul className="divide-y">
            {primaryId ? (
              <li className="flex items-center justify-between gap-3 py-2 first:pt-0">
                <span className="text-sm">
                  {byId.get(primaryId)?.name ?? t("primaryContact")}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t("primary")}
                </span>
              </li>
            ) : null}
            {additionalIds.map((id) => (
              <li key={id} className="py-2">
                <Link
                  href={crmContactRoute(id)}
                  className="text-sm underline-offset-4 hover:underline"
                >
                  {byId.get(id)?.name ?? t("additionalContact")}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </AssociationCard>

      <AssociationCard
        title={t("followers")}
        icon={<UserRoundIcon aria-hidden />}
      >
        {followerIds.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t("noFollowersYet")}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {followerIds.map((id) => (
              <li
                key={id}
                className="rounded-md bg-muted px-2 py-1 text-xs ring-1 ring-foreground/10"
              >
                {owner?.id === id
                  ? (owner.name ?? t("owner"))
                  : t("workspaceMember")}
              </li>
            ))}
          </ul>
        )}
      </AssociationCard>

      <AssociationCard title={t("tags")} icon={<TagsIcon aria-hidden />}>
        {selectedTags.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t("noTagsYet")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-medium ring-1 ring-foreground/10"
              >
                {tag.color ? (
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: tag.color }}
                  />
                ) : null}
                {tag.name}
              </span>
            ))}
          </div>
        )}
      </AssociationCard>
    </section>
  );
}

function AssociationCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className="rounded-xl shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{icon}</span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
