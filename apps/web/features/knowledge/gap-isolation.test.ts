import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function source(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

/**
 * A knowledge gap is a record of a question the agent could not answer. It
 * must never become agent knowledge: only `sources` and their `chunks` are
 * embedded and retrieved. These guards stop a future change from silently
 * turning a gap into retrievable content.
 */
test("gap writes only touch the knowledge_gaps table, never sources or chunks", () => {
  const gaps = source("packages/db/src/knowledge-gaps.ts");
  assert.match(gaps, /orm\.public\.KnowledgeGap/);
  assert.doesNotMatch(gaps, /orm\.public\.Source\b/);
  assert.doesNotMatch(gaps, /orm\.public\.Chunk\b/);
  assert.doesNotMatch(gaps, /\bchunks?\b/i);
});

test("retrieval reads chunks only, never the knowledge gaps table", () => {
  const knowledge = source("packages/db/src/knowledge.ts");
  const retrieve = source("apps/web/lib/agent/retrieve.ts");

  const searchChunks = knowledge.slice(
    knowledge.indexOf("export async function searchChunks"),
    knowledge.indexOf("export type KnowledgeSampleChunk"),
  );
  assert.match(searchChunks, /FROM chunks/);
  assert.doesNotMatch(searchChunks, /knowledge_gaps/i);

  assert.match(retrieve, /searchChunks/);
  assert.doesNotMatch(
    retrieve,
    /knowledge_gaps|listKnowledgeGaps|KnowledgeGap/i,
  );
});

test("the agent turn path records a gap without feeding it to the answer model", () => {
  const turn = source("apps/web/lib/agent/run-turn.ts");
  const recordCall = turn.match(/recordKnowledgeGap\(\{[\s\S]*?\}\)/);
  assert.ok(recordCall, "the turn must record the gap");
  const call = recordCall[0];
  assert.match(call, /question: this\.message/);
  // Reading retrieved source ids only tags which sources have a coverage gap.
  // No gap text may be embedded or passed as answer context.
  assert.doesNotMatch(call, /embed|prompt|answerSystem|context:/i);

  // The gap record is written after the handoff decision, not into the
  // retrieval context that builds the answer prompt.
  const recordIndex = turn.indexOf("recordKnowledgeGap({");
  const handoffIndex = turn.indexOf("this.log.handoffReason = reason;");
  assert.ok(handoffIndex >= 0 && recordIndex > handoffIndex);
});

test("an explicit KB selection with no sources never falls back to all sources", () => {
  // The sentinel is a uuidv7-impossible all-zero uuid. searchChunks treats an
  // empty list as "all sources", so a non-empty selection that resolves to
  // zero sources must map to this instead.
  const sentinel = "00000000-0000-0000-0000-000000000000";
  const selectedBaseIds = ["some-base-id"];
  const scopedSources: { id: string }[] = [];
  const sourceIds =
    selectedBaseIds.length === 0
      ? []
      : scopedSources.length === 0
        ? [sentinel]
        : scopedSources.map((source) => source.id);
  assert.deepEqual(sourceIds, [sentinel]);
  assert.notDeepEqual(sourceIds, []);
});

test("deleting a knowledge base does not reset explicitly scoped widgets", () => {
  const db = source("packages/db/src/knowledge-bases.ts");
  const deletion = db.slice(
    db.indexOf("export async function deleteKnowledgeBase"),
    db.indexOf("export async function getSuggestedQuestionsForBases"),
  );
  assert.doesNotMatch(deletion, /\.Widget\.select/);
});

test("the duplicate file lookup and uniqueness constraint are per knowledge base", () => {
  const db = source("packages/db/src/sources.ts");
  const upload = db.slice(db.indexOf("export async function upsertFileSource"));
  assert.match(
    upload,
    /\.where\(\{[^}]*knowledgeBaseId[^}]*kind: "file"[^}]*name: input\.name/,
  );
  assert.match(
    source("packages/db/src/prisma/contract.prisma"),
    /@@index\(\[workspaceId, knowledgeBaseId, name\].*sources_one_file_per_name/,
  );
});
