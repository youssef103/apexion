import { test, expect } from "@playwright/test";

const ROUTES = [
  "/en/dashboard",
  "/en/dashboard/sites",
  "/en/dashboard/inbox",
  "/en/dashboard/notifications",
  "/en/dashboard/channels",
  "/en/dashboard/knowledge",
  "/en/dashboard/crm/opportunities",
  "/en/dashboard/crm",
  "/en/dashboard/appointments",
  "/en/dashboard/media-storage",
  "/en/dashboard/marketing",
  "/en/dashboard/workflows",
  "/en/dashboard/agent",
  "/en/dashboard/settings/tags",
  "/en/dashboard/reports",
  "/en/dashboard/features",
  "/en/dashboard/inbox",
  "/en/dashboard/settings",
  "/en/dashboard/workflows/overview",
  "/en/dashboard/reports/agent-report",
];

for (const route of ROUTES) {
  test(`renders ${route} without a server error`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status(), `status for ${route}`).toBeLessThan(500);
    await expect(page.getByText("This page could not be found.")).toHaveCount(
      0,
    );
  });
}
