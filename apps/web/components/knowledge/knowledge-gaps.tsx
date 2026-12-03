"use client";

import { useTranslations } from "next-intl";

import {
  knowledgeGapStatusSchema,
  type KnowledgeGapRecord,
  type KnowledgeGapStatus,
} from "@systemcraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
  PencilIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  FieldError,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";
import { FaqSourceDialog } from "./faq-source-dialog";
import {
  failureMessage,
  formatUpdated,
  invalidateKnowledge,
} from "./parity-helpers";

type GapFilter = "all" | KnowledgeGapStatus;

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function gapStatusLabel(status: KnowledgeGapStatus): string {
  switch (status) {
    case "needs_answers":
      return "Needs answers";
    case "answered":
      return "Answered";
    case "archived":
      return "Archived";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function GapRow({
  gap,
  knowledgeBaseId,
}: {
  gap: KnowledgeGapRecord;
  knowledgeBaseId: string;
}) {
  const tA11y = useTranslations("a11y");
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(gap.question);
  const [editError, setEditError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);

  const status = useMutation({
    mutationFn: (value: KnowledgeGapStatus) =>
      client.knowledgeParity.updateGap({ id: gap.id, status: value }),
    onSuccess: () => invalidateKnowledge(queryClient),
  });

  const edit = useMutation({
    mutationFn: (question: string) =>
      client.knowledgeParity.editGap({ id: gap.id, question }),
    onSuccess: () => {
      setEditing(false);
      setEditError(null);
      invalidateKnowledge(queryClient);
    },
  });

  function saveEdit() {
    const question = draft.trim();
    if (!question) {
      setEditError("Write the question.");
      return;
    }
    setEditError(null);
    edit.mutate(question);
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-5">
      <MessageCircleQuestionIcon
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {editing ? (
          <div className="flex flex-col gap-1.5">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveEdit();
                if (event.key === "Escape") {
                  setEditing(false);
                  setEditError(null);
                  setDraft(gap.question);
                }
              }}
              aria-label={tA11y("editQuestion")}
              autoFocus
              disabled={edit.isPending}
            />
            {editError ? <FieldError>{editError}</FieldError> : null}
            <span className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={edit.isPending}
                onClick={saveEdit}
              >
                {edit.isPending ? (
                  <Loader2Icon className="size-4 animate-spin" aria-hidden />
                ) : (
                  <CheckIcon data-icon="inline-start" aria-hidden />
                )}
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={edit.isPending}
                onClick={() => {
                  setEditing(false);
                  setEditError(null);
                  setDraft(gap.question);
                }}
              >
                <XIcon data-icon="inline-start" aria-hidden />
                Cancel
              </Button>
            </span>
          </div>
        ) : (
          <span className="text-sm break-words">{gap.question}</span>
        )}
        <span className="text-xs text-muted-foreground">
          {plural(gap.occurrences, "time", "times")} · Asked{" "}
          {formatUpdated(gap.createdAt)}
        </span>
      </div>
      {gap.status === "needs_answers" ? (
        <Badge variant="outline" className="border-warning/40 text-warning">
          Needs answers
        </Badge>
      ) : (
        <Badge variant="outline">{gapStatusLabel(gap.status)}</Badge>
      )}
      <span className="flex shrink-0 items-center gap-1.5">
        {!editing ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFixing(true)}
            >
              Fix in knowledge base
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(gap.question);
                setEditing(true);
              }}
            >
              <PencilIcon data-icon="inline-start" aria-hidden />
              Edit
            </Button>
          </>
        ) : null}
        {gap.status !== "answered" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={status.isPending}
            onClick={() =>
              status.mutate(knowledgeGapStatusSchema.parse("answered"))
            }
          >
            <CheckIcon data-icon="inline-start" aria-hidden />
            Mark answered
          </Button>
        ) : null}
        {gap.status !== "archived" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={status.isPending}
            onClick={() =>
              status.mutate(knowledgeGapStatusSchema.parse("archived"))
            }
          >
            Archive
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={status.isPending}
            onClick={() =>
              status.mutate(knowledgeGapStatusSchema.parse("needs_answers"))
            }
          >
            Reopen
          </Button>
        )}
        {status.isPending ? (
          <Loader2Icon
            className="size-4 animate-spin text-muted-foreground"
            aria-hidden
          />
        ) : null}
      </span>
      <FaqSourceDialog
        open={fixing}
        onOpenChange={setFixing}
        knowledgeBaseId={knowledgeBaseId}
        prefillQuestion={gap.question}
        title="Fix this gap"
        description="This question had no answer in the knowledge base. Add the answer as a question and answer pair — the agent will be able to use it once it's ready."
        onSaved={() => {
          if (gap.status === "needs_answers") {
            status.mutate(knowledgeGapStatusSchema.parse("answered"));
          }
        }}
      />
    </li>
  );
}

/** Questions the agent couldn't answer, so the owner can fill the gaps. */
export function KnowledgeGaps({
  knowledgeBaseId,
}: {
  knowledgeBaseId: string;
}) {
  const tA11y = useTranslations("a11y");
  const gaps = useQuery(orpc.knowledgeParity.listGaps.queryOptions());
  const [filter, setFilter] = useState<GapFilter>("needs_answers");
  const [search, setSearch] = useState("");

  const records = useMemo(() => gaps.data ?? [], [gaps.data]);
  const counts = useMemo(
    () => ({
      all: records.length,
      needs_answers: records.filter((gap) => gap.status === "needs_answers")
        .length,
      answered: records.filter((gap) => gap.status === "answered").length,
      archived: records.filter((gap) => gap.status === "archived").length,
    }),
    [records],
  );
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return records.filter(
      (gap) =>
        (filter === "all" || gap.status === filter) &&
        (!needle || gap.question.toLowerCase().includes(needle)),
    );
  }, [records, filter, search]);

  return (
    <Tabs
      value={filter}
      onValueChange={(value) => setFilter(value as GapFilter)}
      className="gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList
          variant="line"
          className="h-auto flex-wrap gap-4 rounded-none border-b border-foreground/10 p-0"
        >
          <TabsTrigger value="all" className="rounded-none px-0.5 pb-2">
            All
            <span className="text-xs text-muted-foreground tabular-nums">
              {counts.all}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="needs_answers"
            className="rounded-none px-0.5 pb-2"
          >
            Needs answers
            <span className="text-xs text-muted-foreground tabular-nums">
              {counts.needs_answers}
            </span>
          </TabsTrigger>
          <TabsTrigger value="answered" className="rounded-none px-0.5 pb-2">
            Answered
            <span className="text-xs text-muted-foreground tabular-nums">
              {counts.answered}
            </span>
          </TabsTrigger>
          <TabsTrigger value="archived" className="rounded-none px-0.5 pb-2">
            Archived
            <span className="text-xs text-muted-foreground tabular-nums">
              {counts.archived}
            </span>
          </TabsTrigger>
        </TabsList>
        <div className="relative w-full max-w-64">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search questions"
            aria-label={tA11y("searchQuestions")}
            className="pl-8"
          />
        </div>
      </div>

      {gaps.isError ? (
        <FieldError>
          {failureMessage(gaps.error, "Couldn't load the knowledge gaps.")}
        </FieldError>
      ) : null}

      {(["needs_answers", "answered", "archived", "all"] as const).map(
        (value) => (
          <TabsContent key={value} value={value} className="mt-0">
            {visible.length === 0 ? (
              <Empty className="py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageCircleQuestionIcon aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle>
                    {search.trim()
                      ? "No questions match"
                      : value === "needs_answers"
                        ? "Nothing needs an answer"
                        : "No questions here"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {search.trim()
                      ? "Try a different search."
                      : "When the agent can't answer a visitor, the question shows up here so you can add a source for it."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10">
                {visible.map((gap) => (
                  <GapRow
                    key={gap.id}
                    gap={gap}
                    knowledgeBaseId={knowledgeBaseId}
                  />
                ))}
              </ul>
            )}
          </TabsContent>
        ),
      )}
    </Tabs>
  );
}
