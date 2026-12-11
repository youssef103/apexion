import "server-only";
import {
  claimSocialPostForManualPublish,
  createSocialAccount,
  createSocialPost,
  deleteConnectorCredential,
  deleteSocialAccount,
  deleteSocialPost,
  getSocialAccount,
  getSocialPostById,
  listConnectorCredentials,
  listSocialAccounts,
  listSocialPosts,
  saveConnectorCredential,
  updateSocialPost,
} from "@systemcraft/db";
import type { MarketingCredential } from "@systemcraft/shared";
import { encryptSecret } from "@/lib/crypto/secrets";
import { CREDENTIAL_KIND } from "@/lib/marketing/connectors/registry";
import {
  socialCapabilitiesFor,
} from "@/lib/marketing/connectors/social/registry";
import { runClaimedPost } from "@/lib/marketing/social/runtime";
import {
  assertPostFits,
  analytics,
  categories,
  invites,
  oauth,
  postsExtra,
  providers,
  rss,
} from "./social-extra";
import { assertFeature, assertLocationFeature, assertSocialIntegration, socialIntegrationEnabled } from "@/lib/orpc/feature-guard";
import { ownerProcedure } from "@/lib/orpc/procedures";

const FLAG = "socialPlanner";

async function findPost(workspaceId: string, id: string) {
  return getSocialPostById(workspaceId, id);
}

const accounts = {
  list: ownerProcedure.marketing.socialPlanner.accounts.list.handler(
    async ({ context }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const accounts = await listSocialAccounts(context.workspaceId);
      return accounts.filter((account) => socialIntegrationEnabled(context.workspaceFeatures, account.platform));
    },
  ),
  connect: ownerProcedure.marketing.socialPlanner.accounts.connect.handler(
    async ({ context, input }) => {
      assertSocialIntegration(context.workspaceFeatures, input.platform);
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
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      const account = await getSocialAccount(context.workspaceId, input.accountId);
      if (!account) throw new Error("This social account doesn't exist.");
      assertSocialIntegration(context.workspaceFeatures, account.platform);
      assertPostFits(account.platform, input.content, input.mediaUrls);
      if (input.status === "scheduled" && !input.scheduledAt) {
        throw new Error("Pick a time to schedule this post.");
      }
      return createSocialPost(context.workspaceId, input);
    },
  ),
  update: ownerProcedure.marketing.socialPlanner.posts.update.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (input.recurrenceRule) assertLocationFeature(context.workspaceFeatures, "socialRecurring");
      const { id, ...patch } = input;
      const existing = await findPost(context.workspaceId, id);
      if (!existing) throw new Error("This social post doesn't exist.");
      // Validate against the network the post will end up on, with the content it will end up with.
      const account = await getSocialAccount(context.workspaceId, patch.accountId ?? existing.accountId);
      if (!account) throw new Error("This social account doesn't exist.");
      assertSocialIntegration(context.workspaceFeatures, account.platform);
      assertPostFits(account.platform, patch.content ?? existing.content, patch.mediaUrls ?? existing.mediaUrls);
      const updated = await updateSocialPost(context.workspaceId, id, {
        ...patch,
        // Removing the category takes the post out of the queue.
        ...(patch.categoryId === null ? { queued: false } : {}),
      });
      if (!updated) throw new Error("This social post doesn't exist.");
      return updated;
    },
  ),
  remove: ownerProcedure.marketing.socialPlanner.posts.remove.handler(
    async ({ context, input }) => {
      assertFeature(context.workspaceFeatures, FLAG);
      if (!(await deleteSocialPost(context.workspaceId, input.id))) {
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
      const account = await getSocialAccount(context.workspaceId, post.accountId);
      if (!account) throw new Error("This social account doesn't exist.");
      assertSocialIntegration(context.workspaceFeatures, account.platform);
      if (post.status === "publishing" || post.status === "published") {
        return post;
      }
      if (post.approvalState === "pending" || post.approvalState === "rejected") {
        throw new Error("This post needs approval before it can be published.");
      }
      // Same path the scheduler uses, so manual and scheduled publishing can't diverge.
      const claimToken = await claimSocialPostForManualPublish(context.workspaceId, input.id);
      if (claimToken) await runClaimedPost(context.workspaceId, input.id, claimToken);
      const after = await findPost(context.workspaceId, input.id);
      if (!after) throw new Error("This social post doesn't exist.");
      return after;
    },
  ),
};

const postsAll = { ...posts, ...postsExtra };

export {
  accounts,
  analytics,
  categories,
  invites,
  oauth,
  postsAll as posts,
  providers,
  rss,
};
