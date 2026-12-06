import "server-only";
import {
  createSocialAccount,
  createSocialPost,
  deleteConnectorCredential,
  deleteSocialAccount,
  deleteSocialPost,
  getSocialAccount,
  listConnectorCredentials,
  listSocialAccounts,
  listSocialPosts,
  patchSocialPostState,
  saveConnectorCredential,
  updateSocialPost,
} from "@systemcraft/db";
import type {
  MarketingCredential,
  MarketingSocialPost,
} from "@systemcraft/shared";
import { encryptSecret } from "@/lib/crypto/secrets";
import { NO_CREDENTIAL_MESSAGE } from "@/lib/marketing/connectors/types";
import { CREDENTIAL_KIND } from "@/lib/marketing/connectors/registry";
import {
  getSocialConnector,
  socialCapabilitiesFor,
} from "@/lib/marketing/connectors/social/registry";
import { assertFeature } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "socialPlanner";

function readableError(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : "Publishing failed.";
}

async function patchState(
  workspaceId: string,
  id: string,
  patch: Parameters<typeof patchSocialPostState>[2],
) {
  const updated = await patchSocialPostState(workspaceId, id, patch);
  if (!updated) throw new Error("This social post doesn't exist.");
  return updated;
}

async function findPost(workspaceId: string, id: string) {
  for (let page = 1; page <= 100; page++) {
    const result = await listSocialPosts(workspaceId, { page, pageSize: 100 });
    const found = result.items.find(
      (item: MarketingSocialPost) => item.id === id,
    );
    if (found) return found;
    if (page * 100 >= result.total) break;
  }
  return null;
}

const accounts = {
  list: ownerProcedure.marketing.socialPlanner.accounts.list.handler(
    ({ context }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listSocialAccounts(context.workspaceId);
    },
  ),
  connect: ownerProcedure.marketing.socialPlanner.accounts.connect.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const tokens: Record<string, string> = { accessToken: input.accessToken };
      if (input.refreshToken) tokens["refreshToken"] = input.refreshToken;
      const encrypted = encryptSecret(JSON.stringify(tokens));
      await saveConnectorCredential(context.workspaceId, {
        provider: input.platform,
        kind: CREDENTIAL_KIND.social,
        encryptedTokens: encrypted.ciphertext,
        tokenIv: encrypted.iv,
        tokenTag: encrypted.tag,
        accountLabel: input.name,
      });
      return createSocialAccount(context.workspaceId, {
        platform: input.platform,
        externalId: input.externalId,
        name: input.name,
        capabilities: socialCapabilitiesFor(input.platform),
      });
    },
  ),
  disconnect:
    ownerProcedure.marketing.socialPlanner.accounts.disconnect.handler(
      async ({ context, input }) => {
        assertFeature(context.workspaceFeatures, FLAG);
        const account = await getSocialAccount(context.workspaceId, input.id);
        if (!account) throw new Error("This social account doesn't exist.");
        const credentials = await listConnectorCredentials(context.workspaceId);
        const matching = credentials.filter(
          (credential: MarketingCredential) =>
            credential.provider === account.platform &&
            credential.kind === CREDENTIAL_KIND.social,
        );
        await Promise.all(
          matching.map((credential: MarketingCredential) =>
            deleteConnectorCredential(context.workspaceId, credential.id),
          ),
        );
        await deleteSocialAccount(context.workspaceId, input.id);
        return { success: true };
      },
    ),
};

const posts = {
  list: ownerProcedure.marketing.socialPlanner.posts.list.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return listSocialPosts(context.workspaceId, input);
    },
  ),
  create: ownerProcedure.marketing.socialPlanner.posts.create.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      return createSocialPost(context.workspaceId, input);
    },
  ),
  update: ownerProcedure.marketing.socialPlanner.posts.update.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const { id, ...patch } = input;
      const updated = await updateSocialPost(context.workspaceId, id, patch);
      if (!updated) throw new Error("This social post doesn't exist.");
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.socialPlanner.posts.remove.handler(
    ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!deleteSocialPost(context.workspaceId, input.id)) {
        throw new Error("This social post doesn't exist.");
      }
      return { success: true };
    },
  ),
  publish: ownerProcedure.marketing.socialPlanner.posts.publish.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const post = await findPost(context.workspaceId, input.id);
      if (!post) throw new Error("This social post doesn't exist.");
      const account = await getSocialAccount(
        context.workspaceId,
        post.accountId,
      );
      if (!account) throw new Error("This social account doesn't exist.");

      const connector = await getSocialConnector(
        context.workspaceId,
        account.platform,
      );
      if (connector.simulated) {
        return patchState(context.workspaceId, input.id, {
          status: "draft",
          lastError: NO_CREDENTIAL_MESSAGE,
        });
      }
      if (post.scheduledAt && !account.capabilities.supportsSchedule) {
        return patchState(context.workspaceId, input.id, {
          status: "failed",
          lastError: "This platform can't schedule posts.",
        });
      }

      try {
        const result = await connector.publishPost({
          accountId: account.externalId,
          content: post.content,
          mediaUrls: post.mediaUrls,
          scheduledAt: post.scheduledAt,
        });
        return patchState(context.workspaceId, input.id, {
          status: result.scheduled ? "scheduled" : "published",
          ...(result.scheduled
            ? {}
            : { publishedAt: new Date().toISOString() }),
          providerPostId: result.providerPostId,
          lastError: null,
        });
      } catch (error) {
        return patchState(context.workspaceId, input.id, {
          status: "failed",
          lastError: readableError(error),
        });
      }
    },
  ),
};

export { accounts, posts };
