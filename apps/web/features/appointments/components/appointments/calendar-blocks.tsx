"use client";

import {
  calendarBlockSchema,
  type CalendarBlockRecord,
} from "@systemcraft/shared";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FieldError,
  Input,
  Label,
} from "@systemcraft/design-system/components";
import { orpc } from "@/lib/orpc/client";

function displayBlock(block: CalendarBlockRecord): string {
  return `${new Date(block.start).toLocaleString()} – ${new Date(block.end).toLocaleTimeString()}`;
}

export function CalendarBlocksSection() {
  const t = useTranslations("appointments");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(
    orpc.appointments.listBlocks.queryOptions({ input: {} }),
  );
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [invalid, setInvalid] = useState(false);
  const blocksKey = orpc.appointments.listBlocks.queryKey({ input: {} });
  const addBlock = useMutation(
    orpc.appointments.createBlock.mutationOptions({
      onSuccess: (block) => {
        queryClient.setQueryData(blocksKey, (current) => ({
          blocks: [...(current?.blocks ?? []), block],
        }));
        setTitle("");
        setStart("");
        setEnd("");
        setOpen(false);
      },
    }),
  );
  const removeBlock = useMutation(
    orpc.appointments.deleteBlock.mutationOptions({
      onSuccess: (_, { id }) => {
        queryClient.setQueryData(
          blocksKey,
          (current) =>
            current && {
              blocks: current.blocks.filter((block) => block.id !== id),
            },
        );
      },
    }),
  );

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addBlock.isPending) return;
    addBlock.reset();
    const parsed = calendarBlockSchema.safeParse({
      title,
      start: start ? new Date(start).toISOString() : "",
      end: end ? new Date(end).toISOString() : "",
    });
    setInvalid(!parsed.success);
    if (parsed.success) addBlock.mutate(parsed.data);
  }

  return (
    <section
      id="calendar-blocks"
      aria-labelledby="calendar-blocks-title"
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5"
    >
      <header className="flex flex-col gap-1">
        <h2 id="calendar-blocks-title" className="text-base font-semibold">
          {t("blocks.title")}
        </h2>
        <p className="text-[13px] text-muted-foreground">
          {t("blocks.description")}
        </p>
      </header>
      {data.blocks.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{t("blocks.empty")}</p>
      ) : (
        <ul className="divide-y border-y">
          {data.blocks.map((block) => (
            <li
              key={block.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium wrap-anywhere">
                  {block.title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {displayBlock(block)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={removeBlock.isPending}
                onClick={() => removeBlock.mutate({ id: block.id })}
              >
                {t("blocks.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {removeBlock.isError ? (
        <FieldError>{t("blocks.removeFailed")}</FieldError>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (addBlock.isPending) return;
          if (next) {
            setInvalid(false);
            addBlock.reset();
          }
          setOpen(next);
        }}
      >
        <DialogTrigger
          render={
            <Button type="button" variant="outline" className="self-start" />
          }
        >
          {t("blocks.add")}
        </DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("blocks.add")}</DialogTitle>
            <DialogDescription>{t("blocks.description")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={create}
            aria-busy={addBlock.isPending}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="block-reason">{t("blocks.titleLabel")}</Label>
              <Input
                id="block-reason"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="block-start">{t("blocks.startLabel")}</Label>
              <Input
                id="block-start"
                type="datetime-local"
                required
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="block-end">{t("blocks.endLabel")}</Label>
              <Input
                id="block-end"
                type="datetime-local"
                required
                value={end}
                onChange={(event) => setEnd(event.target.value)}
              />
            </div>
            {invalid ? <FieldError>{t("blocks.invalid")}</FieldError> : null}
            {addBlock.isError ? (
              <FieldError>{t("blocks.addFailed")}</FieldError>
            ) : null}
            <DialogFooter>
              <DialogClose
                render={
                  <Button
                    type="button"
                    variant="outline"
                    disabled={addBlock.isPending}
                  />
                }
              >
                {t("common.cancel")}
              </DialogClose>
              <Button type="submit" disabled={addBlock.isPending}>
                {t("blocks.add")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
