"use client";

import { type KnowledgeBaseRecord, type Source } from "@systemcraft/shared";
import { useMutation } from "@tanstack/react-query";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@systemcraft/design-system/components";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { client } from "@/lib/orpc/client";
import {
  failureMessage,
  groupForKind,
  SOURCE_GROUP_LABELS,
  type SourceTypeFilter,
} from "./parity-helpers";

const FILTERS: readonly SourceTypeFilter[] = [
  "files",
  "faq",
  "rich_text",
  "table",
  "crawl",
];

function scoreLabel(score: number): string {
  return score.toFixed(2);
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

/** A read-only way to see what the agent would retrieve before answering. */
export function RetrievalTestPanel({
  bases,
  sources,
}: {
  bases: readonly KnowledgeBaseRecord[];
  sources: readonly Source[];
}) {
  const [query, setQuery] = useState("");
  const [selectedBases, setSelectedBases] = useState<string[]>([]);
  const [kinds, setKinds] = useState<SourceTypeFilter[]>([]);
  const [rootError, setRootError] = useState<string | null>(null);

  const effectiveBases =
    selectedBases.length > 0
      ? selectedBases.filter((id) => bases.some((base) => base.id === id))
      : bases.map((base) => base.id);

  const kindBySource = useMemo(
    () => new Map(sources.map((source) => [source.id, source.kind])),
    [sources],
  );

  const test = useMutation({
    mutationFn: () =>
      client.knowledgeParity.testRetrieval({
        knowledgeBaseIds: effectiveBases,
        query,
      }),
    onMutate: () => setRootError(null),
    onError: (error: unknown) => {
      setRootError(failureMessage(error, "Couldn't run this test."));
    },
  });

  const results = (test.data?.chunks ?? []).filter((hit) => {
    if (kinds.length === 0) return true;
    const kind = kindBySource.get(hit.sourceId);
    return kind !== undefined && kinds.includes(groupForKind(kind));
  });

  return (
    <SettingsSection
      id="test-retrieval"
      title="Test retrieval"
      description="Ask a question and see which chunks the agent would read. Nothing is saved and no visitor message is sent."
    >
      <div className="flex flex-col gap-4 p-4 md:p-5">
        <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
          <Field>
            <FieldLabel htmlFor="retrieval-query">Question</FieldLabel>
            <Input
              id="retrieval-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="How long does shipping take?"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !test.isPending) {
                  event.preventDefault();
                  if (query.trim() && effectiveBases.length > 0) test.mutate();
                }
              }}
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Knowledge bases</span>
            <div className="max-h-24 overflow-y-auto rounded-lg ring-1 ring-foreground/10">
              {bases.length === 0 ? (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  No knowledge bases yet.
                </p>
              ) : (
                bases.map((base) => (
                  <label
                    key={base.id}
                    className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={effectiveBases.includes(base.id)}
                      onCheckedChange={() => {
                        const next = effectiveBases.includes(base.id)
                          ? effectiveBases.filter((id) => id !== base.id)
                          : [...effectiveBases, base.id];
                        setSelectedBases(
                          next.length === bases.length &&
                            bases.every((item) => next.includes(item.id))
                            ? []
                            : next,
                        );
                      }}
                      aria-label={`Search ${base.name}`}
                    />
                    <span className="truncate">{base.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="mb-1.5 text-sm font-medium">Source types</legend>
          {FILTERS.map((filter) => (
            <label
              key={filter}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted/50"
            >
              <Checkbox
                checked={kinds.includes(filter)}
                onCheckedChange={() => setKinds(toggle(kinds, filter))}
                aria-label={`Filter by ${SOURCE_GROUP_LABELS[filter]}`}
              />
              {SOURCE_GROUP_LABELS[filter]}
            </label>
          ))}
          {kinds.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setKinds([])}
            >
              Clear filters
            </Button>
          ) : null}
        </fieldset>

        <div>
          <Button
            type="button"
            disabled={
              test.isPending || !query.trim() || effectiveBases.length === 0
            }
            onClick={() => test.mutate()}
          >
            {test.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : (
              <SearchIcon data-icon="inline-start" aria-hidden />
            )}
            Run test
          </Button>
        </div>
        <FieldError>{rootError}</FieldError>

        {test.data ? (
          <div className="flex flex-col gap-2 border-t border-foreground/10 pt-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">
                {results.length === 0
                  ? "No matches"
                  : `${results.length} matches`}
              </span>
              {test.data.hasMatch ? (
                <Badge variant="outline">Close enough to answer</Badge>
              ) : (
                <Badge variant="destructive">Below the answer threshold</Badge>
              )}
            </div>
            {results.length === 0 ? (
              <Empty className="py-6">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchIcon aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle>Nothing retrieved</EmptyTitle>
                  <EmptyDescription>
                    Try a question phrased like a visitor would ask, or add a
                    source that covers it.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ol className="flex flex-col gap-2">
                {results.map((hit) => (
                  <li
                    key={hit.chunkId}
                    className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-3 ring-1 ring-foreground/10"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="truncate text-sm font-medium"
                        title={hit.sourceName}
                      >
                        {hit.sourceName}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span
                          className="h-1.5 w-14 overflow-hidden rounded-full bg-foreground/10"
                          aria-hidden
                        >
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{
                              width: `${Math.round(Math.min(Math.max(hit.score, 0), 1) * 100)}%`,
                            }}
                          />
                        </span>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {scoreLabel(hit.score)}
                        </span>
                      </span>
                    </div>
                    <p className="line-clamp-3 text-xs wrap-anywhere text-muted-foreground">
                      {hit.content}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );
}
