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
  const files = await fakeKnowledgeConnectors.listDriveFiles("ws");
  assert.ok(files.length > 0);
  assert.ok(files.every((file) => file.name.startsWith("Example ")));

  const exported = await fakeKnowledgeConnectors.exportDriveFile("ws", "any");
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

  const files = await connectors.listDriveFiles("ws-1");
  assert.ok(files.every((file) => file.name.startsWith("Example ")));
  const exported = await connectors.exportDriveFile("ws-1", "anything");
  assert.match(exported.text, /No real file was imported/);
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
