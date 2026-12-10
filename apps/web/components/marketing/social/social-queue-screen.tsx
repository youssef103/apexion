"use client";

import { useConfirm } from "../marketing-shared";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import type { MarketingSocialQueueSlot } from "@systemcraft/shared";
import { LayersIcon, PlusIcon, SaveIcon, TrashIcon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { client, orpc } from "@/lib/orpc/client";
import {
  ErrorNote,
  unwrap,
  useReadableError,
  useRefreshSocial,
} from "./social-shared";

type SlotDraft = {
  /** Stable React key for the row; never sent to the server. */
  rowKey: string;
  accountId: string | null;
  weekday: number;
  minuteOfDay: number;
};

function toTime(minute: number): string {
  const h = String(Math.floor(minute / 60)).padStart(2, "0");
  const m = String(minute % 60).padStart(2, "0");
  return `${h}:${m}`;
}
function fromTime(value: string): number {
  const [h = "0", m = "0"] = value.split(":");
  return Math.min(1439, Math.max(0, Number(h) * 60 + Number(m)));
}

function CategoryCard({
  category,
  slots,
  onError,
}: {
  category: { id: string; name: string; color: string | null };
  slots: MarketingSocialQueueSlot[];
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const locale = useLocale();
  const readableError = useReadableError();
  const refresh = useRefreshSocial();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const accountsQuery = useSuspenseQuery(
    orpc.marketing.socialPlanner.accounts.list.queryOptions({ input: {} }),
  );
  const [edited, setDraft] = useState<SlotDraft[] | null>(null);
  const draft = edited ?? slots.map(({ accountId, weekday, minuteOfDay }, index) => ({
    rowKey: `saved-${index}`,
    accountId,
    weekday,
    minuteOfDay,
  }));

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.marketing.socialPlanner.categories.setSlots({
          categoryId: category.id,
          slots: draft.map(({ accountId, weekday, minuteOfDay }) => ({
            accountId,
            weekday,
            minuteOfDay,
          })),
        }),
      ),
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(client.marketing.socialPlanner.categories.remove({ id: category.id })),
  });

  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: "long" }),
  );
  const edit = (index: number, patch: Partial<SlotDraft>) => {
    setDraft(draft.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span
            className="size-3 rounded-full border"
            style={category.color ? { backgroundColor: category.color } : undefined}
            aria-hidden
          />
          {category.name}
        </h3>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={ts("queue.deleteCategory", { name: category.name })}
          className="text-muted-foreground hover:text-destructive"
          disabled={remove.isPending}
          onClick={async () => {
            if (!(await confirm({ name: category.name }))) return;
            onError(null);
            try {
              await remove.mutateAsync();
              await refresh();
              toast.success(ts("queue.categoryDeleted"));
            } catch (err) {
              onError(readableError(err));
            }
          }}
        >
          <TrashIcon className="size-4" />
        </Button>
        {confirmDialog}
      </div>
      {draft.length === 0 ? (
        <p className="text-sm text-muted-foreground">{ts("queue.noSlots")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {draft.map((slot, index) => (
            <li key={slot.rowKey} className="flex flex-wrap items-center gap-2">
              <Select
                value={String(slot.weekday)}
                items={weekdays.map((name, i) => ({ value: String((i + 1) % 7), label: name }))}
                onValueChange={(value) => value && edit(index, { weekday: Number(value) })}
              >
                <SelectTrigger className="w-36" aria-label={ts("queue.weekday")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weekdays.map((name, i) => (
                    <SelectItem key={name} value={String((i + 1) % 7)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                className="w-28"
                type="time"
                aria-label={ts("queue.time")}
                value={toTime(slot.minuteOfDay)}
                onChange={(event) => edit(index, { minuteOfDay: fromTime(event.target.value) })}
              />
              <Select
                value={slot.accountId ?? "all"}
                items={[
                  { value: "all", label: ts("queue.allAccounts") },
                  ...accountsQuery.data.map((a) => ({ value: a.id, label: a.name })),
                ]}
                onValueChange={(value) =>
                  value && edit(index, { accountId: value === "all" ? null : value })
                }
              >
                <SelectTrigger className="w-44" aria-label={t("common.account")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{ts("queue.allAccounts")}</SelectItem>
                  {accountsQuery.data.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={ts("queue.removeSlot")}
                onClick={() => {
                  setDraft(draft.filter((_, i) => i !== index));
                }}
              >
                <XIcon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setDraft([
              ...draft,
              {
                rowKey: `new-${crypto.randomUUID()}`,
                accountId: null,
                weekday: 1,
                minuteOfDay: 9 * 60,
              },
            ]);
          }}
        >
          <PlusIcon className="size-4" /> {ts("queue.addSlot")}
        </Button>
        <Button
          size="sm"
          disabled={!edited || save.isPending}
          onClick={async () => {
            onError(null);
            try {
              await save.mutateAsync();
              await refresh();
              setDraft((current) => current === edited ? null : current);
              toast.success(ts("queue.slotsSaved"));
            } catch (err) {
              onError(readableError(err));
            }
          }}
        >
          <SaveIcon className="size-4" /> {t("common.save")}
        </Button>
      </div>
    </Card>
  );
}

export function SocialQueueScreen() {
  const t = useTranslations("marketing");
  const ts = useTranslations("marketing.socialPlanner");
  const readableError = useReadableError();
  const refresh = useRefreshSocial();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#6366f1");

  const categories = useQuery(
    orpc.marketing.socialPlanner.categories.list.queryOptions({ input: {} }),
  );
  const slots = useQuery(
    orpc.marketing.socialPlanner.categories.slots.queryOptions({ input: {} }),
  );
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.marketing.socialPlanner.categories.create({ name: name.trim(), color }),
      ),
  });

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm text-muted-foreground">{ts("queue.intro")}</p>
      {error ? <ErrorNote message={error} /> : null}
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field className="min-w-48 flex-1">
          <FieldLabel>{ts("queue.categoryName")}</FieldLabel>
          <Input
            value={name}
            maxLength={80}
            placeholder={ts("queue.categoryPlaceholder")}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel>{ts("queue.color")}</FieldLabel>
          <div className="w-14">
            <Input
              type="color"
              className="h-9 p-1"
              value={color}
              onChange={(event) => setColor(event.target.value)}
            />
          </div>
        </Field>
        <Button
          disabled={!name.trim() || create.isPending}
          onClick={async () => {
            setError(null);
            try {
              await create.mutateAsync();
              setName("");
              await refresh();
              toast.success(ts("queue.categoryCreated"));
            } catch (err) {
              setError(readableError(err));
            }
          }}
        >
          <PlusIcon className="size-4" /> {ts("queue.addCategory")}
        </Button>
      </Card>

      {categories.isError || slots.isError ? (
        <ErrorNote message={t("common.somethingWrong")} />
      ) : categories.isPending ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {ts("loading")}
        </p>
      ) : (categories.data ?? []).length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayersIcon />
            </EmptyMedia>
            <EmptyTitle>{ts("queue.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{ts("queue.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(categories.data ?? []).map((category) => (
            <CategoryCard
              key={category.id}
              category={category}
              slots={(slots.data ?? []).filter((s) => s.categoryId === category.id)}
              onError={setError}
            />
          ))}
        </div>
      )}
    </div>
  );
}
