import { test, expect, type APIRequestContext } from "@playwright/test";

async function firstWorkflowId(request: APIRequestContext) {
  const list = await request.post("/rpc/workflows/list", {
    data: { json: { page: 1, pageSize: 5 } },
  });
  return ((await list.json()) as { json: { items: { id: string }[] } }).json
    .items[0]!.id;
}

test("canvas controls and grouped areas", async ({ page, request }) => {
  const id = await firstWorkflowId(request);
  await page.addInitScript(() => {
    window.sessionStorage.setItem("workflow-autosave-intro", "1");
  });
  await page.goto(`/en/dashboard/workflows/${id}`);
  await page.waitForLoadState("networkidle");

  await expect(page.locator("button", { hasText: "Add group" })).toBeVisible();
  await expect(
    page.locator('[role="group"][aria-label="Arrow style"]'),
  ).toBeVisible();
  await expect(page.locator(".react-flow__attribution")).toHaveCount(0);

  await page.locator("button", { hasText: "Add group" }).click();
  const group = page.locator(".react-flow__node-group").last();
  await expect(group).toBeVisible();
  await group.hover();
  await expect(
    group.getByRole("button", { name: "Delete group" }),
  ).toBeVisible();

  await page.locator("button", { hasText: "Curved" }).click();
  await expect(page.locator("button", { hasText: "Curved" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("button", { hasText: "Straight" }).click();
  await expect(page.locator("button", { hasText: "Straight" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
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
  await step.locator("button").first().click();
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
