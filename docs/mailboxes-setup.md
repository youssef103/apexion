# Mailboxes setup

What a deployment needs before owners can connect mailboxes in **Settings → Email services**. IMAP/SMTP, SMTP services and Resend work without any of this; Outlook, Google and Yahoo need their OAuth clients. To create those apps from scratch, see [`mailbox-oauth-apps.md`](./mailbox-oauth-apps.md).

## 1. Database

Apply the migration to the Neon **development** branch first:

```sh
pnpm install
pnpm --filter @systemcraft/db db:migrate
```

`20261208T1701_mailboxes` adds the mailbox tables and copies each existing Resend email channel into a Resend mailbox, so connected Resend addresses keep working with no action. Its conversations are linked to that mailbox. The agent keeps answering them, as the email channel did.

## 2. Microsoft Outlook

On the existing Microsoft Entra app registration (the calendar one):

1. Add the redirect URI `<app-origin>/auth/mailboxes/outlook/callback` (Web platform).
2. Add delegated Microsoft Graph permissions **Mail.ReadWrite** and **Mail.Send** (User.Read and offline_access are already there).
3. No new environment variables: `MICROSOFT_OAUTH_CLIENT_ID` and `MICROSOFT_OAUTH_CLIENT_SECRET` are reused.

Push notifications need an https app origin; Graph calls `<app-origin>/webhooks/mailboxes/outlook`. Locally (http) mailboxes are read by the minute schedule instead.

Microsoft has no per-app token revocation endpoint. Disconnecting forgets the tokens and removes the subscription; owners can also remove the app at https://myapps.microsoft.com.

## 3. Google (Gmail)

On the existing Google Cloud OAuth client (the calendar one):

1. Enable the **Gmail API** for the project.
2. Add the redirect URI `<app-origin>/auth/mailboxes/google/callback`.
3. Add the scope `https://www.googleapis.com/auth/gmail.modify` to the OAuth consent screen.

`gmail.modify` is a **restricted** scope. Until Google verifies the app:

- the consent screen shows an "unverified app" warning;
- the project is limited to 100 test users (add them under _Audience → Test users_ while the app is in testing).

Verification for restricted scopes needs a privacy policy and homepage on a verified domain, a demo video of the scope in use, and a **CASA security assessment** by a Google-approved assessor, renewed yearly. Google estimates several weeks for the assessment. Start it at _Google Auth Platform → Verification center_.

### Optional: Gmail push (instant delivery)

Without push, Gmail mailboxes are read every minute. For instant delivery:

1. Create a Pub/Sub topic and grant `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role on it.
2. Create a **push** subscription to `<app-origin>/webhooks/mailboxes/google?token=<random token>`.
3. Set `GOOGLE_PUBSUB_TOPIC=projects/<project>/topics/<topic>` and `GOOGLE_PUBSUB_VERIFICATION_TOKEN=<random token>`.

The app renews each mailbox's Gmail watch daily.

## 3b. Yahoo Mail

1. Get Yahoo's approval for Mail API access, then create the Yahoo app (steps in [`mailbox-oauth-apps.md`](./mailbox-oauth-apps.md#3-yahoo-mail)).
2. Register the redirect URI `<app-origin>/auth/mailboxes/yahoo/callback` (Yahoo accepts https only; use a tunnel locally).
3. Set `YAHOO_OAUTH_CLIENT_ID` and `YAHOO_OAUTH_CLIENT_SECRET`.
4. Apply the migration `20261208T1912_mailbox_yahoo_provider` (it allows `yahoo` in `mailboxes.provider`).

Yahoo mailboxes read and send over IMAP (`imap.mail.yahoo.com:993`) and SMTP (`smtp.mail.yahoo.com:465`) with the OAuth token (XOAUTH2). Connecting proves mail access with a real IMAP login before the mailbox is saved, so an app without approved Mail access fails at connect with a clear log line instead of later. There is no push: Yahoo mailboxes are read by the minute schedule. Yahoo has no revocation endpoint; owners can remove the app from their Yahoo account's connected apps.

## 4. Scheduled jobs

`neon.ts` has a new `mailboxes` schedule (every minute) on the `jobs` function. Deploy it with `pnpm functions:deploy:dev`. The function needs `FUNCTIONS_SECRET` and `NEXT_PUBLIC_APP_URL` (already deployed with it); it calls `<app-origin>/api/internal/mailboxes/tick`. Workflow "Send email" steps call `<app-origin>/api/internal/mailboxes/workflow-send`.

## 5. Resend

Resend mailboxes are connected with an API key and the webhook signing secret. Point Resend's `email.received` webhook at `<app-origin>/webhooks/email` (the mailbox settings show this URL).

## Limits worth knowing

| Provider     | Default daily limit in the app | Maximum the owner can set                    | Per minute |
| ------------ | ------------------------------ | -------------------------------------------- | ---------- |
| Google       | 500                            | 2,000 (Google Workspace)                     | 20         |
| Outlook      | 2,000                          | 2,000 (external recipients on Microsoft 365) | 30         |
| Yahoo        | 300                            | 500                                          | 20         |
| IMAP/SMTP    | 300                            | 10,000                                       | 20         |
| SMTP service | 1,000                          | 100,000                                      | 60         |
| Resend       | 5,000                          | 100,000                                      | 60         |

Campaigns use at most the mailbox's campaign share (80% by default) so replies and booking emails always have room. Campaign mail sent through a mailbox has no unsubscribe handling; use a marketing provider for audiences that need it.
