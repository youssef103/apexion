"use client";
import { useTranslations } from "next-intl";

import { client, orpc } from "@/lib/orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon, SearchXIcon, UsersIcon } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
  Toaster,
} from "@systemcraft/design-system/components";
import { CRM_PAGE_SIZE_MAX, type CrmContact } from "@systemcraft/shared";
import { ContactMiniCard } from "./contact-mini-card";
import {
  detectDuplicateCandidates,
  REASON_LABELS,
  type DuplicateCandidate,
} from "./duplicates";
import { MergeSheet } from "./merge-sheet";

/** The scan walks listContacts pages up to this many rows (the known v1 cap). */
const SCAN_LIMIT = 500;

const SCAN_QUERY_KEY = ["crm", "contacts-all"] as const;

type ScanResult = { contacts: CrmContact[]; total: number };

/**
 * Loads every contact the workspace has, up to SCAN_LIMIT, by paging through
 * listContacts at the max page size. Detection is client-side because the
 * contract exposes no duplicate-detect procedure yet.
 */
function useAllContactsScan() {
  return useQuery({
    queryKey: SCAN_QUERY_KEY,
    queryFn: async (): Promise<ScanResult> => {
      const contacts: CrmContact[] = [];
      let page = 1;
      let pageCount = 1;
      let total = 0;
      while (page <= pageCount && contacts.length < SCAN_LIMIT) {
        const result = await client.crm.listContacts({
          filters: { groups: [] },
          page,
          pageSize: CRM_PAGE_SIZE_MAX,
        });
        contacts.push(...result.contacts);
        pageCount = result.pageCount;
        total = result.total;
        page += 1;
      }
      return { contacts, total };
    },
  });
}

/**
 * The duplicates screen: loads the contacts, pairs the likely duplicates
 * client-side, and merges a pair through the mergeContacts procedure.
 */
export function DuplicatesScreen() {
  const t = useTranslations("crm");
  const queryClient = useQueryClient();
  const scan = useAllContactsScan();
  const [mergingPair, setMergingPair] = useState<DuplicateCandidate | null>(
    null,
  );

  const candidates = useMemo(
    () => detectDuplicateCandidates(scan.data?.contacts ?? []),
    [scan.data],
  );

  const rescan = () => {
    void scan.refetch();
  };

  /** Refresh the server-backed caches; the scan drops the resolved pair. */
  const handleMerged = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listContacts.key(),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.crm.listOpportunities.key(),
    });
    void queryClient.invalidateQueries({ queryKey: SCAN_QUERY_KEY });
  };

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex max-w-2xl flex-col gap-1.5">
          <h1 className="font-display text-3xl tracking-[-0.04em]">
            {t("manageDuplicates")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("findContactsThatLookLikeTheSamePersonAndMergeThemIntoOne")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={scan.isPending || scan.isFetching}
          onClick={rescan}
        >
          <RefreshCwIcon
            data-icon="inline-start"
            aria-hidden
            className={scan.isFetching ? "animate-spin" : undefined}
          />

          {t("reScan")}
        </Button>
      </div>
      {scan.isPending ? (
        <ScanSkeleton />
      ) : scan.isError ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("couldnTLoadYourContacts")}</EmptyTitle>
            <EmptyDescription>{t("tryTheScanAgain")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" variant="outline" onClick={rescan}>
              {t("reScan")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : candidates.length === 0 ? (
        <Empty className="bg-card ring-1 ring-foreground/10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>{t("noDuplicateContactsFound")}</EmptyTitle>
            <EmptyDescription>
              Two contacts count as the same person when they share a primary
              email, or share both a name and a company.
              {scan.data && scan.data.total > scan.data.contacts.length
                ? t("onlyTheFirstContactsWereChecked", {
                    count: scan.data.contacts.length,
                  })
                : ""}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" variant="outline" onClick={rescan}>
              {t("reScan")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <section
          aria-label={t("duplicateCandidates")}
          className="flex flex-col gap-3"
        >
          <p className="text-sm text-muted-foreground">
            Checked the primary email and the name + company of every contact
            {scan.data && scan.data.total > scan.data.contacts.length
              ? t("firstOf", {
                  count: scan.data.contacts.length,
                  total: scan.data.total,
                })
              : ""}
            .
          </p>
          <ul className="flex flex-col gap-3">
            {candidates.map((candidate) => (
              <li key={`${candidate.survivor.id}|${candidate.loser.id}`}>
                <DuplicatePairCard
                  candidate={candidate}
                  onMerge={() => setMergingPair(candidate)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {mergingPair ? (
        <MergeSheet
          key={`${mergingPair.survivor.id}|${mergingPair.loser.id}`}
          pair={mergingPair}
          open
          onOpenChange={(open) => {
            if (!open) setMergingPair(null);
          }}
          onMerged={handleMerged}
        />
      ) : null}
      <Toaster position="top-center" />
    </div>
  );
}

function DuplicatePairCard({
  candidate,
  onMerge,
}: {
  candidate: DuplicateCandidate;
  onMerge: () => void;
}) {
  const t = useTranslations("crm");
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {candidate.reasons.map((reason) => (
            <Badge key={reason} variant="secondary">
              {REASON_LABELS[reason]}
            </Badge>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onMerge}>
          {t("merge")}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <ContactMiniCard contact={candidate.survivor} />
        <ContactMiniCard contact={candidate.loser} />
      </div>
    </div>
  );
}

function ScanSkeleton() {
  const t = useTranslations("crm");
  return (
    <div
      aria-label={t("scanningForDuplicates")}
      className="flex flex-col gap-3"
    >
      <Skeleton className="h-5 w-64" />
      {[0, 1].map((row) => (
        <Skeleton key={row} className="h-44 rounded-xl" />
      ))}
    </div>
  );
}
