import { error, oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { ownerErrors } from "../errors";
import {
  createCustomValueFolderSchema,
  customValueFolderSchema,
  customValueIdSchema,
  customValueSchema,
  listCustomValuesResultSchema,
  saveCustomValueSchema,
  updateCustomValueFolderSchema,
  updateCustomValueSchema,
} from "../schemas/custom-values";

export const CustomValueNotFoundError = error("NOT_FOUND", {
  message: "That custom value or folder doesn't exist.",
});
export const CustomValueExistsError = error("CUSTOM_VALUE_EXISTS", {
  message: "A custom value with that key already exists.",
});
export const CustomValueFolderExistsError = error(
  "CUSTOM_VALUE_FOLDER_EXISTS",
  {
    message: "A folder with that name already exists.",
  },
);

const errors = {
  ...ownerErrors,
  [CustomValueNotFoundError.code]: CustomValueNotFoundError,
  [CustomValueExistsError.code]: CustomValueExistsError,
  [CustomValueFolderExistsError.code]: CustomValueFolderExistsError,
};

/** Owner operations for the workspace's custom values and their folders. */
export const customValuesContract = {
  list: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/settings/custom-values",
        summary: "List the workspace's custom values and folders",
        tags: ["Custom values"],
      }),
    )
    .output(listCustomValuesResultSchema),
  create: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/settings/custom-values",
        summary: "Create a custom value",
        tags: ["Custom values"],
      }),
    )
    .input(saveCustomValueSchema)
    .output(customValueSchema),
  update: oc
    .errors(errors)
    .meta(
      openapi({
        method: "PUT",
        path: "/settings/custom-values/{id}",
        summary: "Update a custom value",
        tags: ["Custom values"],
      }),
    )
    .input(updateCustomValueSchema)
    .output(customValueSchema),
  delete: oc
    .errors(errors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/settings/custom-values/{id}",
        summary: "Delete a custom value",
        tags: ["Custom values"],
      }),
    )
    .input(customValueIdSchema)
    .output(customValueIdSchema),
  createFolder: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/settings/custom-values/folders",
        summary: "Create a custom value folder",
        tags: ["Custom values"],
      }),
    )
    .input(createCustomValueFolderSchema)
    .output(customValueFolderSchema),
  renameFolder: oc
    .errors(errors)
    .meta(
      openapi({
        method: "PUT",
        path: "/settings/custom-values/folders/{id}",
        summary: "Rename a custom value folder",
        tags: ["Custom values"],
      }),
    )
    .input(updateCustomValueFolderSchema)
    .output(customValueFolderSchema),
  deleteFolder: oc
    .errors(errors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/settings/custom-values/folders/{id}",
        summary: "Delete a custom value folder",
        description: "Values in the folder stay, without a folder.",
        tags: ["Custom values"],
      }),
    )
    .input(customValueIdSchema)
    .output(customValueIdSchema),
};
