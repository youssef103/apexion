import "server-only";
import {
  assertSourcesInBase,
  bulkDeleteSources,
  countOpenGapsByBase,
  createKnowledgeBase,
  createSimpleSource,
  deleteKnowledgeBase,
  editKnowledgeGap,
  getKnowledgeBase,
  listKnowledgeBases,
  listConflictSourceIds,
  listKnowledgeGaps,
  listOpenGapSourceIds,
  listSourcesForBases,
  MAX_KNOWLEDGE_BASES,
  setSourceRefreshCadence,
  updateKnowledgeBase,
  updateKnowledgeGap,
  updateSimpleSource,
} from "@systemcraft/db";
import { after } from "next/server";
import { assertFeature } from "../feature-guard";
import { retrieveKnowledge } from "@/lib/agent/retrieve";
import {
  requestCrawlDiscovery,
  requestSourceIngest,
  requestSuggestedQuestions,
} from "@/lib/functions/client";
import { knowledgeConnectors } from "@/lib/knowledge/connectors/registry";
import {
  publishKnowledgeUpdated,
  publishSourceDeleted,
  toSource,
} from "@/lib/knowledge/publish";
import { ownerProcedure } from "../procedures";

/**
 * Kicks ingest after the response. If the function can't be reached, the
 * source stays in `uploaded` and the jobs function's 15-minute stale sweep
 * fails it with a readable reason — the same recovery path as every other
 * source. We deliberately don't guess a revision here: an edited or refreshed
 * source has a higher one, so a fabricated guard would silently miss.
 */
function startIngest(workspaceId: string, sourceId: string): void {
  after(async () => {
    await requestSourceIngest(workspaceId, sourceId);
  });
}

function startQuestions(workspaceId: string): void {
  after(async () => {
    await requestSuggestedQuestions(workspaceId);
  });
}

export const listBases = ownerProcedure.knowledgeParity.listBases.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const [bases, gaps] = await Promise.all([
      listKnowledgeBases(context.workspaceId),
      countOpenGapsByBase(context.workspaceId),
    ]);
    return bases.map((base) => ({
      ...base,
      gapCount: gaps.get(base.id) ?? 0,
    }));
  },
);

export const createBase = ownerProcedure.knowledgeParity.createBase.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const base = await createKnowledgeBase(context.workspaceId, {
      name: input.name,
      description: input.description ?? null,
    });
    if (!base) {
      throw errors.KNOWLEDGE_BASE_LIMIT({
        message: `You can create up to ${MAX_KNOWLEDGE_BASES} knowledge bases.`,
      });
    }
    return base;
  },
);

export const updateBase = ownerProcedure.knowledgeParity.updateBase.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const base = await updateKnowledgeBase(context.workspaceId, input);
    if (!base) throw errors.NOT_FOUND();
    return base;
  },
);

export const deleteBase = ownerProcedure.knowledgeParity.deleteBase.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const sources = await listSourcesForBases(context.workspaceId, [input.id]);
    const deleted = await deleteKnowledgeBase(context.workspaceId, input.id);
    if (!deleted) throw errors.NOT_FOUND();
    await Promise.all(
      sources.map((source) =>
        publishSourceDeleted(context.workspaceId, source.id),
      ),
    );
    await publishKnowledgeUpdated(context.workspaceId);
    return { id: input.id };
  },
);

export const getBase = ownerProcedure.knowledgeParity.getBase.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const base = await getKnowledgeBase(context.workspaceId, input.id);
    if (!base) throw errors.NOT_FOUND();
    const [sources, gapSourceIds, conflictIds] = await Promise.all([
      listSourcesForBases(context.workspaceId, [input.id]),
      listOpenGapSourceIds(context.workspaceId),
      listConflictSourceIds(context.workspaceId),
    ]);
    const gapCounts = new Map<string, number>();
    for (const id of gapSourceIds)
      gapCounts.set(id, (gapCounts.get(id) ?? 0) + 1);
    return {
      base,
      sources: sources.map((source) => ({
        ...toSource(source),
        gapCount: gapCounts.get(source.id) ?? 0,
        conflictCount: conflictIds.get(source.id) ?? 0,
      })),
    };
  },
);

export const createFaq = ownerProcedure.knowledgeParity.createFaq.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (!(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))) {
      throw errors.NOT_FOUND();
    }
    const { source } = await createSimpleSource(context.workspaceId, {
      knowledgeBaseId: input.knowledgeBaseId,
      kind: "faq",
      name: input.question.slice(0, 120),
      question: input.question,
      answer: input.answer,
      size: input.question.length + input.answer.length,
    });
    startIngest(context.workspaceId, source.id);
    return toSource(source);
  },
);

export const updateFaq = ownerProcedure.knowledgeParity.updateFaq.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const saved = await updateSimpleSource(
      context.workspaceId,
      input.id,
      "faq",
      {
        name: input.question.slice(0, 120),
        question: input.question,
        answer: input.answer,
        size: input.question.length + input.answer.length,
      },
    );
    if (!saved) throw errors.NOT_FOUND();
    startIngest(context.workspaceId, input.id);
    return toSource(saved.source);
  },
);

export const createRichText =
  ownerProcedure.knowledgeParity.createRichText.handler(
    async ({ context, input, errors }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      if (
        !(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))
      ) {
        throw errors.NOT_FOUND();
      }
      const { source } = await createSimpleSource(context.workspaceId, {
        knowledgeBaseId: input.knowledgeBaseId,
        kind: "rich_text",
        name: input.title,
        text: input.html,
        size: input.html.length,
      });
      startIngest(context.workspaceId, source.id);
      return toSource(source);
    },
  );

export const updateRichText =
  ownerProcedure.knowledgeParity.updateRichText.handler(
    async ({ context, input, errors }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      const saved = await updateSimpleSource(
        context.workspaceId,
        input.id,
        "rich_text",
        {
          name: input.title,
          text: input.html,
          size: input.html.length,
        },
      );
      if (!saved) throw errors.NOT_FOUND();
      startIngest(context.workspaceId, input.id);
      return toSource(saved.source);
    },
  );

export const createTable = ownerProcedure.knowledgeParity.createTable.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (!(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))) {
      throw errors.NOT_FOUND();
    }
    const { source } = await createSimpleSource(context.workspaceId, {
      knowledgeBaseId: input.knowledgeBaseId,
      kind: "table",
      name: input.name,
      text: input.csv,
      size: input.csv.length,
    });
    startIngest(context.workspaceId, source.id);
    return toSource(source);
  },
);

export const discoverCrawl =
  ownerProcedure.knowledgeParity.discoverCrawl.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      const urls = await requestCrawlDiscovery(
        context.workspaceId,
        input.url,
        input.mode,
        100,
      );
      return {
        urls: urls.map((item) => ({
          url: item.url,
          title: item.title ?? null,
          selected: false,
        })),
      };
    },
  );

export const trainCrawl = ownerProcedure.knowledgeParity.trainCrawl.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (!(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))) {
      throw errors.NOT_FOUND();
    }
    const sources: ReturnType<typeof toSource>[] = [];
    for (const url of input.urls) {
      const { source } = await createSimpleSource(context.workspaceId, {
        knowledgeBaseId: input.knowledgeBaseId,
        kind: "crawl",
        name: url.slice(0, 120),
        url,
        crawlRoot: input.rootUrl,
        size: 0,
      });
      sources.push(toSource(source));
    }
    sources.forEach((source) => startIngest(context.workspaceId, source.id));
    return { sources };
  },
);

export const setRefreshCadence =
  ownerProcedure.knowledgeParity.setRefreshCadence.handler(
    async ({ context, input, errors }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      const source = await setSourceRefreshCadence(
        context.workspaceId,
        input.id,
        input.cadence,
      );
      if (!source) throw errors.NOT_FOUND();
      return toSource(source);
    },
  );

export const bulkSources = ownerProcedure.knowledgeParity.bulkSources.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (
      !(await assertSourcesInBase(
        context.workspaceId,
        input.knowledgeBaseId,
        input.ids,
      ))
    ) {
      throw errors.NOT_FOUND();
    }
    if (input.action === "delete") {
      const deleted = await bulkDeleteSources(context.workspaceId, input.ids);
      await Promise.all(
        deleted.map((id) => publishSourceDeleted(context.workspaceId, id)),
      );
      startQuestions(context.workspaceId);
      return { ids: deleted };
    }
    input.ids.forEach((id) => startIngest(context.workspaceId, id));
    return { ids: input.ids };
  },
);

export const testRetrieval =
  ownerProcedure.knowledgeParity.testRetrieval.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      const sources = await listSourcesForBases(
        context.workspaceId,
        input.knowledgeBaseIds,
      );
      const result = await retrieveKnowledge(
        context.workspaceId,
        input.query,
        null,
        sources.length === 0
          ? ["00000000-0000-0000-0000-000000000000"]
          : sources.map((source) => source.id),
      );
      return {
        chunks: result.retrieved.map((hit) => ({
          sourceId: hit.sourceId,
          sourceName: hit.sourceName,
          chunkId: hit.id,
          content: hit.content,
          score: hit.score,
        })),
        hasMatch: result.retrieved.length > 0,
      };
    },
  );

export const listGaps = ownerProcedure.knowledgeParity.listGaps.handler(
  async ({ context }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const gaps = await listKnowledgeGaps(context.workspaceId);
    return gaps.map((gap) => ({
      id: gap.id,
      question: gap.question,
      status: gap.status,
      occurrences: gap.occurrences,
      createdAt: gap.createdAt,
    }));
  },
);

export const regenerateSuggestedQuestions =
  ownerProcedure.knowledgeParity.regenerateSuggestedQuestions.handler(
    async ({ context, input, errors }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      if (!(await getKnowledgeBase(context.workspaceId, input.id)))
        throw errors.NOT_FOUND();
      if (!(await requestSuggestedQuestions(context.workspaceId, input.id))) {
        throw new Error("Suggested questions could not be regenerated.");
      }
      return { accepted: true };
    },
  );

function toGapRecord(gap: {
  id: string;
  question: string;
  status: "needs_answers" | "answered" | "archived";
  occurrences: number;
  createdAt: string;
}) {
  return {
    id: gap.id,
    question: gap.question,
    status: gap.status,
    occurrences: gap.occurrences,
    createdAt: gap.createdAt,
  };
}

export const updateGap = ownerProcedure.knowledgeParity.updateGap.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const gap = await updateKnowledgeGap(
      context.workspaceId,
      input.id,
      input.status,
    );
    if (!gap) throw errors.NOT_FOUND();
    return toGapRecord(gap);
  },
);

export const editGap = ownerProcedure.knowledgeParity.editGap.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const gap = await editKnowledgeGap(
      context.workspaceId,
      input.id,
      input.question,
    );
    if (!gap) throw errors.NOT_FOUND();
    return toGapRecord(gap);
  },
);

export const connectorStatus =
  ownerProcedure.knowledgeParity.connectorStatus.handler(
    async ({ context }) => {
      assertFeature(context.workspaceFeatures, "knowledge");
      return knowledgeConnectors.connectorStatus(context.workspaceId);
    },
  );

export const importDrive = ownerProcedure.knowledgeParity.importDrive.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (!(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))) {
      throw errors.NOT_FOUND();
    }
    const connector = knowledgeConnectors.files.google_drive;
    const files = await connector.listFiles(context.workspaceId);
    const wanted = files.filter((file) => input.fileIds.includes(file.id));
    const sources: ReturnType<typeof toSource>[] = [];
    for (const file of wanted) {
      const exported = await connector.exportText(context.workspaceId, file.id);
      // The connector returns exported plain text, not a stored file object.
      // A `text` source ingests inline content; a `file` source needs a
      // storage key and would fail with "unsupported type".
      const { source } = await createSimpleSource(context.workspaceId, {
        knowledgeBaseId: input.knowledgeBaseId,
        kind: "text",
        name: exported.name,
        text: exported.text,
        // Keeping the Drive address lets a saved Drive import use auto-refresh,
        // while ordinary pasted text and uploaded files stay static.
        url: exported.sourceUrl ?? undefined,
        size: exported.text.length,
      });
      sources.push(toSource(source));
    }
    sources.forEach((source) => startIngest(context.workspaceId, source.id));
    return { sources };
  },
);

export const importSheets = ownerProcedure.knowledgeParity.importSheets.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    if (!(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))) {
      throw errors.NOT_FOUND();
    }
    const range = await knowledgeConnectors.fetchSheetRange(
      context.workspaceId,
      input.spreadsheetId,
      input.range,
    );
    const { source } = await createSimpleSource(context.workspaceId, {
      knowledgeBaseId: input.knowledgeBaseId,
      kind: "table",
      name: input.name,
      text: range.csv,
      size: range.csv.length,
    });
    startIngest(context.workspaceId, source.id);
    return toSource(source);
  },
);
