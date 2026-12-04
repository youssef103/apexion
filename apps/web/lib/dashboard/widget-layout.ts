import {
  dashboardWidgetIdSchema,
  DEFAULT_DASHBOARD_WIDGETS,
  type DashboardLayout,
} from "@systemcraft/shared";

export type DashboardWidget = DashboardLayout["widgets"][number];

export function dashboardWidgets(
  widgets: DashboardWidget[],
): DashboardWidget[] {
  const sorted = widgets.toSorted((a, b) => a.order - b.order);
  const missing = dashboardWidgetIdSchema.options.filter(
    (id) => !sorted.some((widget) => widget.id === id),
  );
  return [
    ...sorted,
    ...missing.map((id): DashboardWidget => ({
      id,
      visible: false,
      span: 4,
      order: 0,
    })),
  ].map((widget, order) => ({ ...widget, order }));
}

export function reorderDashboardWidgets(
  widgets: DashboardWidget[],
  fromId: DashboardWidget["id"],
  toId: DashboardWidget["id"],
): DashboardWidget[] {
  const visible = widgets.filter((widget) => widget.visible);
  const from = visible.findIndex((widget) => widget.id === fromId);
  const to = visible.findIndex((widget) => widget.id === toId);
  const moved = visible[from];
  if (!moved || to < 0 || from === to) return widgets;
  visible.splice(from, 1);
  visible.splice(to, 0, moved);
  const reordered = visible[Symbol.iterator]();
  return widgets.map((widget, order) => ({
    ...(widget.visible ? (reordered.next().value ?? widget) : widget),
    order,
  }));
}

export function dashboardPreset(
  preset: "default" | "overview" | "sales",
): DashboardWidget[] {
  const ids =
    preset === "sales"
      ? (["pipeline", "summary", "performance", "breakdown"] as const)
      : DEFAULT_DASHBOARD_WIDGETS;
  return dashboardWidgets(
    ids.map((id, order) => ({
      id,
      order,
      visible: preset !== "sales" || id !== "breakdown",
      span:
        preset === "overview" && (id === "pipeline" || id === "performance")
          ? 2
          : 4,
    })),
  );
}
