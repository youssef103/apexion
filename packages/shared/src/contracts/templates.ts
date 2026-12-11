import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { ownerErrors } from "../errors";
import {
  getTemplateSchema,
  listTemplatesSchema,
  templateResultSchema,
  templateSummarySchema,
} from "../templates";

const tags = ["Templates"];

/** Predefined templates, read at runtime from JSON files (never bundled). */
export const templatesContract = {
  templates: {
    list: oc
      .errors(ownerErrors)
      .meta(openapi({ method: "GET", path: "/templates", summary: "List predefined templates", tags }))
      .input(listTemplatesSchema)
      .output(z.array(templateSummarySchema)),
    get: oc
      .errors(ownerErrors)
      .meta(openapi({ method: "GET", path: "/templates/{area}/{id}", summary: "Get one predefined template with fresh ids", tags }))
      .input(getTemplateSchema)
      .output(templateResultSchema),
  },
};
