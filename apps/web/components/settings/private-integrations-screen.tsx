"use client";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, KeyRoundIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldError,
  FieldLabel,
  IconButton,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@systemcraft/design-system/components";
import {
  createPrivateIntegrationSchema,
  type CreatePrivateIntegrationResult,
} from "@systemcraft/shared";
import { client, orpc } from "@/lib/orpc/client";
import { ManageFieldsButton, useTableColumns } from "@/components/ui/table-kit";

function formatDate(value: string | null, neverLabel: string): string {
  return value ? new Date(value).toLocaleString() : neverLabel;
}

function CreateIntegrationDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (result: CreatePrivateIntegrationResult) => void;
}) {
  const t = useTranslations("settings");
  const [step, setStep] = useState<"details" | "scopes">("details");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [scopeSearch, setScopeSearch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { data: catalog = [] } = useQuery(
    orpc.privateIntegrations.scopes.queryOptions(),
  );

  function reset() {
    setStep("details");
    setName("");
    setDescription("");
    setSelected([]);
    setScopeSearch("");
    setExpiry("");
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createPrivateIntegrationSchema.safeParse({
      name,
      description: description.trim() || undefined,
      scopes: selected,
      expiresAt: expiry ? `${expiry}T23:59:59Z` : null,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          t("privateIntegrations.checkDetails"),
      );
      return;
    }
    setSaving(true);
    setError(null);
    const [mutationError, result] = await safe(
      client.privateIntegrations.create(parsed.data),
    );
    setSaving(false);
    if (mutationError || !result) {
      setError(t("privateIntegrations.createFailed"));
      return;
    }
    await queryClient.invalidateQueries({
      queryKey: orpc.privateIntegrations.list.queryKey(),
    });
    reset();
    onOpenChange(false);
    onCreated(result);
  }

  const visibleScopes = catalog.filter((scope) =>
    `${scope.group} ${scope.label} ${scope.id}`
      .toLowerCase()
      .includes(scopeSearch.toLowerCase()),
  );
  const groups = Array.from(new Set(visibleScopes.map((scope) => scope.group)));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("privateIntegrations.createTitle")}</DialogTitle>
          <DialogDescription>
            {step === "details"
              ? t("privateIntegrations.createDetailsDescription")
              : t("privateIntegrations.createScopesDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="flex flex-col gap-4">
            {step === "details" ? (
              <>
                <Field>
                  <FieldLabel htmlFor="private-integration-name">
                    {t("privateIntegrations.name")}
                  </FieldLabel>
                  <Input
                    id="private-integration-name"
                    value={name}
                    maxLength={120}
                    placeholder={t("privateIntegrations.namePlaceholder")}
                    autoFocus
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="private-integration-description">
                    {t("privateIntegrations.description")}
                  </FieldLabel>
                  <Textarea
                    id="private-integration-description"
                    value={description}
                    maxLength={500}
                    rows={3}
                    placeholder={t(
                      "privateIntegrations.descriptionPlaceholder",
                    )}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </Field>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={
                        selected.length === catalog.length && catalog.length > 0
                      }
                      onCheckedChange={(value) =>
                        setSelected(
                          value === true ? catalog.map((s) => s.id) : [],
                        )
                      }
                    />
                    {t("privateIntegrations.selectAll")}
                  </label>
                  <span className="text-xs text-muted-foreground">
                    {t("privateIntegrations.selectedCount", {
                      selected: selected.length,
                      total: catalog.length,
                    })}
                  </span>
                </div>
                <Input
                  value={scopeSearch}
                  onChange={(event) => setScopeSearch(event.target.value)}
                  placeholder={t("privateIntegrations.searchScopes")}
                  aria-label={t("privateIntegrations.searchScopes")}
                />
                <div className="flex max-h-64 flex-col gap-3 overflow-y-auto rounded-md border p-3">
                  {groups.map((group) => (
                    <div key={group} className="flex flex-col gap-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        {group}
                      </p>
                      {visibleScopes
                        .filter((scope) => scope.group === group)
                        .map((scope) => (
                          <label
                            key={scope.id}
                            className="flex items-start gap-2 text-sm"
                          >
                            <Checkbox
                              checked={selected.includes(scope.id)}
                              onCheckedChange={(value) =>
                                setSelected((current) =>
                                  value === true
                                    ? [...current, scope.id]
                                    : current.filter((id) => id !== scope.id),
                                )
                              }
                            />
                            <span className="flex flex-col">
                              <span>{scope.label}</span>
                              <span className="text-xs text-muted-foreground">
                                {scope.description}
                              </span>
                            </span>
                          </label>
                        ))}
                    </div>
                  ))}
                </div>
                <Field>
                  <FieldLabel htmlFor="private-integration-expiry">
                    {t("privateIntegrations.expiryDate")}
                  </FieldLabel>
                  <Input
                    id="private-integration-expiry"
                    type="date"
                    value={expiry}
                    onChange={(event) => setExpiry(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("privateIntegrations.expiryHint")}
                  </p>
                </Field>
              </>
            )}
            {error !== null ? <FieldError>{error}</FieldError> : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                step === "details" ? onOpenChange(false) : setStep("details")
              }
            >
              {step === "details" ? t("common.cancel") : t("common.back")}
            </Button>
            {step === "details" ? (
              <Button
                type="button"
                disabled={name.trim().length === 0}
                onClick={() => setStep("scopes")}
              >
                {t("privateIntegrations.next")}
              </Button>
            ) : (
              <Button
                type="button"
                disabled={selected.length === 0 || saving}
                onClick={(event) => void submit(event)}
              >
                {saving
                  ? t("privateIntegrations.creating")
                  : t("privateIntegrations.createIntegration")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TokenDialog({
  result,
  onClose,
}: {
  result: CreatePrivateIntegrationResult;
  onClose: () => void;
}) {
  const t = useTranslations("settings");
  const [copied, setCopied] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("privateIntegrations.tokenTitle")}</DialogTitle>
          <DialogDescription>
            {t("privateIntegrations.tokenDescription")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">{result.integration.name}</p>
          <code className="min-w-0 overflow-x-auto rounded-md bg-muted p-3 text-xs">
            {result.token}
          </code>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(result.token);
              setCopied(true);
            }}
          >
            <CopyIcon className="size-4" />
            {copied ? t("common.copied") : t("privateIntegrations.copyToken")}
          </Button>
          <Button onClick={onClose}>{t("privateIntegrations.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PrivateIntegrationsScreen() {
  const t = useTranslations("settings");
  const cols = useTableColumns("settings-private-integrations", [
    { id: "name", label: t("privateIntegrations.name"), locked: true },
    { id: "description", label: t("privateIntegrations.description") },
    { id: "scopes", label: t("privateIntegrations.scopes") },
    { id: "expires", label: t("privateIntegrations.expires") },
    { id: "createdOn", label: t("privateIntegrations.createdOn") },
    { id: "updatedAt", label: t("privateIntegrations.updatedAt") },
    { id: "lastUsed", label: t("privateIntegrations.lastUsed") },
    { id: "createdBy", label: t("privateIntegrations.createdBy") },
    { id: "actions", label: t("privateIntegrations.actions"), locked: true },
  ]);
  const { data } = useQuery(orpc.privateIntegrations.list.queryOptions());
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<CreatePrivateIntegrationResult | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const [mutationError] = await safe(
        client.privateIntegrations.revoke({ id }),
      );
      if (mutationError) throw mutationError;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: orpc.privateIntegrations.list.queryKey(),
      });
      setError(null);
    },
    onError: () => setError(t("privateIntegrations.revokeFailed")),
  });

  const integrations = data ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("privateIntegrations.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("privateIntegrations.description")}
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {t("privateIntegrations.tokensHint")}
        </p>
        <div className="flex items-center gap-2">
          <ManageFieldsButton manager={cols.managerProps} />
          <Button onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            {t("privateIntegrations.createTitle")}
          </Button>
        </div>
      </div>

      {error !== null ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : null}

      {integrations.length === 0 ? (
        <Card>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRoundIcon />
              </EmptyMedia>
              <EmptyTitle>{t("privateIntegrations.emptyTitle")}</EmptyTitle>
              <EmptyDescription>
                {t("privateIntegrations.emptyDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("privateIntegrations.name")}</TableHead>
                {cols.isVisible("description") && (
                  <TableHead>{t("privateIntegrations.description")}</TableHead>
                )}
                {cols.isVisible("scopes") && (
                  <TableHead>{t("privateIntegrations.scopes")}</TableHead>
                )}
                {cols.isVisible("expires") && (
                  <TableHead>{t("privateIntegrations.expires")}</TableHead>
                )}
                {cols.isVisible("createdOn") && (
                  <TableHead>{t("privateIntegrations.createdOn")}</TableHead>
                )}
                {cols.isVisible("updatedAt") && (
                  <TableHead>{t("privateIntegrations.updatedAt")}</TableHead>
                )}
                {cols.isVisible("lastUsed") && (
                  <TableHead>{t("privateIntegrations.lastUsed")}</TableHead>
                )}
                {cols.isVisible("createdBy") && (
                  <TableHead>{t("privateIntegrations.createdBy")}</TableHead>
                )}
                <TableHead className="w-10">
                  <span className="sr-only">
                    {t("privateIntegrations.actions")}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {integrations.map((integration) => (
                <TableRow key={integration.id}>
                  <TableCell className="font-medium">
                    {integration.name}
                  </TableCell>
                  {cols.isVisible("description") && (
                    <TableCell className="max-w-64 truncate text-muted-foreground">
                      {integration.description ?? "—"}
                    </TableCell>
                  )}
                  {cols.isVisible("scopes") && (
                    <TableCell className="max-w-48 truncate text-muted-foreground">
                      {integration.scopes.length > 0
                        ? integration.scopes.join(", ")
                        : "—"}
                    </TableCell>
                  )}
                  {cols.isVisible("expires") && (
                    <TableCell className="text-muted-foreground">
                      {formatDate(
                        integration.expiresAt,
                        t("privateIntegrations.never"),
                      )}
                    </TableCell>
                  )}
                  {cols.isVisible("createdOn") && (
                    <TableCell className="text-muted-foreground">
                      {formatDate(
                        integration.createdAt,
                        t("privateIntegrations.never"),
                      )}
                    </TableCell>
                  )}
                  {cols.isVisible("updatedAt") && (
                    <TableCell className="text-muted-foreground">
                      {formatDate(
                        integration.updatedAt,
                        t("privateIntegrations.never"),
                      )}
                    </TableCell>
                  )}
                  {cols.isVisible("lastUsed") && (
                    <TableCell className="text-muted-foreground">
                      {formatDate(
                        integration.lastUsedAt,
                        t("privateIntegrations.never"),
                      )}
                    </TableCell>
                  )}
                  {cols.isVisible("createdBy") && (
                    <TableCell className="text-muted-foreground">
                      {integration.createdByName}
                    </TableCell>
                  )}
                  <TableCell>
                    <IconButton
                      label={t("privateIntegrations.revokeLabel", {
                        name: integration.name,
                      })}
                      variant="ghost"
                      size="sm"
                      disabled={revoke.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            t("privateIntegrations.revokeConfirm", {
                              name: integration.name,
                            }),
                          )
                        ) {
                          revoke.mutate(integration.id);
                        }
                      }}
                    >
                      <Trash2Icon className="size-4" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="secondary">
          {t("privateIntegrations.tokenShownOnce")}
        </Badge>
        {t("privateIntegrations.revokeHint")}
      </div>

      <CreateIntegrationDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={setIssued}
      />
      {issued ? (
        <TokenDialog result={issued} onClose={() => setIssued(null)} />
      ) : null}
    </div>
  );
}
