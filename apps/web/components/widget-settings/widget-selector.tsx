"use client";

import { safe } from "@orpc/client";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

/** Lets the owner add widgets and pick which one the rest of the page edits. */
export function WidgetSelector({
  selectedId,
  onSelect,
}: {
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("widget");
  const queryClient = useQueryClient();
  const { data: widgets } = useSuspenseQuery(orpc.widgets.list.queryOptions());
  const [dialog, setDialog] = useState<"create" | "rename" | "delete" | null>(
    null,
  );
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const current = widgets.find((widget) => widget.id === selectedId);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: orpc.widgets.list.key() });
  }

  const create = useMutation({
    mutationFn: async () => {
      const [err, widget] = await safe(client.widgets.create({ name }));
      if (!widget) throw err ?? new Error(t("settings.selector.createFailed"));
      return widget;
    },
    onSuccess: (widget) => {
      invalidate();
      onSelect(widget.id);
      close();
    },
    onError: () => setError(t("settings.selector.createFailed")),
  });

  const rename = useMutation({
    mutationFn: async () => {
      const [err, widget] = await safe(
        client.widgets.rename({ widgetId: selectedId, name }),
      );
      if (!widget) throw err ?? new Error(t("settings.selector.renameFailed"));
      return widget;
    },
    onSuccess: () => {
      invalidate();
      close();
    },
    onError: () => setError(t("settings.selector.renameFailed")),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const [err, result] = await safe(
        client.widgets.delete({ widgetId: selectedId }),
      );
      if (!result) throw err ?? new Error(t("settings.selector.removeFailed"));
      return result;
    },
    onSuccess: () => {
      const remaining = widgets.filter((widget) => widget.id !== selectedId);
      invalidate();
      if (remaining[0]) onSelect(remaining[0].id);
      close();
    },
    onError: () => setError(t("settings.selector.removeFailed")),
  });

  function close() {
    setDialog(null);
    setError(null);
  }

  const pending = create.isPending || rename.isPending || remove.isPending;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={selectedId} onValueChange={(id) => id && onSelect(id)}>
        <SelectTrigger
          aria-label={t("settings.selector.label")}
          className="w-56"
        >
          <SelectValue>
            {(value) =>
              widgets.find((widget) => widget.id === value)?.name ??
              t("settings.selector.select")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {widgets.map((widget) => (
            <SelectItem key={widget.id} value={widget.id}>
              {widget.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setName("");
          setError(null);
          setDialog("create");
        }}
      >
        <PlusIcon data-icon="inline-start" />
        {t("settings.selector.new")}
      </Button>
      <IconButton
        label={t("settings.selector.rename")}
        variant="outline"
        size="icon-sm"
        onClick={() => {
          setName(current?.name ?? "");
          setError(null);
          setDialog("rename");
        }}
      >
        <PencilIcon />
      </IconButton>
      <IconButton
        label={t("settings.selector.delete")}
        variant="outline"
        size="icon-sm"
        disabled={widgets.length < 2}
        onClick={() => {
          setError(null);
          setDialog("delete");
        }}
      >
        <Trash2Icon />
      </IconButton>

      {dialog && dialog !== "delete" ? (
        <Dialog open onOpenChange={(open) => !open && !pending && close()}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {dialog === "create"
                  ? t("settings.selector.new")
                  : t("settings.selector.rename")}
              </DialogTitle>
              <DialogDescription>
                {dialog === "create"
                  ? t("settings.selector.createDescription")
                  : t("settings.selector.renameDescription")}
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              aria-label={t("settings.selector.nameLabel")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (!name.trim()) return;
                if (dialog === "create") create.mutate();
                else rename.mutate();
              }}
            />
            {error ? <FieldError>{error}</FieldError> : null}
            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={pending}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={!name.trim() || pending}
                onClick={() => {
                  if (dialog === "create") create.mutate();
                  else rename.mutate();
                }}
              >
                {dialog === "create"
                  ? t("settings.selector.create")
                  : t("settings.selector.save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {dialog === "delete" ? (
        <Dialog open onOpenChange={(open) => !open && !pending && close()}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("settings.selector.removeTitle")}</DialogTitle>
              <DialogDescription>
                {t("settings.selector.removeDescription", {
                  name: current?.name ?? "",
                })}
              </DialogDescription>
            </DialogHeader>
            {error ? <FieldError>{error}</FieldError> : null}
            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={pending}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => remove.mutate()}
                disabled={pending}
              >
                {t("settings.selector.remove")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
