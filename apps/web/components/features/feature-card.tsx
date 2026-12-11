"use client";

import {
  isLocationFeaturePreferred,
  locationFeatureDependency,
  type FeatureCatalogEntry,
  type LocationFeatureChange,
  type LocationFeatureId,
} from "@systemcraft/shared";
import {
  Badge,
  Button,
  Card,
  Switch,
} from "@systemcraft/design-system/components";
import { ProviderLogo } from "@/components/ui/provider-logo";
import { featureProviderId } from "./feature-provider";
import { ChevronRightIcon, CircleAlertIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { PendingDisable } from "./disable-dialog";
import {
  blockingReason,
  childSections,
  featureStatus,
  summarizeEntry,
  type PolicyView,
} from "./feature-policy-model";

type Props = {
  entry: FeatureCatalogEntry;
  /** The children to list: all of them, or the ones the search and filter left. */
  childIds: readonly LocationFeatureId[];
  open: boolean;
  view: PolicyView;
  saving: boolean;
  name: (id: LocationFeatureId) => string;
  description: (id: LocationFeatureId) => string;
  onToggleOpen: () => void;
  onRequest: (
    changes: LocationFeatureChange[],
    scope: PendingDisable["scope"],
  ) => void;
};

export function FeatureCard({
  entry,
  childIds,
  open,
  view,
  saving,
  name,
  description,
  onToggleOpen,
  onRequest,
}: Props) {
  const t = useTranslations("settings.featureFlags");
  const format = useFormatter();
  const summary = summarizeEntry(view, entry);
  const rule = locationFeatureDependency(entry.id);
  const toggle = (id: LocationFeatureId, enabled: boolean) =>
    onRequest([{ feature: id, enabled }], id);
  const hasChildren = entry.children.length > 0;
  const panelId = `feature-${entry.id}-children`;
  const usable = entry.children
    .map((child) => child.id)
    .filter((id) => !view.unconfigured.has(id));
  const visible = new Set(childIds);
  const sections = childSections(entry)
    .map((section) => ({
      ...section,
      ids: section.ids.filter((id) => visible.has(id)),
    }))
    .filter((section) => section.ids.length > 0);
  const paused =
    summary.status !== "on" && hasChildren
      ? entry.children.filter((child) =>
          isLocationFeaturePreferred(view.features, child.id),
        ).length
      : 0;

  return (
    <Card className="gap-0 overflow-hidden py-0" aria-busy={saving}>
      <div className="flex items-center gap-3.5 px-4 py-4 sm:px-5">
        {hasChildren ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={t("showChildren", { feature: name(entry.id) })}
            onClick={onToggleOpen}
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ChevronRightIcon
              aria-hidden
              className={cn(
                "size-4 transition-transform duration-150 ease-out-expo motion-reduce:transition-none rtl:-scale-x-100",
                open && "rotate-90 rtl:-rotate-90",
              )}
            />
          </button>
        ) : (
          <span aria-hidden className="w-8 shrink-0" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{name(entry.id)}</h3>
            <StatusBadge
              status={summary.status}
              on={summary.on}
              total={summary.total}
            />
            {rule.all.length > 0 ? (
              <Badge variant="outline">
                {t("needsFeatures", {
                  features: format.list(rule.all.map(name), {
                    type: "conjunction",
                  }),
                })}
              </Badge>
            ) : rule.any.length > 0 ? (
              <Badge variant="outline">
                {t("needsAnyFeatures", {
                  features: format.list(rule.any.map(name), {
                    type: "disjunction",
                  }),
                })}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {description(entry.id)}
          </p>
          <BlockedNote
            id={entry.id}
            view={view}
            name={name}
            onRequest={onRequest}
          />
          {paused > 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("pausedNote", { count: paused })}
            </p>
          ) : null}
        </div>
        <FeatureSwitch
          id={entry.id}
          view={view}
          label={name(entry.id)}
          onToggle={toggle}
        />
      </div>

      {hasChildren && open ? (
        <div id={panelId} className="border-t bg-muted/30">
          {sections.map((section) => (
            <div key={section.group}>
              {section.group !== "subFeatures" || sections.length > 1 ? (
                <p className="border-t px-4 pt-3.5 pb-1 text-xs font-medium text-muted-foreground first:border-t-0 sm:ps-[4.25rem]">
                  {t(`groups.${section.group}`)}
                </p>
              ) : null}
              <ul>
                {section.ids.map((id) => {
                  const status = featureStatus(view, id);
                  const providerId = featureProviderId(id);
                  return (
                    <li
                      key={id}
                      className="flex items-center gap-3.5 border-t px-4 py-3 first:border-t-0 sm:ps-[4.25rem] sm:pe-5"
                    >
                      {providerId ? (
                        <ProviderLogo provider={providerId} size={20} />
                      ) : null}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">
                            {name(id)}
                          </span>
                          {status === "notConfigured" ? (
                            <Badge variant="outline">
                              {t("notConfigured")}
                            </Badge>
                          ) : null}
                          {status === "blocked" ? (
                            <Badge variant="destructive">
                              {t("statusBlocked")}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="text-sm text-muted-foreground">
                          {status === "notConfigured"
                            ? t("notConfiguredHint")
                            : description(id)}
                        </span>
                        <BlockedNote
                          id={id}
                          view={view}
                          name={name}
                          onRequest={onRequest}
                          parent={entry.id}
                        />
                      </div>
                      <FeatureSwitch
                        id={id}
                        view={view}
                        label={name(id)}
                        onToggle={toggle}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-5">
            <Button
              size="sm"
              variant="outline"
              disabled={usable.length === 0}
              onClick={() =>
                onRequest(
                  usable.map((feature) => ({ feature, enabled: true })),
                  "group",
                )
              }
            >
              {t("turnAllOn")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={usable.length === 0}
              onClick={() =>
                onRequest(
                  usable.map((feature) => ({ feature, enabled: false })),
                  "group",
                )
              }
            >
              {t("turnAllOff")}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function StatusBadge({
  status,
  on,
  total,
}: {
  status: ReturnType<typeof featureStatus>;
  on: number;
  total: number;
}) {
  const t = useTranslations("settings.featureFlags");
  switch (status) {
    case "on":
      return (
        <Badge variant="secondary">
          {total > 0 ? t("countOn", { on, total }) : t("statusOn")}
        </Badge>
      );
    case "off":
      return <Badge variant="outline">{t("statusOff")}</Badge>;
    case "blocked":
      return <Badge variant="destructive">{t("statusBlocked")}</Badge>;
    case "notConfigured":
      return <Badge variant="outline">{t("notConfigured")}</Badge>;
    default: {
      const unknown: never = status;
      throw new Error(`Unknown status ${String(unknown)}`);
    }
  }
}

function FeatureSwitch({
  id,
  view,
  label,
  onToggle,
}: {
  id: LocationFeatureId;
  view: PolicyView;
  label: string;
  onToggle: (id: LocationFeatureId, enabled: boolean) => void;
}) {
  const unconfigured = view.unconfigured.has(id);
  return (
    <Switch
      aria-label={label}
      checked={!unconfigured && isLocationFeaturePreferred(view.features, id)}
      disabled={unconfigured}
      onCheckedChange={(checked) => onToggle(id, checked)}
    />
  );
}

/**
 * The red note on a feature the owner left on that still can't work, with a
 * one-click fix. Inside a group, a child blocked only by its own parent stays
 * quiet: the parent's switch and paused note already say why.
 */
function BlockedNote({
  id,
  view,
  name,
  onRequest,
  parent,
}: {
  id: LocationFeatureId;
  view: PolicyView;
  name: (id: LocationFeatureId) => string;
  onRequest: Props["onRequest"];
  parent?: LocationFeatureId;
}) {
  const t = useTranslations("settings.featureFlags");
  const format = useFormatter();
  if (featureStatus(view, id) !== "blocked") return null;
  const reason = blockingReason(view.features, id);
  if (!reason) return null;
  const ids = reason.ids.filter((blocker) => blocker !== parent);
  if (ids.length === 0) return null;
  const list = format.list(ids.map(name), {
    type: reason.kind === "all" ? "conjunction" : "disjunction",
  });
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-destructive">
      <CircleAlertIcon className="size-3.5 shrink-0" aria-hidden />
      <span>
        {reason.kind === "all"
          ? t("blockedBy", { features: list })
          : t("blockedByAny", { features: list })}
      </span>
      {reason.kind === "all"
        ? ids.map((blocker) => (
            <button
              key={blocker}
              type="button"
              onClick={() =>
                onRequest([{ feature: blocker, enabled: true }], blocker)
              }
              className="font-medium underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"
            >
              {t("goTo", { feature: name(blocker) })}
            </button>
          ))
        : null}
    </p>
  );
}
