"use client";

import {
  LoadingRegion,
  SkeletonRows,
  SkeletonSettings,
} from "@/components/loading/loading-layouts";
import { type KnowledgeBaseRecord } from "@systemcraft/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CircleAlertIcon,
  Loader2Icon,
  PencilIcon,
} from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { routes } from "@/lib/routes";
import { orpc } from "@/lib/orpc/client";
import { failureMessage } from "./parity-helpers";
import { KnowledgeSection } from "./knowledge-section";
import { KnowledgeGaps } from "./knowledge-gaps";
import { IntakeSettingsSection } from "./knowledge-settings";
import { KnowledgeBaseDialog } from "./knowledge-base-dialog";

/** One named knowledge base: its sources, and the gaps in what it covers. */
export function KnowledgeDetailScreen({ baseId }: { baseId: string }) {
  const detail = useQuery(
    orpc.knowledgeParity.getBase.queryOptions({ input: { id: baseId } }),
  );
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState("sources");

  const base: KnowledgeBaseRecord | undefined = detail.data?.base;

  return (
    <div className="flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <div className="flex flex-col gap-3">
        <Link
          href={routes.knowledge}
          className="flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <ArrowLeftIcon className="size-4" aria-hidden />
          All knowledge bases
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="flex max-w-xl flex-col gap-1.5">
            <h1 className="font-display text-3xl tracking-[-0.04em]">
              {base?.name ?? "Knowledge base"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {base?.description || "No description yet."}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={!base}
            onClick={() => setEditing(true)}
          >
            <PencilIcon data-icon="inline-start" aria-hidden />
            Edit details
          </Button>
        </div>
      </div>

      {detail.isPending ? (
        <LoadingRegion label={"Loading this knowledge base…"} className="py-6">
          <SkeletonRows rows={6} />
        </LoadingRegion>
      ) : detail.isError || !base ? (
        <Empty className="py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Loader2Icon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>Knowledge base not found</EmptyTitle>
            <EmptyDescription>
              {detail.isError
                ? failureMessage(
                    detail.error,
                    "Couldn't load this knowledge base.",
                  )
                : "It may have been deleted from another tab."}
            </EmptyDescription>
          </EmptyHeader>
          <Button
            nativeButton={false}
            render={<Link href={routes.knowledge} />}
          >
            Back to knowledge bases
          </Button>
        </Empty>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="gap-5">
          <TabsList
            variant="line"
            className="h-auto gap-5 rounded-none border-b border-foreground/10 p-0"
          >
            <TabsTrigger value="sources" className="rounded-none px-0.5 pb-2">
              Knowledge sources
            </TabsTrigger>
            <TabsTrigger value="gaps" className="rounded-none px-0.5 pb-2">
              Knowledge gaps
            </TabsTrigger>
            <TabsTrigger value="settings" className="rounded-none px-0.5 pb-2">
              Intake settings
            </TabsTrigger>
          </TabsList>
          <div
            role="note"
            className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
          >
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              A gap is a question the agent couldn&apos;t answer. It is{" "}
              <strong>not</strong> part of the knowledge base and the agent
              never reads it. On the Knowledge gaps tab you can add the answer
              as a source the agent can use, then test it with the retrieval
              tester.
            </p>
          </div>
          <TabsContent value="sources" className="mt-0">
            <KnowledgeSection base={base} />
          </TabsContent>
          <TabsContent value="gaps" className="mt-0">
            <KnowledgeGaps knowledgeBaseId={base.id} />
          </TabsContent>
          <TabsContent value="settings" className="mt-0">
            <Suspense
              fallback={
                <LoadingRegion label="Loading settings">
                  <SkeletonSettings />
                </LoadingRegion>
              }
            >
              <IntakeSettingsSection />
            </Suspense>
          </TabsContent>
        </Tabs>
      )}

      <KnowledgeBaseDialog
        open={editing}
        base={base ?? null}
        onOpenChange={setEditing}
      />
    </div>
  );
}
