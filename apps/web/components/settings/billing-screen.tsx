"use client";
import {
  LoadingRegion,
  SkeletonCards,
} from "@/components/loading/loading-layouts";
import { useTranslations } from "next-intl";

import { safe } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCardIcon, ExternalLinkIcon } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@systemcraft/design-system/components";
import { client, orpc } from "@/lib/orpc/client";

export function BillingScreen() {
  const t = useTranslations("settings");
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(() => {
    if (typeof window === "undefined") return "agency";
    const params = new URLSearchParams(window.location.search);
    const workspaceId = params.get("workspaceId");
    return params.get("owner") === "workspace" && workspaceId
      ? workspaceId
      : "agency";
  });

  const workspaces = useQuery(orpc.agency.listWorkspaces.queryOptions());
  const ownerOptions = [
    { value: "agency", label: t("billing.agency") },
    ...(workspaces.data ?? []).map((workspace) => ({
      value: workspace.id,
      label: workspace.name,
    })),
  ];

  // A stale `workspaceId` from the URL falls back to the agency plan once the
  // location list loads; deriving it avoids a render pass just to reset state.
  const effectiveSelected =
    selected !== "agency" &&
    workspaces.data &&
    !workspaces.data.some((workspace) => workspace.id === selected)
      ? "agency"
      : selected;

  const statusInput =
    effectiveSelected === "agency" ? {} : { workspaceId: effectiveSelected };
  const { data, isError } = useQuery(
    orpc.agencyBilling.getStatus.queryOptions({ input: statusInput }),
  );

  async function refresh() {
    await queryClient.invalidateQueries({
      queryKey: orpc.agencyBilling.getStatus.key(),
    });
  }

  function ownerInput() {
    return effectiveSelected === "agency"
      ? {}
      : { workspaceId: effectiveSelected };
  }

  const checkout = useMutation({
    mutationFn: async () => {
      const [mutationError, result] = await safe(
        client.agencyBilling.createCheckout({
          ...ownerInput(),
          idempotencyKey: crypto.randomUUID(),
        }),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: (result) => {
      setError(null);
      window.location.assign(result.url);
    },
    onError: () => setError(t("billing.checkoutFailed")),
  });

  const portal = useMutation({
    mutationFn: async () => {
      const [mutationError, result] = await safe(
        client.agencyBilling.createPortal(ownerInput()),
      );
      if (mutationError) throw mutationError;
      return result;
    },
    onSuccess: (result) => {
      setError(null);
      window.location.assign(result.url);
    },
    onError: () => setError(t("billing.portalFailed")),
  });

  const waiting = checkout.isPending || portal.isPending;
  const selectedLabel =
    ownerOptions.find((option) => option.value === effectiveSelected)?.label ??
    t("billing.agency");

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-[-0.03em]">
            {t("billing.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("billing.description")}
          </p>
        </div>
        <Card
          className="p-5 text-sm text-muted-foreground"
          role={isError ? "alert" : undefined}
          aria-live="polite"
        >
          {isError ? (
            t("billing.loadFailed")
          ) : (
            <LoadingRegion label={t("common.loading")}>
              <SkeletonCards count={2} className="sm:grid-cols-2" />
            </LoadingRegion>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-[-0.03em]">
          {t("billing.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("billing.description")}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{t("billing.billingFor")}</p>
        <Select
          value={effectiveSelected}
          items={ownerOptions}
          onValueChange={(value) => {
            if (value) {
              setSelected(value);
              setError(null);
            }
          }}
        >
          <SelectTrigger className="w-52" aria-label={t("billing.billingFor")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ownerOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {effectiveSelected === "agency"
            ? t("billing.agencyPlan")
            : t("billing.workspacePlan", { name: selectedLabel })}
        </p>
      </div>

      {data && !data.configured ? (
        <Card>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CreditCardIcon />
              </EmptyMedia>
              <EmptyTitle>{t("billing.notConfigured")}</EmptyTitle>
              <EmptyDescription>
                {t("billing.notConfiguredDescription")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <>
          {error !== null ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : null}

          <Card className="flex flex-col gap-5 p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium">
                  {t("billing.subscription")}
                </p>
                <p className="text-sm text-muted-foreground">
                  {data?.status === "active"
                    ? t("billing.activePlan")
                    : t("billing.addPaymentHint")}
                </p>
              </div>
              <Badge
                variant={data?.status === "active" ? "default" : "secondary"}
              >
                {t(`billing.status.${data?.status ?? "inactive"}`)}
              </Badge>
            </div>

            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-muted-foreground">
                  {t("billing.currentPeriodEnd")}
                </span>
                <span>
                  {data?.currentPeriodEnd
                    ? new Date(data.currentPeriodEnd).toLocaleDateString()
                    : "—"}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-muted-foreground">
                  {t("billing.renewal")}
                </span>
                <span>
                  {data?.cancelAtPeriodEnd
                    ? t("billing.endsAtPeriodEnd")
                    : data?.status === "active"
                      ? t("billing.renewsAutomatically")
                      : "—"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {data?.hasCustomer ? (
                <Button
                  variant="outline"
                  disabled={waiting}
                  onClick={() => {
                    void portal
                      .mutateAsync()
                      .then(refresh)
                      .catch(() => undefined);
                  }}
                >
                  <ExternalLinkIcon className="size-4" />
                  {waiting
                    ? t("billing.opening")
                    : t("billing.managePaymentMethod")}
                </Button>
              ) : (
                <Button
                  disabled={waiting}
                  onClick={() => {
                    void checkout
                      .mutateAsync()
                      .then(refresh)
                      .catch(() => undefined);
                  }}
                >
                  <CreditCardIcon className="size-4" />
                  {waiting
                    ? t("billing.opening")
                    : t("billing.addPaymentMethod")}
                </Button>
              )}
            </div>
          </Card>

          <Card className="flex flex-col gap-2 p-5">
            <p className="text-sm font-medium">{t("billing.paymentsTitle")}</p>
            <p className="text-sm text-muted-foreground">
              {t("billing.paymentsDescription")}
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
