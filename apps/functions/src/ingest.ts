import {
  claimSourceIngest,
  completeSourceIngest,
  failSourceIngest,
  getKnowledgeSettings,
  setBaseSuggestedQuestions,
  type IngestClaim,
  type KnowledgeSettingsRecord,
} from "@systemcraft/db";
import { notificationKeys, parseSourceStorageKey } from "@systemcraft/shared";
import { embedPassages } from "./ai";
import { chunkText } from "./chunk";
import { FetchUrlError, fetchUrl } from "./fetch-url";
import { errorMessage, logError, logInfo } from "./log";
import { decodeHtml, EmptyPageError, extractPageText } from "./html-text";
import { csvToChunks, encodeFaqText, htmlToPlainText } from "./knowledge-extra";
import {
  documentExtensionForContentType,
  INGEST_REASONS,
  IngestError,
  normalizeWhitespace,
  parseFile,
  tooLargeReason,
  typeDisabledReason,
} from "./parse";
import { notifyWorkspace } from "./notifications";
import { publishSourceUpdated } from "./realtime";
import { downloadUpload } from "./storage";
import { regenerateSuggestedQuestions } from "./suggested-questions";

type Content = { text: string; etag: string | null; size?: number };

async function requireKnowledgeSettings(
  workspaceId: string,
): Promise<KnowledgeSettingsRecord> {
  const settings = await getKnowledgeSettings(workspaceId);
  if (!settings) throw new IngestError(INGEST_REASONS.generic);
  return settings;
}

/** Re-throws a fetch failure with ingest's readable error, preserving unknowns. */
function rethrowFetchError(
  error: unknown,
  settings: KnowledgeSettingsRecord,
): never {
  if (error instanceof FetchUrlError) {
    throw error.code === "too_large"
      ? new IngestError(tooLargeReason(settings.maxFileBytes, "file or page"))
      : new IngestError(error.message);
  }
  throw error;
}

async function loadLinkContent(
  url: string,
  settings: KnowledgeSettingsRecord,
): Promise<Content> {
  let fetched: Awaited<ReturnType<typeof fetchUrl>>;
  try {
    fetched = await fetchUrl(url, { maxBytes: settings.maxFileBytes });
  } catch (error) {
    rethrowFetchError(error, settings);
  }
  const extension = documentExtensionForContentType(fetched.contentType);
  if (extension) {
    if (!settings.enabledTypes.includes(extension)) {
      throw new IngestError(typeDisabledReason(extension));
    }
    return {
      text: await parseFile(extension, fetched.bytes),
      etag: null,
      size: fetched.bytes.byteLength,
    };
  }
  const type = fetched.contentType?.split(";")[0]?.trim().toLowerCase();
  if (type === "text/html" || type === "application/xhtml+xml") {
    try {
      return {
        text: extractPageText(decodeHtml(fetched.bytes, fetched.contentType)),
        etag: null,
        size: fetched.bytes.byteLength,
      };
    } catch (error) {
      if (error instanceof EmptyPageError) {
        throw new IngestError(INGEST_REASONS.noPageText);
      }
      throw error;
    }
  }
  throw new IngestError(INGEST_REASONS.unsupportedLink);
}

async function loadContent(
  claim: IngestClaim,
  workspaceId: string,
): Promise<Content> {
  switch (claim.kind) {
    case "faq": {
      const question = normalizeWhitespace(claim.question ?? "");
      const answer = normalizeWhitespace(claim.answer ?? "");
      if (!question || !answer) throw new IngestError(INGEST_REASONS.noText);
      return { text: encodeFaqText(question, answer), etag: null };
    }
    case "rich_text": {
      const text = htmlToPlainText(claim.text ?? "");
      if (!text) throw new IngestError(INGEST_REASONS.noText);
      return { text, etag: null };
    }
    case "table": {
      const chunks = csvToChunks(claim.text ?? "");
      if (chunks.length === 0) throw new IngestError(INGEST_REASONS.noText);
      // Tables provide their own chunk boundaries; the pipeline below uses
      // these instead of splitting the text again.
      return {
        text: chunks.map((chunk) => chunk.content).join("\n\n---\n\n"),
        etag: null,
      };
    }
    case "crawl": {
      // A crawl source stores the page URL, not its content. Fetch it through
      // fetchUrl so every hop gets the same SSRF checks as link sources.
      if (!claim.url) throw new IngestError(INGEST_REASONS.unsupportedType);
      const crawlSettings = await requireKnowledgeSettings(workspaceId);
      let fetched: Awaited<ReturnType<typeof fetchUrl>>;
      try {
        fetched = await fetchUrl(claim.url, {
          maxBytes: crawlSettings.maxFileBytes,
        });
      } catch (error) {
        rethrowFetchError(error, crawlSettings);
      }
      const text = htmlToPlainText(
        decodeHtml(fetched.bytes, fetched.contentType),
      );
      if (!text) throw new IngestError(INGEST_REASONS.noPageText);
      return { text, etag: null };
    }
    case "text": {
      const text = normalizeWhitespace(claim.text ?? "");
      if (!text) throw new IngestError(INGEST_REASONS.noText);
      return { text, etag: null };
    }
    case "file": {
      const settings = await requireKnowledgeSettings(workspaceId);
      const parsed = claim.storageKey
        ? parseSourceStorageKey(claim.storageKey)
        : null;
      if (!claim.storageKey || !parsed) {
        throw new IngestError(INGEST_REASONS.unsupportedType);
      }
      if (!settings.enabledTypes.includes(parsed.extension)) {
        throw new IngestError(typeDisabledReason(parsed.extension));
      }
      const download = await downloadUpload(
        claim.storageKey,
        settings.maxFileBytes,
      );
      switch (download.kind) {
        case "missing":
          throw new IngestError(INGEST_REASONS.missingFile);
        case "too_large":
          throw new IngestError(tooLargeReason(settings.maxFileBytes, "file"));
        case "ok":
          return {
            text: await parseFile(parsed.extension, download.bytes),
            etag: download.etag,
            size: download.bytes.byteLength,
          };
        default: {
          const unreachable: never = download;
          throw new Error(`Unknown download result ${String(unreachable)}`);
        }
      }
    }
    case "link": {
      const settings = await requireKnowledgeSettings(workspaceId);
      if (!claim.url) throw new IngestError(INGEST_REASONS.noLinkUrl);
      return await loadLinkContent(claim.url, settings);
    }
    default: {
      const unreachable: never = claim.kind;
      throw new Error(`Unknown source kind ${String(unreachable)}`);
    }
  }
}

/**
 * Parses, chunks and embeds the source's current content, then swaps it in.
 * Safe to run twice or concurrently: only the run that claimed last writes.
 */
export async function ingestSource(
  workspaceId: string,
  sourceId: string,
): Promise<void> {
  const claim = await claimSourceIngest(workspaceId, sourceId);
  if (!claim) {
    logInfo("ingest.gone", { workspaceId, sourceId });
    return;
  }
  if (claim.source.knowledgeBaseId) {
    await setBaseSuggestedQuestions(
      workspaceId,
      claim.source.knowledgeBaseId,
      [],
    );
  }
  await publishSourceUpdated(workspaceId, claim.source);
  const started = Date.now();

  try {
    const { text, etag, size } = await loadContent(claim, workspaceId);
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new IngestError(INGEST_REASONS.noText);

    let embeddings: number[][];
    try {
      embeddings = await embedPassages(chunks.map((chunk) => chunk.content));
    } catch (error) {
      logError(
        "ingest.embed",
        { workspaceId, sourceId, revision: claim.revision },
        error,
      );
      throw new IngestError(INGEST_REASONS.embedding);
    }

    const completed = await completeSourceIngest(
      workspaceId,
      sourceId,
      claim.revision,
      {
        chunks: chunks.map((chunk, i) => ({
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          embedding: embeddings[i] ?? [],
        })),
        etag,
        ...(size === undefined ? {} : { size }),
      },
    );
    if (!completed) {
      logInfo("ingest.stale", {
        workspaceId,
        sourceId,
        revision: claim.revision,
      });
      return;
    }
    logInfo("ingest.ready", {
      workspaceId,
      sourceId,
      revision: claim.revision,
      chunks: chunks.length,
      chars: text.length,
      ms: Date.now() - started,
    });
    await publishSourceUpdated(workspaceId, completed);
  } catch (error) {
    const reason =
      error instanceof IngestError ? error.reason : INGEST_REASONS.generic;
    if (!(error instanceof IngestError)) {
      logError(
        "ingest",
        { workspaceId, sourceId, revision: claim.revision },
        error,
      );
    }
    const failed = await failSourceIngest(
      workspaceId,
      sourceId,
      claim.revision,
      reason,
    );
    if (!failed) {
      logInfo("ingest.stale", {
        workspaceId,
        sourceId,
        revision: claim.revision,
      });
      return;
    }
    logInfo("ingest.failed", {
      workspaceId,
      sourceId,
      revision: claim.revision,
      reason: errorMessage(error),
    });
    await publishSourceUpdated(workspaceId, failed);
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

  await regenerateSuggestedQuestions(workspaceId);
}
