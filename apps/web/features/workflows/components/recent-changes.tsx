"use client";

import { useTranslations } from "next-intl";

import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@systemcraft/design-system/components";
import {
  GitBranchIcon,
  MoveIcon,
  NotebookPenIcon,
  Settings2Icon,
  SparklesIcon,
  StickyNoteIcon,
  XIcon,
} from "lucide-react";
import type { HistoryEntry } from "@/features/workflows/hooks/use-history";
import { relativeTime } from "@/features/workflows/hooks/use-history";

function iconFor(label: string) {
  if (
    label.toLowerCase().includes("drag") ||
    label.toLowerCase().includes("position")
  )
    return MoveIcon;
  if (
    label.toLowerCase().includes("format") ||
    label.toLowerCase().includes("tree")
  )
    return GitBranchIcon;
  if (
    label.toLowerCase().includes("note") ||
    label.toLowerCase().includes("sticky")
  )
    return StickyNoteIcon;
  if (
    label.toLowerCase().includes("settings") ||
    label.toLowerCase().includes("name")
  )
    return Settings2Icon;
  if (label.toLowerCase().includes("ai")) return SparklesIcon;
  return NotebookPenIcon;
}

export function RecentChangesPanel({
  entries,
  index,
  onClose,
  onJump,
}: {
  entries: HistoryEntry[];
  index: number;
  onClose: () => void;
  onJump: (index: number) => void;
}) {
  const tA11y = useTranslations("a11y");
  const undoEntries = entries.slice(0, index + 1).reverse();
  const redoEntries = entries.slice(index + 1);
  return (
    <aside
      className="flex h-full w-[min(380px,80vw)] shrink-0 flex-col border-l bg-background shadow-sm"
      aria-label={tA11y("recentChanges")}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="flex-1 text-sm font-semibold">Recent changes</h2>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={tA11y("closeRecentChanges")}
          onClick={onClose}
        >
          <XIcon className="size-4" />
        </Button>
      </div>
      <Tabs defaultValue="undo" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="w-full justify-start rounded-none border-b px-3">
          <TabsTrigger value="undo">Can Undo ({index})</TabsTrigger>
          <TabsTrigger value="redo">
            Can Redo ({Math.max(0, entries.length - 1 - index)})
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="undo"
          className="min-h-0 flex-1 overflow-y-auto p-3"
        >
          <StepList
            entries={undoEntries}
            baseIndex={index}
            direction="undo"
            onJump={onJump}
          />
        </TabsContent>
        <TabsContent
          value="redo"
          className="min-h-0 flex-1 overflow-y-auto p-3"
        >
          <StepList
            entries={redoEntries}
            baseIndex={index + 1}
            direction="redo"
            onJump={onJump}
          />
        </TabsContent>
      </Tabs>
    </aside>
  );
}

function StepList({
  entries,
  baseIndex,
  direction,
  onJump,
}: {
  entries: HistoryEntry[];
  baseIndex: number;
  direction: "undo" | "redo";
  onJump: (index: number) => void;
}) {
  if (entries.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Nothing to {direction}.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {entries.map((entry, offset) => {
        const target =
          direction === "undo" ? baseIndex - offset : baseIndex + offset;
        const Icon = iconFor(entry.label);
        return (
          <button
            key={`${entry.at}-${offset}`}
            type="button"
            onClick={() => onJump(target)}
            className="flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-medium text-primary">
              {offset + 1}
            </span>
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium">
                {entry.label} ({relativeTime(entry.at)})
              </span>
              <span className="block text-[10px] text-muted-foreground">
                {offset === 0
                  ? `Click to ${direction} this step`
                  : `Click to ${direction} last ${offset + 1} steps`}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
