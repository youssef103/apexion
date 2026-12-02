"use client";

import { useTranslations } from "next-intl";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Toaster,
} from "@systemcraft/design-system/components";
import {
  COUNTDOWN_TEMPLATES,
  createMarketingCountdownTimerSchema,
  type MarketingCountdownTimer,
} from "@systemcraft/shared";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import { cn } from "@/lib/utils";

type TemplateId = "minimalist" | "simple" | "progress" | "ring";
type Editor = MarketingCountdownTimer | "new" | null;

function useReadableError() {
  const t = useTranslations("marketing");
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : "";
    if (!message) return t("common.somethingWrong");
    if (message.trimStart().startsWith("[")) {
      try {
        const issues = JSON.parse(message) as Array<{
          path?: string[];
          message?: string;
        }>;
        const labels: Record<string, string> = {
          name: t("countdown.nameRequired"),
          endsAt: t("countdown.endDateRequired"),
        };
        const unique = new Set(
          issues.map((issue) => labels[issue.path?.[0] ?? ""]).filter(Boolean),
        );
        if (unique.size > 0) return [...unique].join(" ");
      } catch {
        // Fall through to the raw message.
      }
    }
    return message;
  };
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function toLocalInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function countdownParts(target: string, now: number) {
  const end = new Date(target).getTime();
  const remaining = Number.isNaN(end) ? 0 : Math.max(0, end - now);
  const seconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3_600),
    minutes: Math.floor((seconds % 3_600) / 60),
    seconds: seconds % 60,
    fraction: Math.min(1, remaining / 86_400_000),
  };
}

function CountdownPreview({
  t,
  template,
  endsAt,
  now,
  compact = false,
}: {
  template: TemplateId;
  endsAt: string;
  now: number;
  compact?: boolean;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const target = endsAt || new Date(now + 99_925_000).toISOString();
  const parts = countdownParts(target, now);
  const pad = (value: number) => String(value).padStart(2, "0");
  const units = [
    { label: t("common.days"), value: parts.days },
    { label: t("common.hours"), value: parts.hours },
    { label: t("common.minutes"), value: parts.minutes },
    { label: t("common.seconds"), value: parts.seconds },
  ];

  if (template === "minimalist") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-end justify-center gap-5 text-primary",
          compact ? "py-2" : "py-6",
        )}
      >
        {units.map((unit) => (
          <div key={unit.label} className="flex flex-col items-center gap-0.5">
            <span
              className={cn(
                "font-semibold tabular-nums",
                compact ? "text-xl" : "text-4xl",
              )}
            >
              {pad(unit.value)}
            </span>
            <span
              className={cn(
                "text-muted-foreground",
                compact ? "text-[10px]" : "text-xs",
              )}
            >
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (template === "simple") {
    return (
      <div className={cn("flex justify-center", compact ? "py-2" : "py-6")}>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 font-mono text-primary-foreground tabular-nums",
            compact ? "text-xs" : "text-base",
          )}
        >
          {pad(parts.days)}d : {pad(parts.hours)}h : {pad(parts.minutes)}m :{" "}
          {pad(parts.seconds)}s
        </span>
      </div>
    );
  }

  if (template === "progress") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-3",
          compact ? "py-2" : "py-6",
        )}
      >
        {units.map((unit) => (
          <div
            key={unit.label}
            className={cn(
              "flex flex-col items-center justify-center rounded-full border-2 border-primary/40 text-primary",
              compact ? "size-12" : "size-20",
            )}
          >
            <span
              className={cn(
                "font-semibold tabular-nums",
                compact ? "text-sm" : "text-xl",
              )}
            >
              {pad(unit.value)}
            </span>
            <span
              className={cn(
                "text-muted-foreground",
                compact ? "text-[9px]" : "text-xs",
              )}
            >
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center",
        compact ? "py-2" : "py-8",
      )}
    >
      <div
        className={cn(
          "relative flex items-center justify-center rounded-full border-[5px] border-primary/20",
          compact ? "size-24" : "size-48",
        )}
        style={{
          background: `conic-gradient(var(--primary) ${parts.fraction * 360}deg, transparent 0)`,
        }}
      >
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-full bg-card",
            compact ? "size-[4.5rem]" : "size-36",
          )}
        >
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              compact ? "text-xs" : "text-xl",
            )}
          >
            {pad(parts.hours)}:{pad(parts.minutes)}:{pad(parts.seconds)}
          </span>
          <span
            className={cn(
              "text-muted-foreground",
              compact ? "text-[9px]" : "text-xs",
            )}
          >
            {t("countdown.daysRemaining", { count: pad(parts.days) })}
          </span>
        </div>
      </div>
    </div>
  );
}

function ListError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm font-medium">{t("countdown.loadError")}</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {readableError(error)}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("common.tryAgain")}
      </Button>
    </div>
  );
}

function TimerDialog({
  timer,
  onClose,
}: {
  timer: MarketingCountdownTimer | null;
  onClose: () => void;
}) {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const now = useState(() => Date.now())[0];
  const [template, setTemplate] = useState<TemplateId | null>(
    timer ? (timer.template as TemplateId) : null,
  );
  const [name, setName] = useState(timer?.name ?? "");
  const [endsAt, setEndsAt] = useState(toLocalInput(timer?.endsAt ?? ""));
  const [step, setStep] = useState<"template" | "details">(
    timer ? "details" : "template",
  );
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(now);

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isoEndsAt = toIso(endsAt);
  const parsed = createMarketingCountdownTimerSchema.safeParse({
    name,
    template: template ?? "minimalist",
    endsAt: isoEndsAt,
    settings: timer?.settings ?? {},
  });
  const valid = template !== null && parsed.success;

  const save = useMutation({
    mutationFn: async () => {
      const values = createMarketingCountdownTimerSchema.parse({
        name,
        template: template ?? "minimalist",
        endsAt: isoEndsAt,
        settings: timer?.settings ?? {},
      });
      return timer
        ? client.marketing.countdownTimers.update({ id: timer.id, ...values })
        : client.marketing.countdownTimers.create(values);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.countdownTimers.key(),
      });
      toast.success(timer ? t("countdown.updated") : t("countdown.created"));
      onClose();
    },
    onError: (cause) => setError(readableError(cause)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-5xl">
        <DialogHeader className="flex flex-row items-center gap-3 border-b px-5 py-4">
          {step === "details" ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStep("template")}
              aria-label={t("countdown.backToTemplates")}
            >
              <ArrowLeftIcon className="size-4" /> {t("common.back")}
            </Button>
          ) : null}
          <DialogTitle>{t("countdown.dialogTitle")}</DialogTitle>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[260px_1fr]">
          <div className="border-b bg-muted/30 p-4 md:border-e md:border-b-0">
            <h2 className="mb-3 text-sm font-medium">
              {t("countdown.selectTemplate")}
            </h2>
            <div className="flex flex-col gap-3">
              {COUNTDOWN_TEMPLATES.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={template === entry.id}
                  onClick={() => setTemplate(entry.id)}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border bg-card p-3 text-left transition-colors duration-150 ease-out-expo outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                    template === entry.id
                      ? "border-primary ring-1 ring-primary"
                      : "border-border",
                  )}
                >
                  <div className="pointer-events-none flex h-20 items-center justify-center overflow-hidden rounded-md">
                    <CountdownPreview
                      t={t}
                      template={entry.id}
                      endsAt=""
                      now={tick}
                      compact
                    />
                  </div>
                  <span className="text-center text-xs font-medium">
                    {entry.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-5 p-5">
            {template ? (
              <>
                <div className="rounded-xl border border-border bg-card">
                  <CountdownPreview
                    t={t}
                    template={template}
                    endsAt={endsAt ? isoEndsAt : ""}
                    now={tick}
                  />
                  <p className="border-t px-4 py-2 text-center text-xs text-muted-foreground">
                    {t("countdown.livePreview")}
                  </p>
                </div>
                {step === "details" ? (
                  <div className="flex flex-col gap-4">
                    <Field>
                      <FieldLabel>{t("common.name")}</FieldLabel>
                      <Input
                        value={name}
                        maxLength={160}
                        placeholder={t("countdown.saleExample")}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>{t("countdown.endDate")}</FieldLabel>
                      <Input
                        type="datetime-local"
                        value={endsAt}
                        onChange={(event) => setEndsAt(event.target.value)}
                      />
                    </Field>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
                {t("countdown.chooseTemplate")}
              </div>
            )}
            {error ? <FieldError>{error}</FieldError> : null}
          </div>
        </div>

        <DialogFooter className="flex-wrap items-center justify-between gap-2 border-t px-5 py-4">
          <Button
            variant="outline"
            disabled={!template}
            onClick={() => {
              if (!template) return;
              if (step === "template") setStep("details");
              else void save.mutate();
            }}
          >
            {step === "template"
              ? t("countdown.continueTemplate")
              : save.isPending
                ? t("common.saving")
                : t("common.save")}
          </Button>
          {step === "template" ? (
            <Button
              variant="secondary"
              disabled={!valid || save.isPending}
              onClick={() => save.mutate()}
            >
              {t("common.save")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CountdownTimersScreen() {
  const t = useTranslations("marketing");
  const readableError = useReadableError();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Editor>(null);
  const now = useState(() => Date.now())[0];
  const [tick, setTick] = useState(now);

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const term = search.trim();
  const listInput = term
    ? { page, pageSize, search: term }
    : { page, pageSize };
  const list = useQuery({
    ...orpc.marketing.countdownTimers.list.queryOptions({ input: listInput }),
    placeholderData: keepPreviousData,
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const remove = useMutation({
    mutationFn: (id: string) => client.marketing.countdownTimers.remove({ id }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.marketing.countdownTimers.key(),
      });
      toast.success(t("countdown.deleted"));
    },
    onError: (error) => toast.error(readableError(error)),
  });

  return (
    <div className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 lg:px-6 lg:py-8">
      <Toaster position="top-center" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("countdown.heading")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("countdown.subtitle")}
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon className="size-4" /> {t("countdown.newTimer")}
        </Button>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card">
        <div className="flex justify-end border-b p-3">
          <div className="relative w-64 max-w-full">
            <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-9 ps-8"
              placeholder={t("common.search")}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {list.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </div>
        ) : list.isError ? (
          <ListError error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          <Empty className="border-0">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ClockIcon />
              </EmptyMedia>
              <EmptyTitle>{t("countdown.noTimers")}</EmptyTitle>
              <EmptyDescription>
                {t("countdown.noTimersDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setEditing("new")}>
                <PlusIcon className="size-4" /> {t("countdown.newTimer")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-40">{t("common.name")}</TableHead>
                <TableHead>{t("countdown.templateColumn")}</TableHead>
                <TableHead>{t("countdown.endsAt")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead className="min-w-64">
                  {t("countdown.useInSites")}
                </TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((timer) => {
                const ended = new Date(timer.endsAt).getTime() <= tick;
                const label =
                  COUNTDOWN_TEMPLATES.find(
                    (entry) => entry.id === timer.template,
                  )?.label ?? timer.template;
                return (
                  <TableRow key={timer.id}>
                    <TableCell>
                      <button
                        type="button"
                        className="rounded-sm text-sm font-medium transition-colors duration-150 ease-out-expo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
                        onClick={() => setEditing(timer)}
                      >
                        {timer.name}
                      </button>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {label}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(timer.endsAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={ended ? "outline" : "default"}>
                        {ended ? t("countdown.ended") : t("common.active")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <p className="max-w-56 text-xs text-muted-foreground">
                        {t("countdown.usageHint")}
                      </p>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("common.optionsFor", {
                                name: timer.name,
                              })}
                            />
                          }
                        >
                          <EllipsisIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(timer)}>
                            <PencilIcon className="size-4" /> {t("common.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => remove.mutate(timer.id)}
                          >
                            <Trash2Icon className="size-4" />{" "}
                            {t("common.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>{t("common.rowsPerPage")}</span>
            <Select
              value={String(pageSize)}
              items={[10, 20, 50].map((value) => ({
                value: String(value),
                label: String(value),
              }))}
              onValueChange={(value) => {
                if (value) {
                  setPageSize(Number(value));
                  setPage(1);
                }
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-14"
                aria-label={t("common.rowsPerPageNoColon")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              {items.length} of {total}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeftIcon className="size-4" /> {t("common.previous")}
            </Button>
            <span className="flex size-8 items-center justify-center rounded-md border text-sm tabular-nums">
              {page}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
            >
              {t("common.next")} <ChevronRightIcon className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {editing ? (
        <TimerDialog
          timer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
