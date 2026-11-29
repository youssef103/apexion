import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";

const WIDGET_ID = process.env["E2E_WIDGET_ID"];

async function startVisitor(request: APIRequestContext, widgetId: string) {
  const response = await request.post("/rpc/widget/start", {
    headers: { origin: "http://localhost:4000" },
    data: {
      json: {
        widgetId,
        host: "localhost",
        token: null,
        details: {
          timezone: "UTC",
          language: "en",
          page: "http://localhost:4000/",
          referrer: "",
          userAgent: "e2e",
          screen: "1x1",
          country: "",
          city: "",
        },
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { json: { token: string } };
  return body.json.token;
}

test.describe("widget attachments", () => {
  test.skip(!WIDGET_ID, "Set E2E_WIDGET_ID to run the widget attachment test.");

  test("rejects an attachment key from another workspace", async ({
    request,
  }) => {
    const token = await startVisitor(request, WIDGET_ID!);
    const foreignKey = `workspaces/${randomUUID()}/attachments/secret.pdf`;

    const response = await request.post("/rpc/widget/sendMessage", {
      headers: {
        authorization: `Bearer ${token}`,
        origin: "http://localhost:4000",
      },
      data: {
        json: {
          body: "hi",
          attachments: [
            {
              key: foreignKey,
              name: "secret.pdf",
              mime: "application/pdf",
              size: 10,
            },
          ],
        },
      },
    });
    const body = (await response.json()) as { json: { code?: string } };
    expect(body.json.code).toBe("VISITOR_UNAUTHORIZED");
  });
});
