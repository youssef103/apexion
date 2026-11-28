# Marketing provider setup

The Marketing area stores all of its own objects locally. External providers are only needed to actually send email, publish social posts or read ad performance. Without credentials the connectors use deterministic fakes; the UI says when it is using one and never reports a real delivery.

Nothing here is required to explore the seven tabs. Add credentials only when you want real calls.

## Environment

`AGENT_CONFIG_SECRET` (a base64 or hex 32-byte key) is already used by the app. It encrypts every Marketing credential with AES-256-GCM. Generate one with `openssl rand -base64 32` and set it in `apps/web/.env.local`.

Provider credentials are saved from the dashboard after the connector is wired. Only metadata is shown afterwards; token material is never returned by an API and should never be pasted into source control or chat.

## Email providers

All four are available behind one provider interface. Add the one you actually use.

| Provider    | Where to get a key               | Notes                                                                                                                                                          |
| ----------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loops       | Settings → API in `app.loops.so` | Bearer token. Free tier: 1,000 contacts and 4,000 sends per 30 days. No sandbox — test with `@example.com` addresses in a separate team.                       |
| Brevo       | Dashboard → API keys             | Sent as an `api-key` header, not a Bearer token. Verify a sender domain. Free tier: 300 emails/day, 100k contacts.                                             |
| Customer.io | API Credentials (`sk_` key)      | Identify via the Pipelines API, newsletters via the App API. Scheduling uses Unix seconds. No free plan; a 14-day trial exists.                                |
| Mailchimp   | Account → API keys               | The key suffix is the datacenter (`us21`). An audience id is required; subscriber hashes are `md5(lowercase email)`. Free tier: 250 contacts, 500 sends/month. |

Before a real send, verify the sender domain in the provider's dashboard. Marketing email is separate from the transactional Resend setup already used by auth and notifications.

## Social Planner

Publishing scopes need the provider's app review; this is an external process that cannot be completed from the app.

| Platform       | What you need                                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facebook Pages | A Meta app with `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `read_insights`. Advanced Access needs business verification. Page tokens come from `/me/accounts`.                          |
| Instagram      | A professional account connected to a Facebook Page, with `instagram_content_publish` (or the Instagram Login scopes). Publishing is two-step (`/media` then `/media_publish`); media must be publicly hosted. |
| LinkedIn       | The Community Management API product and a member with admin/content-admin role on the organization. Scopes `w_organization_social`, `r_organization_social`, `r_organization_admin`. No native scheduling.    |
| TikTok         | Content Posting API with `video.publish` / `video.upload` approved per user. Unaudited clients' posts are forced private.                                                                                      |
| YouTube        | A Google Cloud OAuth client with `youtube.upload` (sensitive scope → consent verification). Default quota allows roughly six uploads per day.                                                                  |

Pinterest, Threads, Bluesky, Google Business Profile and Community are shown as available networks but have no publishing connector in this build.

## Ad Manager

| Platform     | What you need                                                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Meta Ads     | `ads_read` / `ads_management`, Marketing API access tier, business verification. A system-user token is recommended for server-to-server use.                                                                                                   |
| Google Ads   | OAuth scope `adwords`. Developer tokens were sunset on 9 Sep 2026 — access is tied to the Google Cloud project's API access level. There is deliberately no developer-token field. Cost is reported in micros and normalized to currency units. |
| LinkedIn Ads | `r_ads`, `rw_ads`, `r_ads_reporting` plus Advertising API product approval and an ad-account role.                                                                                                                                              |

## Safety notes

- Never put real provider credentials in `.env.example`, source files or a commit.
- Use test accounts and test audiences for the first real send or post.
- A fake or failed call leaves the local object in `draft`/`failed` with a readable reason; it never shows as published or sent.
  EOF
  echo "setup guide written"
