import "server-only";
import * as db from "@systemcraft/db";
import {
  CustomValueExistsError,
  CustomValueFolderExistsError,
  CustomValueNotFoundError,
} from "@systemcraft/shared";
import { managerProcedure, ownerProcedure } from "../procedures";

function actorOf(member: { id: string; name: string }) {
  return { id: member.id, name: member.name };
}

/** Translates the db layer's duplicate/not-found errors onto the contract's. */
function translate(error: unknown): unknown {
  if (error instanceof db.CustomValueExistsError) {
    return new CustomValueExistsError();
  }
  if (error instanceof db.CustomValueFolderExistsError) {
    return new CustomValueFolderExistsError();
  }
  if (error instanceof db.CustomValueFolderNotFoundError) {
    return new CustomValueNotFoundError();
  }
  return error;
}

function toValue(value: db.CustomValueRecord) {
  return {
    id: value.id,
    folderId: value.folderId,
    folderName: value.folderName,
    name: value.name,
    key: value.key,
    value: value.value,
  };
}

function toFolder(folder: db.CustomValueFolderRecord) {
  return { id: folder.id, name: folder.name };
}

export const list = ownerProcedure.customValues.list.handler(
  async ({ context }) => {
    const [values, folders] = await Promise.all([
      db.listCustomValues(context.workspaceId),
      db.listCustomValueFolders(context.workspaceId),
    ]);
    return {
      values: values.map(toValue),
      folders: folders.map(toFolder),
    };
  },
);

export const create = managerProcedure.customValues.create.handler(
  async ({ context, input }) => {
    try {
      return toValue(
        await db.createCustomValue(
          context.workspaceId,
          input,
          actorOf(context.member),
        ),
      );
    } catch (error) {
      throw translate(error);
    }
  },
);

export const update = managerProcedure.customValues.update.handler(
  async ({ context, input }) => {
    const { id, ...save } = input;
    try {
      const value = await db.updateCustomValue(
        context.workspaceId,
        id,
        save,
        actorOf(context.member),
      );
      if (!value) throw new CustomValueNotFoundError();
      return toValue(value);
    } catch (error) {
      throw translate(error);
    }
  },
);

export const remove = managerProcedure.customValues.delete.handler(
  async ({ context, input }) => {
    const deleted = await db.deleteCustomValue(
      context.workspaceId,
      input.id,
      actorOf(context.member),
    );
    if (!deleted) throw new CustomValueNotFoundError();
    return { id: input.id };
  },
);

export const createFolder = managerProcedure.customValues.createFolder.handler(
  async ({ context, input }) => {
    try {
      return toFolder(
        await db.createCustomValueFolder(
          context.workspaceId,
          input.name,
          actorOf(context.member),
        ),
      );
    } catch (error) {
      throw translate(error);
    }
  },
);

export const renameFolder = managerProcedure.customValues.renameFolder.handler(
  async ({ context, input }) => {
    try {
      const folder = await db.renameCustomValueFolder(
        context.workspaceId,
        input.id,
        input.name,
        actorOf(context.member),
      );
      if (!folder) throw new CustomValueNotFoundError();
      return toFolder(folder);
    } catch (error) {
      throw translate(error);
    }
  },
);

export const deleteFolder = managerProcedure.customValues.deleteFolder.handler(
  async ({ context, input }) => {
    const deleted = await db.deleteCustomValueFolder(
      context.workspaceId,
      input.id,
      actorOf(context.member),
    );
    if (!deleted) throw new CustomValueNotFoundError();
    return { id: input.id };
  },
);
