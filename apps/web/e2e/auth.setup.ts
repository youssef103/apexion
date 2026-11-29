import { mkdirSync } from "node:fs";
import { test as setup, expect } from "@playwright/test";

const AUTH_FILE = "e2e/.auth/owner.json";

setup("sign in as the owner", async ({ page }) => {
  // The first dashboard compile in `next dev` can take ~30s.
  setup.setTimeout(180_000);

  const email = process.env["E2E_EMAIL"];
  const password = process.env["E2E_PASSWORD"];
  if (!email || !password) {
    throw new Error("Set E2E_EMAIL and E2E_PASSWORD to run the E2E suite.");
  }
  mkdirSync("e2e/.auth", { recursive: true });

  await page.goto("/en/auth/sign-in");
  await page.waitForLoadState("networkidle");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(password);

  // Only the React handler posts here; a native form submit would not.
  const signIn = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/sign-in/email") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in" }).click();
  expect((await signIn).status()).toBe(200);

  await expect(page).toHaveURL(/\/en\/dashboard/, { timeout: 120_000 });
  await page.context().storageState({ path: AUTH_FILE });
});
