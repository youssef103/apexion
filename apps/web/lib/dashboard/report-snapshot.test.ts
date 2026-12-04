import assert from "node:assert/strict";
import test from "node:test";
import type { DashboardReport } from "@systemcraft/shared";
import { openDashboardReport, sealDashboardReport } from "./report-snapshot.ts";

test("a frozen report preserves its range and Arabic text and is scoped to its workspace", (t) => {
  const previous = process.env["AGENT_CONFIG_SECRET"];
  process.env["AGENT_CONFIG_SECRET"] = Buffer.alloc(32, 1).toString("base64");
  t.after(() => {
    if (previous === undefined) delete process.env["AGENT_CONFIG_SECRET"];
    else process.env["AGENT_CONFIG_SECRET"] = previous;
  });
  const report: DashboardReport = {
    range: "7",
    asOf: "2026-12-04T12:00:00Z",
    layout: {
      note: "ملاحظة",
      widgets: [
        { id: "summary", order: 0, span: 3, visible: true },
        { id: "tasks", order: 1, span: 1, visible: true },
      ],
    },
    sections: [
      { id: "summary", title: "ملخص", rows: [["المبيعات", "١٢"]] },
      { id: "tasks", title: "المهام", rows: [["متأخرة", "٣"]] },
    ],
  };
  const token = sealDashboardReport("workspace-a", report);
  assert.deepEqual(openDashboardReport("workspace-a", token), report);
  assert.equal(openDashboardReport("workspace-b", token), null);
  assert.equal(
    openDashboardReport(
      "workspace-a",
      `${token[0] === "A" ? "B" : "A"}${token.slice(1)}`,
    ),
    null,
  );
});
