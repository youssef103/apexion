import "server-only";
import * as crmDb from "@systemcraft/db";
import {
  CrmContactNotFoundError,
  CrmNoteNotFoundError,
  CRM_NOTE_COLORS,
  type CrmNoteColor,
} from "@systemcraft/shared";
import { dispatchWorkflowTriggers } from "@/features/workflows/dispatch";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

/**
 * The db layer validates related ids inside the write's own transaction and
 * throws its own not-found errors; this translation maps them onto the
 * shared oRPC errors.
 */
function translateRelated(error: unknown): unknown {
  if (error instanceof crmDb.NoteContactNotFoundError) {
    return new CrmContactNotFoundError();
  }
  return error;
}

/** Stored colors come from the preset inputs; anything else reads as none. */
function toNoteColor(color: string | null): CrmNoteColor | null {
  return (CRM_NOTE_COLORS as readonly string[]).includes(color ?? "")
    ? (color as CrmNoteColor)
    : null;
}

export const listContactNotes = ownerProcedure.crm.listContactNotes.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    return {
      notes: (
        await crmDb.listNotesByContact(context.workspaceId, input.contactId)
      ).map((note) => ({ ...note, color: toNoteColor(note.color) })),
    };
  },
);

export const createNote = ownerProcedure.crm.createNote.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { contactId, ...note } = input;
    try {
      const created = await crmDb.createNote(context.workspaceId, {
        ...note,
        contactIds: [contactId],
      });
      await dispatchWorkflowTriggers({
        workspaceId: context.workspaceId,
        triggerKind: "noteAdded",
        contactKey: contactId,
        data: { title: created.title },
      });
      return { ...created, color: toNoteColor(created.color) };
    } catch (error) {
      throw translateRelated(error);
    }
  },
);

export const updateNote = ownerProcedure.crm.updateNote.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    const { id, ...update } = input;
    const note = await crmDb.updateNote(context.workspaceId, id, update);
    if (!note) throw new CrmNoteNotFoundError();
    return { ...note, color: toNoteColor(note.color) };
  },
);

export const deleteNote = ownerProcedure.crm.deleteNote.handler(
  async ({ context, input }) => {
    assertFeature(context.workspaceFeatures, "contacts");
    // Idempotent: an already-deleted note still succeeds.
    await crmDb.deleteNote(context.workspaceId, input.id);
    return { success: true as const };
  },
);
