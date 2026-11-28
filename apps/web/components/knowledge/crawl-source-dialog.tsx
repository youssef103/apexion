"use client";

import {
  crawlDiscoverSchema,
  type CrawlMode,
  type DiscoveredUrl,
} from "@systemcraft/shared";
import { safe } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GlobeIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Checkbox,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { client } from "@/lib/orpc/client";
import { failureMessage, invalidateKnowledge } from "./parity-helpers";

const MODES: readonly { value: CrawlMode; label: string }[] = [
  { value: "exact", label: "This page only" },
  { value: "path", label: "Pages under this path" },
  { value: "domain", label: "The whole domain" },
];

/** Discovers pages first, then trains only the ones the owner selects. */
export function CrawlSourceDialog({
  open,
  onOpenChange,
  knowledgeBaseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledgeBaseId: string;
}) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<CrawlMode>("exact");
  const [discovered, setDiscovered] = useState<DiscoveredUrl[]>([]);
  const [error, setError] = useState<string | null>(null);

  const discover = useMutation({
    mutationFn: async () => {
      const input = crawlDiscoverSchema.safeParse({ url, mode });
      if (!input.success) {
        setError(input.error.issues[0]?.message ?? "Give a valid link.");
        return;
      }
      const [requestError, result] = await safe(
        client.knowledgeParity.discoverCrawl(input.data),
      );
      if (requestError) throw requestError;
      return result.urls;
    },
    onMutate: () => setError(null),
    onSuccess: (urls) => setDiscovered(urls ?? []),
    onError: (requestError: unknown) => {
      setError(
        failureMessage(requestError, "Couldn't find pages at this link."),
      );
    },
  });

  const train = useMutation({
    mutationFn: async () => {
      const urls = discovered
        .filter((page) => page.selected)
        .map((page) => page.url);
      const [requestError, result] = await safe(
        client.knowledgeParity.trainCrawl({
          knowledgeBaseId,
          rootUrl: url,
          mode,
          urls,
        }),
      );
      if (requestError) throw requestError;
      return result;
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      invalidateKnowledge(queryClient, knowledgeBaseId);
      setUrl("");
      setMode("exact");
      setDiscovered([]);
      onOpenChange(false);
    },
    onError: (requestError: unknown) => {
      setError(failureMessage(requestError, "Couldn't train these pages."));
    },
  });

  const selectedCount = discovered.filter((page) => page.selected).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (discover.isPending || train.isPending) return;
        if (next) {
          setError(null);
          setDiscovered([]);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a web crawler</DialogTitle>
          <DialogDescription>
            Start from one page and choose which discovered pages the agent
            should learn. Nothing is trained until you confirm.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <div className="grid gap-3 @2xl:grid-cols-[minmax(0,1fr)_12rem]">
            <Field>
              <FieldLabel htmlFor="crawl-url">Starting link</FieldLabel>
              <Input
                id="crawl-url"
                type="url"
                inputMode="url"
                placeholder="https://example.com/docs"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="crawl-mode">How far to look</FieldLabel>
              <Select
                value={mode}
                onValueChange={(value) => setMode(value as CrawlMode)}
              >
                <SelectTrigger id="crawl-mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={discover.isPending || !url.trim()}
              onClick={() => discover.mutate()}
            >
              {discover.isPending ? (
                <Loader2Icon
                  className="animate-spin"
                  data-icon="inline-start"
                  aria-hidden
                />
              ) : (
                <SearchIcon data-icon="inline-start" aria-hidden />
              )}
              Find pages
            </Button>
          </div>
          <FieldError>{error}</FieldError>

          {discovered.length > 0 ? (
            <div className="flex min-h-0 flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-sm font-medium">
                <span>Pages found</span>
                <span className="text-muted-foreground tabular-nums">
                  {selectedCount} selected
                </span>
              </div>
              <ul className="flex max-h-60 flex-col divide-y overflow-y-auto rounded-lg ring-1 ring-foreground/10">
                {discovered.map((page, index) => (
                  <li
                    key={page.url}
                    className="flex items-start gap-3 px-3 py-2"
                  >
                    <Checkbox
                      id={`crawl-page-${index}`}
                      checked={page.selected}
                      onCheckedChange={() =>
                        setDiscovered((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, selected: !item.selected }
                              : item,
                          ),
                        )
                      }
                      aria-label={`Train ${page.url}`}
                    />
                    <label
                      htmlFor={`crawl-page-${index}`}
                      className="flex min-w-0 cursor-pointer flex-col gap-0.5"
                    >
                      <span
                        className="truncate text-sm font-medium"
                        title={page.url}
                      >
                        {page.title || page.url}
                      </span>
                      <span
                        className="truncate text-xs text-muted-foreground"
                        title={page.url}
                      >
                        {page.url}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            disabled={
              selectedCount === 0 || train.isPending || discover.isPending
            }
            onClick={() => train.mutate()}
          >
            {train.isPending ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden
              />
            ) : (
              <GlobeIcon data-icon="inline-start" aria-hidden />
            )}
            Train selected pages
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
