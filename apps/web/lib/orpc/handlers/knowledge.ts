import "server-only";
import {
  createLinkSource,
  createTextSource,
  deleteAbandonedUpload,
  deleteSource as deleteSourceRecord,
  ensureDefaultKnowledgeBase,
  getKnowledgeBase,
  getKnowledgeSettings,
  getSource as getSourceRecord,
  getSuggestedQuestions,
  hasKnowledge,
  listSourceChunks,
  listSources,
  markSourceFailed,
  prepareLinkRefresh,
  setBaseSuggestedQuestions,
  type KnowledgeSettingsRecord,
  updateKnowledgeSettings,
  updateTextSource,
  upsertFileSource,
} from "@systemcraft/db";
import {
  KNOWLEDGE_FILE_TYPES,
  KNOWLEDGE_MAX_FILE_BYTES_DEFAULT,
  notificationKeys,
  SOURCE_FILE_TYPES,
  sourceFileExtension,
  sourceNameFromUrl,
  sourceStorageKey,
  type KnowledgeFileType,
  type KnowledgeSettings,
} from "@systemcraft/shared";
import { after } from "next/server";
import {
  requestLinkIngest,
  requestSuggestedQuestions,
  requestTextIngest,
} from "@/lib/functions/client";
import { publishSourceDeleted, publishSourceUpdated, toSource } from "@/features/knowledge/server";
import { deleteUploadQuietly, presignUpload } from "@/platform/storage/uploads";
import { assertFeature } from "../feature-guard";
import { notifyWorkspace } from "./notifications";
import { ownerProcedure } from "../procedures";

const INGEST_START_FAILED =
  "We couldn't start processing this source. Try saving it again.";

/** What a workspace uses before its own settings were ever saved. */
const DEFAULT_SETTINGS: KnowledgeSettings = {
  maxFileBytes: KNOWLEDGE_MAX_FILE_BYTES_DEFAULT,
  enabledTypes: [...KNOWLEDGE_FILE_TYPES],
};

/** Drops types the schema no longer knows, so unknown stored values can't break reads. */
function toSettings(settings: KnowledgeSettingsRecord): KnowledgeSettings {
  return {
    maxFileBytes: settings.maxFileBytes,
    enabledTypes: settings.enabledTypes.filter((type) =>
      (KNOWLEDGE_FILE_TYPES as readonly string[]).includes(type),
    ) as KnowledgeFileType[],
  };
}

/** Runs after the response, so the owner never waits on the ingest function. */
function ingestAfterResponse(
  workspaceId: string,
  sourceId: string,
  revision: number,
  request: (workspaceId: string, sourceId: string) => Promise<boolean>,
): void {
  after(async () => {
    if (await request(workspaceId, sourceId)) return;
    const failed = await markSourceFailed(
      workspaceId,
      sourceId,
      revision,
      INGEST_START_FAILED,
    );
    if (failed) {
      await publishSourceUpdated(workspaceId, toSource(failed));
      await notifyWorkspace(workspaceId, {
        type: "source_failed",
        ...notificationKeys("source_failed"),
        params: {
          sourceId,
          name: failed.name,
          reason: failed.error ?? "",
        },
        entityType: "source",
        entityId: sourceId,
      });
    }
  });
}

export const get = ownerProcedure.knowledge.get.handler(async ({ context }) => {
  assertFeature(context.workspaceFeatures, "knowledge");
  const [sources, suggestedQuestions, knowledge, settings] = await Promise.all([
    listSources(context.workspaceId),
    getSuggestedQuestions(context.workspaceId),
    hasKnowledge(context.workspaceId),
    getKnowledgeSettings(context.workspaceId),
  ]);
  return {
    sources: sources.map(toSource),
    suggestedQuestions,
    hasKnowledge: knowledge,
    settings: settings ? toSettings(settings) : DEFAULT_SETTINGS,
  };
});

export const updateSettings = ownerProcedure.knowledge.updateSettings.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const settings = await updateKnowledgeSettings(context.workspaceId, {
      maxFileBytes: input.maxFileBytes,
      enabledTypes: input.enabledTypes,
    });
    if (!settings) {
      // The owner procedure just resolved the workspace, so this is a
      // deleted-mid-request race; there is nothing to update anymore.
      throw new RangeError("Workspace disappeared while saving settings");
    }
    return toSettings(settings);
  },
);

export const getSource = ownerProcedure.knowledge.getSource.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const record = await getSourceRecord(context.workspaceId, input.id);
    if (!record) {
      throw errors.NOT_FOUND();
    }
    return { ...toSource(record), text: record.text };
  },
);

export const createUpload = ownerProcedure.knowledge.createUpload.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const extension = sourceFileExtension(input.name);
    if (!extension) {
      throw new Error(`Validated file name ${input.name} has no extension`);
    }
    const settings =
      (await getKnowledgeSettings(context.workspaceId)) ?? DEFAULT_SETTINGS;
    if (!(settings.enabledTypes as readonly string[]).includes(extension)) {
      throw errors.SOURCE_TYPE_DISABLED({ data: { type: extension } });
    }
    if (input.size > settings.maxFileBytes) {
      throw errors.SOURCE_TOO_LARGE({
        data: { maxBytes: settings.maxFileBytes },
      });
    }
    const mimeType = SOURCE_FILE_TYPES[extension];
    const base = await ensureDefaultKnowledgeBase(context.workspaceId);
    const baseId = input.knowledgeBaseId ?? base.id;
    if (
      input.knowledgeBaseId &&
      !(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))
    ) {
      throw errors.NOT_FOUND();
    }
    const { source, replaced } = await upsertFileSource(context.workspaceId, {
      name: input.name,
      size: input.size,
      mimeType,
      knowledgeBaseId: baseId,
      storageKeyFor: (id) =>
        sourceStorageKey(context.workspaceId, id, extension),
    });
    if (!source.storageKey) {
      throw new Error(`File source ${source.id} has no storage key`);
    }
    const upload = await presignUpload(source.storageKey, mimeType, input.size);
    const mapped = toSource(source);
    await publishSourceUpdated(context.workspaceId, mapped);
    return { source: mapped, ...upload, replaced };
  },
);

export const createLink = ownerProcedure.knowledge.createLink.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const base = await ensureDefaultKnowledgeBase(context.workspaceId);
    if (
      input.knowledgeBaseId &&
      !(await getKnowledgeBase(context.workspaceId, input.knowledgeBaseId))
    ) {
      throw errors.NOT_FOUND();
    }
    const save = await createLinkSource(context.workspaceId, {
      name: sourceNameFromUrl(input.url),
      url: input.url,
      knowledgeBaseId: input.knowledgeBaseId ?? base.id,
    });
    const source = toSource(save.source);
    await publishSourceUpdated(context.workspaceId, source);
    ingestAfterResponse(
      context.workspaceId,
      source.id,
      save.revision,
      requestLinkIngest,
    );
    return source;
  },
);

export const refreshLink = ownerProcedure.knowledge.refreshLink.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const prepared = await prepareLinkRefresh(context.workspaceId, input.id);
    if (!prepared) {
      throw errors.NOT_FOUND();
    }
    const source = toSource(prepared.source);
    await publishSourceUpdated(context.workspaceId, source);
    ingestAfterResponse(
      context.workspaceId,
      source.id,
      prepared.revision,
      requestLinkIngest,
    );
    return source;
  },
);

export const createText = ownerProcedure.knowledge.createText.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const save = await createTextSource(context.workspaceId, input);
    const source = toSource(save.source);
    await publishSourceUpdated(context.workspaceId, source);
    ingestAfterResponse(
      context.workspaceId,
      save.source.id,
      save.revision,
      requestTextIngest,
    );
    return source;
  },
);

export const updateText = ownerProcedure.knowledge.updateText.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const save = await updateTextSource(context.workspaceId, input.id, {
      title: input.title,
      text: input.text,
    });
    if (!save) {
      throw errors.NOT_FOUND();
    }
    const source = toSource(save.source);
    await publishSourceUpdated(context.workspaceId, source);
    ingestAfterResponse(
      context.workspaceId,
      save.source.id,
      save.revision,
      requestTextIngest,
    );
    return source;
  },
);

export const deleteSource = ownerProcedure.knowledge.deleteSource.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const deleted = await deleteSourceRecord(context.workspaceId, input.id);
    if (!deleted) {
      throw errors.NOT_FOUND();
    }
    if (deleted.storageKey) {
      await deleteUploadQuietly(deleted.storageKey);
    }
    if (deleted.knowledgeBaseId) {
      await setBaseSuggestedQuestions(
        context.workspaceId,
        deleted.knowledgeBaseId,
        [],
      );
    }
    await publishSourceDeleted(context.workspaceId, deleted.id);
    after(() => requestSuggestedQuestions(context.workspaceId));
    return { id: deleted.id };
  },
);

export const abandonUpload = ownerProcedure.knowledge.abandonUpload.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const deleted = await deleteAbandonedUpload(
      context.workspaceId,
      input.id,
      input.updatedAt,
    );
    if (!deleted) {
      return { deleted: false };
    }
    if (deleted.storageKey) {
      await deleteUploadQuietly(deleted.storageKey);
    }
    await publishSourceDeleted(context.workspaceId, input.id);
    return { deleted: true };
  },
);

export const listChunks = ownerProcedure.knowledge.listChunks.handler(
  async ({ context, input, errors }) => {
    assertFeature(context.workspaceFeatures, "knowledge");
    const source = await getSourceRecord(context.workspaceId, input.id);
    if (!source) {
      throw errors.NOT_FOUND();
    }
    return {
      chunks: await listSourceChunks(context.workspaceId, input.id),
    };
  },
);
