import { error, oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { ownerErrors } from "../errors";
import {
  apiScopeSchema,
  createPrivateIntegrationResultSchema,
  createPrivateIntegrationSchema,
  privateIntegrationIdSchema,
  privateIntegrationSchema,
} from "../schemas/private-integrations";

export const PrivateIntegrationNotFoundError = error("NOT_FOUND", {
  message: "This private integration doesn't exist.",
});

const privateIntegrationErrors = {
  ...ownerErrors,
  [PrivateIntegrationNotFoundError.code]: PrivateIntegrationNotFoundError,
};

const tag = "Private integrations";

/** Owner-created API integrations. Workspace identity comes from context. */
export const privateIntegrationsContract = {
  scopes: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/private-integrations/scopes",
        summary: "List the scopes a private integration can be granted",
        tags: [tag],
      }),
    )
    .output(z.array(apiScopeSchema)),
  list: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "GET",
        path: "/private-integrations",
        summary: "List the workspace's private integrations",
        description:
          "Never returns token material, only a token hash is stored.",
        tags: [tag],
      }),
    )
    .output(z.array(privateIntegrationSchema)),
  create: oc
    .errors(ownerErrors)
    .meta(
      openapi({
        method: "POST",
        path: "/private-integrations",
        summary: "Create a private integration and issue its API token",
        description:
          "The plaintext token is returned only in this response; store it now.",
        tags: [tag],
      }),
    )
    .input(createPrivateIntegrationSchema)
    .output(createPrivateIntegrationResultSchema),
  revoke: oc
    .errors(privateIntegrationErrors)
    .meta(
      openapi({
        method: "DELETE",
        path: "/private-integrations/{id}",
        summary: "Revoke a private integration",
        description:
          "Deletes the row, so its token can never authenticate again.",
        tags: [tag],
      }),
    )
    .input(privateIntegrationIdSchema)
    .output(z.object({ ok: z.literal(true) })),
};
