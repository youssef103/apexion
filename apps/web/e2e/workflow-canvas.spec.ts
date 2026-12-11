import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";

async function firstWorkflowId(request: APIRequestContext) {
  const list = await request.post("/rpc/workflows/list", {
    data: { json: { page: 1, pageSize: 5 } },
  });
  return ((await list.json()) as { json: { items: { id: string }[] } }).json
    .items[0]!.id;
}

/** A throwaway graph with one step and one arrow, so the tests don't depend on existing data. */
async function workflowWithStepAndEdge(request: APIRequestContext) {
  const triggerId = randomUUID();
  const stepId = randomUUID();
  const created = await request.post("/rpc/workflows/create", {
    data: {
      json: {
        name: `E2E canvas ${Date.now()}`,
        document: {
          kind: "workflow",
          version: 1,
          nodes: [
            {
              id: triggerId,
              type: "trigger",
              kind: "contactCreated",
              name: "Contact created",
              position: { x: 80, y: 80 },
              config: {},
            },
            {
              id: stepId,
              type: "action",
              kind: "wait",
              name: "Wait",
              position: { x: 420, y: 80 },
              config: {},
            },
          ],
          edges: [
            {
              id: randomUUID(),
              source: triggerId,
              target: stepId,
              sourceHandle: "out",
              label: "",
            },
          ],
          settings: {
            allowReentry: true,
            allowMultipleOpportunities: true,
            stopOnResponse: false,
            timezone: "Account timezone",
            specificTime: false,
            fromName: "",
            fromEmail: "",
            emailNotification: false,
            autoSave: false,
            paused: false,
            workflowAi: true,
            autosaveIntroSeen: true,
          },
          notes: { workflowNote: "", actionNotes: [] },
          stickyNotes: [],
          groups: [],
          arrowStyle: "curved",
        },
      },
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  return ((await created.json()) as { json: { id: string } }).json.id;
}

test("canvas controls and grouped areas", async ({ page, request }) => {
  const id = await firstWorkflowId(request);
  await page.addInitScript(() => {
    window.sessionStorage.setItem("workflow-autosave-intro", "1");
  });
  await page.goto(`/en/dashboard/workflows/${id}`);
  await page.waitForLoadState("networkidle");

  await expect(page.locator("button", { hasText: "Add group" })).toBeVisible();
  const styleMenu = page.getByRole("button", { name: "Arrow style" });
  await expect(styleMenu).toBeVisible();
  await expect(page.locator(".react-flow__attribution")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Execution log" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Show log" }).click();
  await expect(page.locator('section[aria-label="Chat"]')).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Execution log" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Hide log" }).click();

  await page.locator("button", { hasText: "Add group" }).click();
  const group = page.locator(".react-flow__node-group").last();
  await expect(group).toBeVisible();
  await group.hover({ force: true });
  await expect(
    group.getByRole("button", { name: "Delete group" }),
  ).toBeVisible();

  await group.locator('span[title="Double-click to rename"]').click();
  const handle = group.locator(
    ".react-flow__resize-control.bottom.right.handle",
  );
  await expect(handle).toBeVisible();
  const before = await group.boundingBox();
  const h = await handle.boundingBox();
  if (!before || !h) throw new Error("group and handle must be visible");
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 80, h.y + h.height / 2 + 50, {
    steps: 8,
  });
  await page.mouse.up();
  const after = await group.boundingBox();
  expect(after!.width).toBeGreaterThan(before!.width);
  expect(after!.height).toBeGreaterThan(before!.height);

  await styleMenu.click();
  await page.getByRole("menuitem", { name: "Curved" }).click();
  await styleMenu.click();
  await expect(page.getByRole("menuitem", { name: "Curved" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("menuitem", { name: "Straight" }).click();
  await styleMenu.click();
  await expect(
    page.getByRole("menuitem", { name: "Straight" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: "test-results/canvas-controls.png",
    fullPage: true,
  });
});

test("a step's menu offers four shapes", async ({ page, request }) => {
  const id = await firstWorkflowId(request);
  await page.addInitScript(() => {
    window.sessionStorage.setItem("workflow-autosave-intro", "1");
  });
  await page.goto(`/en/dashboard/workflows/${id}`);
  await page.waitForLoadState("networkidle");

  const step = page.locator(".react-flow__node-step").first();
  await expect(step).toBeVisible();
  await step.locator("button").first().click({ force: true });
  const menu = step.getByRole("button", { name: /More options for/ });
  await expect(menu).toBeVisible();
  await menu.click();
  for (const shape of ["Rounded", "Pill", "Circle", "Diamond"]) {
    await expect(page.getByRole("menuitem", { name: shape })).toBeVisible();
  }
  await page.getByRole("menuitem", { name: "Diamond" }).click();
  await page.screenshot({
    path: "test-results/canvas-shapes.png",
    fullPage: true,
  });
});

test("the props drawer offers a node color picker", async ({
  page,
  request,
}) => {
  const id = await workflowWithStepAndEdge(request);
  await page.addInitScript(() => {
    window.sessionStorage.setItem("workflow-autosave-intro", "1");
  });
  await page.goto(`/en/dashboard/workflows/${id}`);
  await page.waitForLoadState("networkidle");

  const step = page.locator(".react-flow__node-step").first();
  await expect(step).toBeVisible();
  await step.locator("button").first().click({ force: true });
  const menu = step.getByRole("button", { name: /More options for/ });
  await expect(menu).toBeVisible();
  await menu.click();
  await page.getByRole("menuitem", { name: "Open" }).click();
  const color = page.locator('input[type="color"]');
  await expect(color).toHaveCount(1);
  await color.fill("#ff0000");
  await expect(color).toHaveValue("#ff0000");
});

test("the selected arrow's delete button stays on top", async ({
  page,
  request,
}) => {
  const id = await workflowWithStepAndEdge(request);
  await page.addInitScript(() => {
    window.sessionStorage.setItem("workflow-autosave-intro", "1");
  });
  await page.goto(`/en/dashboard/workflows/${id}`);
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Fit view" }).click();
  const edge = page.locator(".react-flow__edge").first();
  await expect(edge).toBeAttached();
  await edge.click({ force: true });
  const del = page.getByRole("button", { name: "Delete edge" });
  await expect(del).toBeVisible();
  const box = await del.boundingBox();
  expect(box).not.toBeNull();
  const onTop = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return !!el?.closest('[aria-label="Delete edge"]');
    },
    { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 },
  );
  expect(onTop).toBe(true);
});
