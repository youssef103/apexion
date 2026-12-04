import assert from "node:assert/strict";
import test from "node:test";
import {
  dashboardLayoutSchema,
  personalDashboardLayoutsSchema,
} from "@systemcraft/shared";
import {
  dashboardPreset,
  dashboardWidgets,
  reorderDashboardWidgets,
} from "./widget-layout.ts";

test("older layouts can restore missing widgets without changing saved visibility or width", () => {
  const saved = [
    { id: "breakdown", visible: true, order: 10, span: 2 },
  ] as const;
  const widgets = dashboardWidgets([...saved]);
  assert.deepEqual(widgets[0], { ...saved[0], order: 0 });
  assert.deepEqual(
    widgets.slice(1).map(({ id, visible }) => [id, visible]),
    [
      ["summary", false],
      ["pipeline", false],
      ["performance", false],
      ["tasks", false],
      ["appointments", false],
      ["inbox", false],
    ],
  );
});

test("moving visible widgets preserves the position and width of hidden widgets", () => {
  const widgets = dashboardPreset("overview").map((widget) => ({
    ...widget,
    visible: widget.id !== "pipeline",
  }));
  const moved = reorderDashboardWidgets(widgets, "summary", "breakdown");
  assert.deepEqual(
    moved.map(({ id }) => id),
    [
      "performance",
      "pipeline",
      "breakdown",
      "summary",
      "tasks",
      "appointments",
      "inbox",
    ],
  );
  assert.deepEqual(moved[1], widgets[1]);
  assert.deepEqual(
    moved.map(({ order }) => order),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(
    reorderDashboardWidgets(widgets, "summary", "pipeline"),
    widgets,
  );
});

test("presets and the three-quarter width use the saved layout schema", () => {
  const widgets = dashboardPreset("sales");
  assert.deepEqual(
    widgets.filter(({ visible }) => visible).map(({ id }) => id),
    ["pipeline", "summary", "performance"],
  );
  const layout = dashboardLayoutSchema.parse({
    note: "Keep me",
    widgets: widgets.map((widget) => ({ ...widget, span: 3 })),
  });
  assert.equal(layout.widgets[0]?.span, 3);
  assert.equal(layout.note, "Keep me");
});

test("named personal layouts validate their selection and reject duplicate names", () => {
  const layout = { widgets: dashboardPreset("default"), note: "" };
  const id = "00000000-0000-4000-8000-000000000001";
  const otherId = "00000000-0000-4000-8000-000000000002";
  const named = { id, name: "Morning", layout };
  const base = { revision: 1, activeId: id, layouts: [named] };
  assert.equal(personalDashboardLayoutsSchema.safeParse(base).success, true);
  assert.equal(
    personalDashboardLayoutsSchema.safeParse({ ...base, activeId: otherId })
      .success,
    false,
  );
  assert.equal(
    personalDashboardLayoutsSchema.safeParse({
      ...base,
      layouts: [named, { id: otherId, name: " morning ", layout }],
    }).success,
    false,
  );
});
