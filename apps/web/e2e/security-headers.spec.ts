import { test, expect } from "@playwright/test";

test("app routes send the content security policy and framing guard", async ({
  request,
}) => {
  const response = await request.get("/en/auth/sign-in");
  const csp = response.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("strict-dynamic");
  expect(csp).not.toContain("unsafe-inline' 'unsafe-eval'");
  expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  expect(csp).toContain("base-uri 'self'");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
  expect(response.headers()["permissions-policy"]).toContain("camera=()");
  expect(response.headers()["permissions-policy"]).toContain(
    "microphone=(self)",
  );
});

test("the workflows builder raises no content security policy violations", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /Content Security Policy|violates the following/i.test(message.text())
    ) {
      violations.push(message.text());
    }
  });
  await page.goto("/en/dashboard/workflows");
  await page.waitForLoadState("networkidle");
  await page.goto("/en/dashboard/inbox");
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});
