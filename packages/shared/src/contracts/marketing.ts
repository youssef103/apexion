import { oc } from "@orpc/contract";
import { openapi } from "@orpc/openapi";
import { z } from "zod";
import { featureDisabledErrors } from "../errors";
import {
  brandBoardTokensSchema,
  connectAdAccountSchema,
  connectSocialAccountSchema,
  createMarketingAdCampaignSchema,
  createMarketingBrandBoardSchema,
  createMarketingCountdownTimerSchema,
  createMarketingEmailCampaignSchema,
  createMarketingEmailTemplateSchema,
  createMarketingSnippetFolderSchema,
  createMarketingSnippetSchema,
  createMarketingSocialPostSchema,
  createMarketingTriggerLinkSchema,
  marketingAdAccountSchema,
  marketingAdCampaignSchema,
  marketingBrandBoardSchema,
  marketingCountdownTimerSchema,
  marketingCredentialSchema,
  marketingEmailCampaignSchema,
  marketingEmailProviderSchema,
  marketingEmailTemplateSchema,
  marketingListInputSchema,
  marketingPageResultSchema,
  marketingSnippetFolderSchema,
  marketingSnippetSchema,
  marketingSocialAccountSchema,
  marketingSocialPostSchema,
  marketingTriggerLinkSchema,
  sendMarketingEmailSchema,
  updateMarketingAdCampaignSchema,
  updateMarketingBrandBoardSchema,
  updateMarketingCountdownTimerSchema,
  updateMarketingEmailCampaignSchema,
  updateMarketingEmailTemplateSchema,
  updateMarketingSnippetSchema,
  updateMarketingSocialPostSchema,
  updateMarketingTriggerLinkSchema,
} from "../schemas/marketing";
import {
  marketingTestEmailResultSchema,
  sendMarketingTestEmailSchema,
} from "../schemas/marketing-test-send";

const tag = "Marketing";
const errors = featureDisabledErrors;
const id = z.object({ id: z.uuid() });

/** A small factory for the repeated list/create/update/remove quartet. */
function crud<
  TCreate extends z.ZodType,
  TUpdate extends z.ZodType,
  TOut extends z.ZodType,
>(opts: {
  path: `/${string}`;
  title: string;
  create: TCreate;
  update: TUpdate;
  output: TOut;
}) {
  const meta = (
    method: "GET" | "POST" | "PUT" | "DELETE",
    suffix: string,
    summary: string,
  ) =>
    openapi({
      method,
      path: `${opts.path}${suffix}`,
      summary: `${summary} ${opts.title}`,
      tags: [tag],
    });
  return {
    list: oc
      .errors(errors)
      .meta(meta("GET", "", `List`))
      .input(marketingListInputSchema)
      .output(marketingPageResultSchema(opts.output)),
    create: oc
      .errors(errors)
      .meta(meta("POST", "", `Create`))
      .input(opts.create)
      .output(opts.output),
    update: oc
      .errors(errors)
      .meta(meta("PUT", "/{id}", `Update`))
      .input(z.intersection(opts.update, z.object({ id: z.uuid() })))
      .output(opts.output),
    remove: oc
      .errors(errors)
      .meta(meta("DELETE", "/{id}", `Delete`))
      .input(id)
      .output(z.object({ success: z.boolean() })),
  };
}

const snippets = {
  ...crud({
    path: "/marketing/snippets",
    title: "snippet",
    create: createMarketingSnippetSchema,
    update: updateMarketingSnippetSchema,
    output: marketingSnippetSchema,
  }),
  folders: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/marketing/snippets/folders",
        summary: "List snippet folders",
        tags: [tag],
      }),
    )
    .input(z.object({}))
    .output(z.array(marketingSnippetFolderSchema)),
  createFolder: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/marketing/snippets/folders",
        summary: "Create a snippet folder",
        tags: [tag],
      }),
    )
    .input(createMarketingSnippetFolderSchema)
    .output(marketingSnippetFolderSchema),
};

const triggerLinks = {
  ...crud({
    path: "/marketing/trigger-links",
    title: "trigger link",
    create: createMarketingTriggerLinkSchema,
    update: updateMarketingTriggerLinkSchema,
    output: marketingTriggerLinkSchema,
  }),
  track: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/marketing/trigger-links/{id}/click",
        summary: "Record a trigger link click",
        tags: [tag],
      }),
    )
    .input(id)
    .output(marketingTriggerLinkSchema),
};

const countdownTimers = crud({
  path: "/marketing/countdown-timers",
  title: "countdown timer",
  create: createMarketingCountdownTimerSchema,
  update: updateMarketingCountdownTimerSchema,
  output: marketingCountdownTimerSchema,
});

const brandBoards = {
  ...crud({
    path: "/marketing/brand-boards",
    title: "brand board",
    create: createMarketingBrandBoardSchema,
    update: updateMarketingBrandBoardSchema,
    output: marketingBrandBoardSchema,
  }),
  importBrandKit: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/marketing/brand-boards/import",
        summary: "Import a brand kit from a website URL",
        tags: [tag],
      }),
    )
    .input(z.object({ url: z.url().max(2000) }))
    .output(brandBoardTokensSchema),
};

const emails = {
  statistics: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/marketing/emails/statistics",
        summary: "Email marketing statistics",
        tags: [tag],
      }),
    )
    .input(z.object({ range: z.enum(["7d", "30d", "90d"]).default("7d") }))
    .output(
      z.object({
        delivered: z.number().int().nonnegative(),
        bounced: z.number().int().nonnegative(),
        unsubscribed: z.number().int().nonnegative(),
        spamComplaints: z.number().int().nonnegative(),
        openRate: z.number().nonnegative(),
        clickRate: z.number().nonnegative(),
        byKind: z.array(
          z.object({ label: z.string(), value: z.number().nonnegative() }),
        ),
        campaignsWithStats: z.number().int().nonnegative(),
      }),
    ),
  templates: crud({
    path: "/marketing/emails/templates",
    title: "email template",
    create: createMarketingEmailTemplateSchema,
    update: updateMarketingEmailTemplateSchema,
    output: marketingEmailTemplateSchema,
  }),
  campaigns: {
    ...crud({
      path: "/marketing/emails/campaigns",
      title: "email campaign",
      create: createMarketingEmailCampaignSchema,
      update: updateMarketingEmailCampaignSchema,
      output: marketingEmailCampaignSchema,
    }),
    send: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/emails/campaigns/{id}/send",
          summary: "Send or schedule an email campaign",
          tags: [tag],
        }),
      )
      .input(sendMarketingEmailSchema)
      .output(marketingEmailCampaignSchema),
    refreshStats: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/emails/campaigns/{id}/stats",
          summary: "Refresh email campaign statistics from the provider",
          tags: [tag],
        }),
      )
      .input(id)
      .output(marketingEmailCampaignSchema),
  },
  sendTest: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/marketing/emails/test-send",
        summary: "Send a test copy of an email design to your own address",
        tags: [tag],
      }),
    )
    .input(sendMarketingTestEmailSchema)
    .output(marketingTestEmailResultSchema),
};

const socialPlanner = {
  accounts: {
    list: oc
      .errors(errors)
      .meta(
        openapi({
          method: "GET",
          path: "/marketing/social/accounts",
          summary: "List connected social accounts",
          tags: [tag],
        }),
      )
      .input(z.object({}))
      .output(z.array(marketingSocialAccountSchema)),
    connect: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/social/accounts",
          summary: "Connect a social account",
          tags: [tag],
        }),
      )
      .input(connectSocialAccountSchema)
      .output(marketingSocialAccountSchema),
    disconnect: oc
      .errors(errors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/marketing/social/accounts/{id}",
          summary: "Disconnect a social account",
          tags: [tag],
        }),
      )
      .input(id)
      .output(z.object({ success: z.boolean() })),
  },
  posts: {
    ...crud({
      path: "/marketing/social/posts",
      title: "social post",
      create: createMarketingSocialPostSchema,
      update: updateMarketingSocialPostSchema,
      output: marketingSocialPostSchema,
    }),
    publish: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/social/posts/{id}/publish",
          summary: "Publish a social post through its connector",
          tags: [tag],
        }),
      )
      .input(id)
      .output(marketingSocialPostSchema),
  },
};

const adManager = {
  status: oc
    .errors(errors)
    .meta(
      openapi({
        method: "GET",
        path: "/marketing/ads/status",
        summary: "Whether Ad Manager has been activated",
        tags: [tag],
      }),
    )
    .input(z.object({}))
    .output(z.object({ activated: z.boolean() })),
  activate: oc
    .errors(errors)
    .meta(
      openapi({
        method: "POST",
        path: "/marketing/ads/activate",
        summary: "Activate Ad Manager",
        tags: [tag],
      }),
    )
    .input(z.object({}))
    .output(z.object({ activated: z.boolean() })),
  accounts: {
    list: oc
      .errors(errors)
      .meta(
        openapi({
          method: "GET",
          path: "/marketing/ads/accounts",
          summary: "List connected ad accounts",
          tags: [tag],
        }),
      )
      .input(z.object({}))
      .output(z.array(marketingAdAccountSchema)),
    connect: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/ads/accounts",
          summary: "Connect an ad account",
          tags: [tag],
        }),
      )
      .input(connectAdAccountSchema)
      .output(marketingAdAccountSchema),
    disconnect: oc
      .errors(errors)
      .meta(
        openapi({
          method: "DELETE",
          path: "/marketing/ads/accounts/{id}",
          summary: "Disconnect an ad account",
          tags: [tag],
        }),
      )
      .input(id)
      .output(z.object({ success: z.boolean() })),
  },
  campaigns: {
    ...crud({
      path: "/marketing/ads/campaigns",
      title: "ad campaign",
      create: createMarketingAdCampaignSchema,
      update: updateMarketingAdCampaignSchema,
      output: marketingAdCampaignSchema,
    }),
    sync: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/ads/campaigns/{id}/sync",
          summary: "Refresh an ad campaign's stats from its platform",
          tags: [tag],
        }),
      )
      .input(id)
      .output(marketingAdCampaignSchema),
  },
};

export const marketingContract = {
  marketing: {
    snippets,
    triggerLinks,
    countdownTimers,
    brandBoards,
    emails,
    socialPlanner,
    adManager,
    credentials: {
      list: oc
        .errors(errors)
        .meta(
          openapi({
            method: "GET",
            path: "/marketing/credentials",
            summary: "List connected provider credentials (metadata only)",
            tags: [tag],
          }),
        )
        .input(z.object({}))
        .output(z.array(marketingCredentialSchema)),
      remove: oc
        .errors(errors)
        .meta(
          openapi({
            method: "DELETE",
            path: "/marketing/credentials/{id}",
            summary: "Remove stored provider credentials",
            tags: [tag],
          }),
        )
        .input(id)
        .output(z.object({ success: z.boolean() })),
    },
    emailProviders: oc
      .errors(errors)
      .meta(
        openapi({
          method: "GET",
          path: "/marketing/email-providers",
          summary: "Email providers with stored credentials",
          tags: [tag],
        }),
      )
      .input(z.object({}))
      .output(z.array(marketingEmailProviderSchema)),
    connectEmailProvider: oc
      .errors(errors)
      .meta(
        openapi({
          method: "POST",
          path: "/marketing/email-providers",
          summary: "Store encrypted credentials for an email provider",
          tags: [tag],
        }),
      )
      .input(
        z.object({
          provider: marketingEmailProviderSchema,
          apiKey: z.string().trim().min(1).max(2000),
          accountLabel: z.string().trim().max(120).optional(),
        }),
      )
      .output(z.object({ success: z.boolean() })),
  },
};
