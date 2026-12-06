import "server-only";
import {
  createSnippet,
  createSnippetFolder,
  deleteSnippet,
  getSnippet,
  listSnippetFolders,
  listSnippets,
  updateSnippet,
} from "@systemcraft/db";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "snippets";

function assertEmailSubject(input: {
  type?: "text" | "email";
  subject?: string | null;
}): void {
  if (input.type === "email" && !input.subject?.trim()) {
    throw new Error("Add a subject for email snippets.");
  }
}

export const list = ownerProcedure.marketing.snippets.list.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listSnippets(context.workspaceId, input);
  },
);

export const create = ownerProcedure.marketing.snippets.create.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    assertEmailSubject(input);
    return createSnippet(context.workspaceId, input);
  },
);

export const update = ownerProcedure.marketing.snippets.update.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    const { id, ...patch } = input;
    const current = await getSnippet(context.workspaceId, id);
    if (!current) throw new Error("This snippet doesn't exist.");
    assertEmailSubject({
      type: patch.type ?? current.type,
      subject: patch.subject !== undefined ? patch.subject : current.subject,
    });
    const updated = await updateSnippet(context.workspaceId, id, patch);
    if (!updated) throw new Error("This snippet doesn't exist.");
    return updated;
  },
);

export const remove = ownerProcedure.marketing.snippets.remove.handler(
  ({ context, input }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    if (!deleteSnippet(context.workspaceId, input.id)) {
      throw new Error("This snippet doesn't exist.");
    }
    return { success: true };
  },
);

export const folders = ownerProcedure.marketing.snippets.folders.handler(
  ({ context }) => {
    assertFeature(context.workspaceFeatures, FLAG);
    return listSnippetFolders(context.workspaceId);
  },
);

export const createFolder =
  ownerProcedure.marketing.snippets.createFolder.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createSnippetFolder(context.workspaceId, input);
    },
  );
