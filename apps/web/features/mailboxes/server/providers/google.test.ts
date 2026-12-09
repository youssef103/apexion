import assert from "node:assert/strict";
import test from "node:test";
import type { MailboxRecord } from "@systemcraft/db";
import { googleAdapter } from "./google.ts";
import type { ProviderContext } from "./types.ts";

const mailbox: MailboxRecord = {
  id: "0193d0c4-3333-7000-8000-000000000003",
  workspaceId: "0193d0c4-1111-7000-8000-000000000001",
  provider: "google",
  address: "support@acme.test",
  displayName: null,
  credentials: null,
  status: "connected",
  statusDetail: null,
  isDefault: true,
  inboundFolderId: "Label_1",
  inboundFolderName: "Support",
  agentAutoReply: false,
  dailySendLimit: 500,
  campaignSharePercent: 80,
  syncState: null,
  webhookToken: "token",
  lastSyncedAt: null,
  connectedAt: "2026-12-08T00:00:00Z",
};

function rawEmail(id: number): string {
  return Buffer.from(
    `From: c${id}@example.com\r\nTo: support@acme.test\r\nSubject: S${id}\r\nMessage-ID: <m${id}@example.com>\r\n\r\nBody ${id}\r\n`,
  ).toString("base64url");
}

/** 40 history records, one message each, split over two pages. */
function gmailFake(): { fetch: typeof fetch; downloads: string[] } {
  const downloads: string[] = [];
  const records = Array.from({ length: 40 }, (_, index) => ({
    id: String(101 + index),
    messagesAdded: [{ message: { id: `msg${index}`, labelIds: ["Label_1"] } }],
  }));
  const fake = (async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/history")) {
      const start = Number(url.searchParams.get("startHistoryId"));
      const after = records.filter((record) => Number(record.id) > start);
      const second = url.searchParams.get("pageToken") === "p2";
      const page = second ? after.slice(20) : after.slice(0, 20);
      return Response.json({
        history: page,
        historyId: "999",
        ...(second || after.length <= 20 ? {} : { nextPageToken: "p2" }),
      });
    }
    const id = url.pathname.split("/").at(-1) ?? "";
    downloads.push(id);
    return Response.json({ raw: rawEmail(Number(id.slice(3))), threadId: "t" });
  }) as typeof fetch;
  return { fetch: fake, downloads };
}

function context(doFetch: typeof fetch): ProviderContext {
  return {
    mailbox,
    credentials: {
      provider: "google",
      accessToken: "a",
      refreshToken: "r",
      expiresAt: Date.now() + 3_600_000,
    },
    saveCredentials: async () => undefined,
    fetch: doFetch,
  };
}

test("a backlog larger than one run is read over runs without losing mail", async () => {
  const fake = gmailFake();
  const first = await googleAdapter.sync(context(fake.fetch), {
    historyId: "100",
  });
  assert.equal(first.messages.length, 25);
  // The cursor stops at the last record it fully read, not Gmail's latest id.
  assert.equal(first.syncState["historyId"], "125");

  const second = await googleAdapter.sync(context(fake.fetch), first.syncState);
  assert.equal(second.messages.length, 15);
  assert.equal(second.syncState["historyId"], "999");
  const all = [...first.messages, ...second.messages].map(
    (m) => m.providerMessageId,
  );
  assert.equal(new Set(all).size, 40);
  assert.equal(second.messages.at(-1)?.messageId, "<m39@example.com>");
});

test("connecting records the current history id and imports nothing", async () => {
  const fake = (async () =>
    Response.json({
      emailAddress: "support@acme.test",
      historyId: "555",
    })) as typeof fetch;
  const result = await googleAdapter.sync(context(fake), null);
  assert.deepEqual(result, { messages: [], syncState: { historyId: "555" } });
});
