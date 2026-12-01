import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";

async function widgetId(request: APIRequestContext): Promise<string> {
  const fromEnv = process.env["E2E_WIDGET_ID"];
  if (fromEnv) return fromEnv;
  const listed = await request.post("/rpc/widgets/list", {
    data: { json: {} },
  });
  expect(listed.ok(), await listed.text()).toBeTruthy();
  const widgets = ((await listed.json()) as { json: { id: string }[] }).json;
  if (widgets[0]) return widgets[0].id;
  const created = await request.post("/rpc/widgets/create", {
    data: { json: { name: "E2E widget" } },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  return ((await created.json()) as { json: { id: string } }).json.id;
}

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
  test("rejects an attachment key from another workspace", async ({
    request,
  }) => {
    const token = await startVisitor(request, await widgetId(request));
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

  test("rejects another visitor's uploaded attachment key in the same workspace", async ({
    request,
  }) => {
    const widget = await widgetId(request);
    const firstToken = await startVisitor(request, widget);
    const secondToken = await startVisitor(request, widget);
    // Visitor one uploads a file; visitor two must not be able to attach it.
    const upload = await request.post("/rpc/widget/createAttachmentUpload", {
      headers: {
        authorization: `Bearer ${firstToken}`,
        origin: "http://localhost:4000",
      },
      data: {
        json: { name: "secret.pdf", mime: "application/pdf", size: 10 },
      },
    });
    expect(upload.ok(), await upload.text()).toBeTruthy();
    const { key } = ((await upload.json()) as { json: { key: string } }).json;

    const response = await request.post("/rpc/widget/sendMessage", {
      headers: {
        authorization: `Bearer ${secondToken}`,
        origin: "http://localhost:4000",
      },
      data: {
        json: {
          body: "hi",
          attachments: [
            {
              key,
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
