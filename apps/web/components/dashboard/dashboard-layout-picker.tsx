"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import {
  dashboardLayoutNameSchema,
  MAX_PERSONAL_DASHBOARD_LAYOUTS,
  type DashboardLayout,
  type PersonalDashboardLayouts,
} from "@systemcraft/shared";

const WORKSPACE = "workspace";

export function DashboardLayoutPicker({
  saved,
  current,
  editing,
  pending,
  onUpdate,
}: {
  saved: PersonalDashboardLayouts;
  current: DashboardLayout;
  editing: boolean;
  pending: boolean;
  onUpdate: (next: PersonalDashboardLayouts) => Promise<boolean>;
}) {
  const t = useTranslations("dashboard.overview.layouts");
  const fieldId = useId();
  const [dialog, setDialog] = useState<"create" | "rename" | "remove" | null>(
    null,
  );
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<"invalid" | "duplicate" | null>(null);
  const [dialogTargetId, setDialogTargetId] = useState<string | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  const active = saved.layouts.find((layout) => layout.id === saved.activeId);
  const target = saved.layouts.find((entry) => entry.id === dialogTargetId);
  const items = Object.fromEntries<string>([
    [WORKSPACE, t("workspace")],
    ...saved.layouts.map(({ id, name }) => [id, name] as const),
  ]);
  const atCapacity = saved.layouts.length >= MAX_PERSONAL_DASHBOARD_LAYOUTS;

  function open(action: typeof dialog) {
    setName(action === "rename" ? (active?.name ?? "") : "");
    setProblem(null);
    setWriteFailed(false);
    setDialogTargetId(active?.id ?? null);
    setDialog(action);
  }

  async function commit(next: PersonalDashboardLayouts) {
    setWriteFailed(false);
    if (await onUpdate(next)) setDialog(null);
    else setWriteFailed(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!target && dialog !== "create") {
      setWriteFailed(true);
      return;
    }
    if (dialog === "remove" && target) {
      await commit({
        ...saved,
        activeId: saved.activeId === target.id ? null : saved.activeId,
        layouts: saved.layouts.filter(({ id }) => id !== target.id),
      });
      return;
    }
    const parsed = dashboardLayoutNameSchema.safeParse(name);
    if (!parsed.success) {
      setProblem("invalid");
      return;
    }
    if (
      saved.layouts.some(
        (entry) =>
          entry.name.toLowerCase() === parsed.data.toLowerCase() &&
          (dialog === "create" || entry.id !== target?.id),
      )
    ) {
      setProblem("duplicate");
      return;
    }
    if (dialog === "create" && !atCapacity) {
      const id = crypto.randomUUID();
      await commit({
        ...saved,
        activeId: id,
        layouts: [...saved.layouts, { id, name: parsed.data, layout: current }],
      });
    } else if (dialog === "rename" && target) {
      await commit({
        ...saved,
        layouts: saved.layouts.map((entry) =>
          entry.id === target.id ? { ...entry, name: parsed.data } : entry,
        ),
      });
    }
  }

  return (
    <div className="col-span-full flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select
          items={items}
          disabled={pending || editing}
          value={saved.activeId ?? WORKSPACE}
          onValueChange={(id) => {
            if (id && id !== (saved.activeId ?? WORKSPACE))
              void onUpdate({
                ...saved,
                activeId: id === WORKSPACE ? null : id,
              });
          }}
        >
          <SelectTrigger aria-label={t("choose")} className="w-56 max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(items).map(([id, label]) => (
              <SelectItem key={id} value={id}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          {t(active ? "private" : "shared")}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || atCapacity}
          onClick={() => open("create")}
        >
          {t("saveCopy")}
        </Button>
        {active && !editing ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => open("rename")}
            >
              {t("rename")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => open("remove")}
            >
              {t("remove")}
            </Button>
          </>
        ) : null}
      </div>
      {atCapacity ? (
        <p className="basis-full text-xs text-muted-foreground">
          {t("limit", { count: MAX_PERSONAL_DASHBOARD_LAYOUTS })}
        </p>
      ) : null}
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
      >
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {t(
                  dialog === "remove"
                    ? "removeTitle"
                    : dialog === "rename"
                      ? "rename"
                      : "saveCopy",
                )}
              </DialogTitle>
              <DialogDescription>
                {dialog === "remove"
                  ? t("removeHint", { name: target?.name ?? "" })
                  : t("privateHint")}
              </DialogDescription>
            </DialogHeader>
            {dialog !== "remove" ? (
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor={fieldId}>
                  {t("name")}
                </label>
                <Input
                  id={fieldId}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setProblem(null);
                  }}
                  maxLength={64}
                  required
                  disabled={pending}
                  aria-invalid={problem !== null}
                  aria-describedby={problem ? `${fieldId}-error` : undefined}
                />
                {problem ? (
                  <p
                    id={`${fieldId}-error`}
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {t(problem)}
                  </p>
                ) : null}
              </div>
            ) : null}
            {writeFailed ? (
              <p role="alert" className="text-sm text-destructive">
                {t("saveFailed")}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setDialog(null)}
              >
                {t("cancel")}
              </Button>
              <Button
                type="submit"
                variant={dialog === "remove" ? "destructive" : "default"}
                disabled={pending}
              >
                {t(dialog === "remove" ? "remove" : "save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
