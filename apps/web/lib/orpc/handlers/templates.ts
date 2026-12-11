import "server-only";
import { ORPCError } from "@orpc/server";
import { getTemplate, listTemplates } from "@/lib/templates/catalog";
import { ownerProcedure } from "../procedures";

export const list = ownerProcedure.templates.list.handler(({ input }) =>
  listTemplates(input.area),
);

export const get = ownerProcedure.templates.get.handler(({ input }) => {
  const found = getTemplate(input.area, input.id);
  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "That template isn't available." });
  }
  return found;
});
