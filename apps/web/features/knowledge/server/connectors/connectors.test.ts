import assert from "node:assert/strict";
import test from "node:test";
import { fakeKnowledgeConnectors } from "./fake.ts";
import { googleConnectorStatus, rowsToCsv } from "./google.ts";
import { resolveKnowledgeConnectors } from "./registry.ts";

test("sheet rows are quoted correctly as CSV", () => {
  assert.equal(rowsToCsv([]), "");
  assert.equal(rowsToCsv([["a", "b"], ["c"]]), "a,b\nc,\n");
  assert.equal(
    rowsToCsv([['say "hi"', "a,b", "line1\nline2"]]),
    '"say ""hi""","a,b","line1\nline2"\n',
  );
});

test("fakes are labelled as examples and never report a real connection", async () => {
  const files =
    await fakeKnowledgeConnectors.files.google_drive.listFiles("ws");
  assert.ok(files.length > 0);
  assert.ok(files.every((file) => file.name.startsWith("Example ")));

  const exported = await fakeKnowledgeConnectors.files.google_drive.exportText(
    "ws",
    "any",
  );
  assert.ok(exported.name.startsWith("Example "));
  assert.match(exported.text, /No real file was imported/);

  const sheet = await fakeKnowledgeConnectors.fetchSheetRange("ws", "any");
  assert.ok(sheet.name.startsWith("Example "));
  assert.match(sheet.csv, /No real import/);

  const status = await fakeKnowledgeConnectors.connectorStatus("ws");
  assert.deepEqual(
    status.map((item) => item.provider),
    ["google_drive", "google_sheets"],
  );
  assert.ok(
    status.every((item) => !item.connected && item.accountEmail === null),
  );
});

test("registry falls back to fakes when no token is available", async () => {
  const seen: string[] = [];
  const connectors = resolveKnowledgeConnectors(async (workspaceId) => {
    seen.push(workspaceId);
    return null;
  });

  const drive = connectors.files.google_drive;
  const files = await drive.listFiles("ws-1");
  assert.ok(files.every((file) => file.name.startsWith("Example ")));
  const exported = await drive.exportText("ws-1", "file/with space");
  assert.match(exported.text, /No real file was imported/);
  assert.equal(
    exported.sourceUrl,
    "https://drive.google.com/file/d/file%2Fwith%20space/view",
  );
  const sheet = await connectors.fetchSheetRange("ws-1", "anything", "A1:B2");
  assert.ok(sheet.name.startsWith("Example "));
  const status = await connectors.connectorStatus("ws-1");
  assert.ok(status.every((item) => item.connected === false));

  assert.deepEqual(seen, ["ws-1", "ws-1", "ws-1", "ws-1"]);
});

test("real status reflects the token without any network call", () => {
  const status = googleConnectorStatus({
    accessToken: "unused",
    needsReconsent: true,
  });
  assert.deepEqual(
    status.map((item) => item.provider),
    ["google_drive", "google_sheets"],
  );
  assert.ok(
    status.every(
      (item) =>
        item.connected && item.needsReconsent && item.accountEmail === null,
    ),
  );
});

test("Google Drive exports authenticated text with the original source URL", async (t) => {
  const requests: URL[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const url = new URL(input);
      requests.push(url);
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Bearer workspace-token",
      );
      return url.searchParams.has("fields")
        ? Response.json({
            id: "guide",
            name: "Guide.txt",
            mimeType: "text/plain",
          })
        : new Response("Reference text");
    },
  );
  const drive = resolveKnowledgeConnectors(async (workspaceId) => {
    assert.equal(workspaceId, "workspace-1");
    return { accessToken: "workspace-token", needsReconsent: false };
  }).files.google_drive;

  assert.deepEqual(await drive.exportText("workspace-1", "guide"), {
    name: "Guide.txt",
    text: "Reference text",
    sourceUrl: "https://drive.google.com/file/d/guide/view",
  });
  assert.deepEqual(
    requests.map((url) => url.pathname),
    ["/drive/v3/files/guide", "/drive/v3/files/guide"],
  );
  assert.equal(requests[1]?.searchParams.get("alt"), "media");
});
