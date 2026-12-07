"use client";

import {
  calendarBlockSchema,
  type CalendarBlockRecord,
} from "@systemcraft/shared";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@systemcraft/design-system/components";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { client, orpc } from "@/lib/orpc/client";

function displayBlock(block: CalendarBlockRecord): string {
  return `${new Date(block.start).toLocaleString()} – ${new Date(block.end).toLocaleTimeString()}`;
}

export function CalendarBlocksSection() {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(
    orpc.appointments.listBlocks.queryOptions({ input: {} }),
  );
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = calendarBlockSchema.safeParse({
      title,
      start: start ? new Date(start).toISOString() : "",
      end: end ? new Date(end).toISOString() : "",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t("blocks.invalid"));
      return;
    }
    setError(null);
    const block = await client.appointments.createBlock(parsed.data);
    queryClient.setQueryData(
      orpc.appointments.listBlocks.queryKey({ input: {} }),
      (current) =>
        current ? { blocks: [...current.blocks, block] } : { blocks: [block] },
    );
    setTitle("");
    setStart("");
    setEnd("");
  }

  async function remove(id: string) {
    await client.appointments.deleteBlock({ id });
    queryClient.setQueryData(
      orpc.appointments.listBlocks.queryKey({ input: {} }),
      (current) =>
        current
          ? { blocks: current.blocks.filter((block) => block.id !== id) }
          : current,
    );
  }

  return (
    <SettingsSection
      id="calendar-blocks"
      title={t("blocks.title")}
      description={t("blocks.description")}
    >
      <form
        onSubmit={create}
        className="grid gap-3 border-b p-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end md:p-5"
      >
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t("blocks.titleLabel")}
          <input
            className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t("blocks.startLabel")}
          <input
            type="datetime-local"
            className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t("blocks.endLabel")}
          <input
            type="datetime-local"
            className="h-9 rounded-lg border bg-background px-3 text-sm font-normal"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <Button type="submit">{t("blocks.add")}</Button>
        {error ? (
          <p className="text-xs text-destructive md:col-span-4">{error}</p>
        ) : null}
      </form>
      {data.blocks.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground md:p-5">
          {t("blocks.empty")}
        </p>
      ) : (
        <ul className="divide-y">
          {data.blocks.map((block) => (
            <li
              key={block.id}
              className="flex items-center justify-between gap-3 px-4 py-3 md:px-5"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{block.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {displayBlock(block)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                onClick={() => void remove(block.id)}
              >
                {t("blocks.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
