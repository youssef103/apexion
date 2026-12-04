import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import * as z from "zod";
import { ownerErrors, sourceErrors } from "../errors";
import { sourceSchema } from "../schemas/source";
import {
  bulkSourceActionSchema,
  connectorStatusSchema,
  crawlDiscoverSchema,
  crawlTrainSchema,
  createKnowledgeBaseSchema,
  discoveredUrlSchema,
  editKnowledgeGapSchema,
  knowledgeDriveImportSchema,
  faqSourceSchema,
  knowledgeBaseRecordSchema,
  knowledgeGapRecordSchema,
  retrievalTestResultSchema,
  retrievalTestSchema,
  richTextSourceSchema,
  setRefreshCadenceSchema,
  knowledgeSheetsImportSchema,
  tableSourceSchema,
  updateFaqSourceSchema,
  updateKnowledgeBaseSchema,
  updateKnowledgeGapSchema,
  updateRichTextSourceSchema,
} from "../schemas/knowledge-parity";

const id = z.object({ id: z.string().uuid() });

function route(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: `/${string}`,
  summary: string,
  tags = ["Knowledge base"],
) {
  return openapi({ method, path, summary, tags });
}

export const knowledgeParityContract = {
  listBases: oc
    .errors(ownerErrors)
    .meta(
      route(
        "GET",
        "/knowledge-bases",
        "List the workspace's named knowledge bases",
      ),
    )
    .output(z.array(knowledgeBaseRecordSchema)),
  createBase: oc
    .errors(sourceErrors)
    .meta(route("POST", "/knowledge-bases", "Create a named knowledge base"))
    .input(createKnowledgeBaseSchema)
    .output(knowledgeBaseRecordSchema),
  updateBase: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PUT",
        "/knowledge-bases/{id}",
        "Rename or describe a knowledge base",
      ),
    )
    .input(updateKnowledgeBaseSchema)
    .output(knowledgeBaseRecordSchema),
  deleteBase: oc
    .errors(sourceErrors)
    .meta(
      route(
        "DELETE",
        "/knowledge-bases/{id}",
        "Delete a knowledge base with its sources and chunks",
      ),
    )
    .input(id)
    .output(z.object({ id: z.string() })),
  getBase: oc
    .errors(sourceErrors)
    .meta(
      route(
        "GET",
        "/knowledge-bases/{id}",
        "Get one knowledge base with its sources",
      ),
    )
    .input(id)
    .output(
      z.object({
        base: knowledgeBaseRecordSchema,
        sources: z.array(sourceSchema),
      }),
    ),
  createFaq: oc
    .errors(sourceErrors)
    .meta(
      route("POST", "/knowledge-bases/faq", "Add a question and answer pair"),
    )
    .input(faqSourceSchema)
    .output(sourceSchema),
  updateFaq: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PUT",
        "/knowledge-bases/faq/{id}",
        "Edit a question and answer pair",
      ),
    )
    .input(updateFaqSourceSchema)
    .output(sourceSchema),
  createRichText: oc
    .errors(sourceErrors)
    .meta(route("POST", "/knowledge-bases/rich-text", "Add a rich text source"))
    .input(richTextSourceSchema)
    .output(sourceSchema),
  updateRichText: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PUT",
        "/knowledge-bases/rich-text/{id}",
        "Edit a rich text source",
      ),
    )
    .input(updateRichTextSourceSchema)
    .output(sourceSchema),
  createTable: oc
    .errors(sourceErrors)
    .meta(route("POST", "/knowledge-bases/tables", "Add a CSV table source"))
    .input(tableSourceSchema)
    .output(sourceSchema),
  discoverCrawl: oc
    .errors(ownerErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/crawl/discover",
        "Discover pages for a crawler source",
      ),
    )
    .input(crawlDiscoverSchema)
    .output(z.object({ urls: z.array(discoveredUrlSchema) })),
  trainCrawl: oc
    .errors(sourceErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/crawl",
        "Train the selected pages of a crawler source",
      ),
    )
    .input(crawlTrainSchema)
    .output(z.object({ sources: z.array(sourceSchema) })),
  setRefreshCadence: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PUT",
        "/knowledge-bases/sources/{id}/refresh-cadence",
        "Set a source's automatic refresh cadence",
      ),
    )
    .input(setRefreshCadenceSchema)
    .output(sourceSchema),
  bulkSources: oc
    .errors(sourceErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/sources/bulk",
        "Refresh or delete several selected sources",
      ),
    )
    .input(bulkSourceActionSchema)
    .output(z.object({ ids: z.array(z.string()) })),
  testRetrieval: oc
    .errors(ownerErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/test-retrieval",
        "Run a read-only retrieval test",
      ),
    )
    .input(retrievalTestSchema)
    .output(retrievalTestResultSchema),
  regenerateSuggestedQuestions: oc
    .errors(sourceErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/{id}/suggested-questions/regenerate",
        "Regenerate AI-suggested visitor questions from the knowledge base",
      ),
    )
    .input(z.object({ id: z.uuid() }))
    .output(z.object({ accepted: z.boolean() })),
  listGaps: oc
    .errors(ownerErrors)
    .meta(
      route(
        "GET",
        "/knowledge-bases/gaps",
        "List unanswered questions collected from agent turns",
      ),
    )
    .output(z.array(knowledgeGapRecordSchema)),
  updateGap: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PUT",
        "/knowledge-bases/gaps/{id}",
        "Mark a knowledge gap answered or archived",
      ),
    )
    .input(updateKnowledgeGapSchema)
    .output(knowledgeGapRecordSchema),
  editGap: oc
    .errors(sourceErrors)
    .meta(
      route(
        "PATCH",
        "/knowledge-bases/gaps/{id}",
        "Edit a knowledge gap question",
      ),
    )
    .input(editKnowledgeGapSchema)
    .output(knowledgeGapRecordSchema),
  connectorStatus: oc
    .errors(ownerErrors)
    .meta(
      route(
        "GET",
        "/knowledge-bases/connectors",
        "Show external import connector status",
      ),
    )
    .output(z.array(connectorStatusSchema)),
  importDrive: oc
    .errors(sourceErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/imports/drive",
        "Import files from the connected Google Drive",
      ),
    )
    .input(knowledgeDriveImportSchema)
    .output(z.object({ sources: z.array(sourceSchema) })),
  importSheets: oc
    .errors(sourceErrors)
    .meta(
      route(
        "POST",
        "/knowledge-bases/imports/sheets",
        "Import a Google Sheets range as a table source",
      ),
    )
    .input(knowledgeSheetsImportSchema)
    .output(sourceSchema),
};
