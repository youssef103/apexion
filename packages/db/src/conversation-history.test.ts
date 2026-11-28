import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("owner history loads the latest page first and walks back by a scoped cursor", () => {
  const source = readFileSync(
    new URL("./conversations.ts", import.meta.url),
    "utf8",
  );
  const history = source.slice(
    source.indexOf("export async function getConversation("),
    source.indexOf("export async function getMessagesByIds"),
  );
  assert.match(
    history,
    /\.where\(\{ workspaceId, conversationId, id: before \}\)/,
  );
  assert.match(history, /m\.createdAt\.desc\(\), \(m\) => m\.id\.desc\(\)/);
  assert.match(history, /\.limit\(CONVERSATION_MESSAGES_LIMIT \+ 1\)/);
  assert.match(history, /messages: page\.map\(toMessageRecord\)\.reverse\(\)/);
});
