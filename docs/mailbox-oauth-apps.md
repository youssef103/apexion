# Creating the OAuth apps for mailboxes (Yahoo, Outlook, Gmail and others)

This guide shows how to create, from zero, the developer apps the platform needs so owners can connect mailboxes with a **"Sign in with …"** button in **Settings → Email services**. After the apps exist, follow [`mailboxes-setup.md`](./mailboxes-setup.md) for the database, scheduled jobs and push setup.

`<app-origin>` below means the value of `NEXT_PUBLIC_APP_URL` for that environment, for example `http://localhost:3000` locally or `https://app.example.com` in production. Register the redirect URIs for **every** environment you run (local, preview, production). The URI the app sends must match a registered one exactly, including scheme, port and path.

| Provider                            | Console                                     | Needs approval before real users?                                             | Env variables                                                |
| ----------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Microsoft (Outlook / Microsoft 365) | Microsoft Entra admin center                | No (optional publisher verification)                                          | `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET` |
| Google (Gmail / Workspace)          | Google Cloud console → Google Auth Platform | **Yes**: `gmail.modify` is a restricted scope (100 test users until verified) | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`       |
| Yahoo Mail                          | Yahoo Developer Network                     | **Yes**: mail scopes need Yahoo's written approval                            | `YAHOO_OAUTH_CLIENT_ID`, `YAHOO_OAUTH_CLIENT_SECRET`         |
| IMAP / SMTP, SMTP services, Resend  | none                                        | No                                                                            | none (owners enter their own details)                        |

Keep client secrets only in env files or your secret manager. Never commit them.

---

## 1. Microsoft (Outlook, Hotmail, Microsoft 365)

One app registration serves both the Outlook **calendar** and Outlook **mailboxes**. If the calendar app already exists, skip to step 4.

1. Sign in to the Microsoft Entra admin center (https://entra.microsoft.com) with an account that can register apps (Cloud Application Administrator or higher). If you have several tenants, switch to the right one from the settings icon → _Directories + subscriptions_.
2. Go to **Identity → Applications → App registrations → New registration**.
   - **Name**: your product name. Users see it when they sign in.
   - **Supported account types**: **Accounts in any organizational directory and personal Microsoft accounts**. This lets both work/school accounts and personal accounts (outlook.com, hotmail.com, live.com) connect.
   - Leave _Redirect URI_ empty for now and click **Register**.
3. On the **Overview** page, copy the **Application (client) ID** → `MICROSOFT_OAUTH_CLIENT_ID`.
4. **Authentication → Add a platform → Web**, then add these redirect URIs (one per environment):
   - `<app-origin>/auth/mailboxes/outlook/callback` (mailboxes)
   - `<app-origin>/auth/microsoft-calendar/callback` (calendar; must equal `MICROSOFT_OAUTH_REDIRECT_URI`)

   Microsoft accepts `http://localhost…` for local development. Every other URI must be `https`.

5. **Certificates & secrets → Client secrets → New client secret**. Pick an expiry, then copy the **Value** right away (it is shown only once) → `MICROSOFT_OAUTH_CLIENT_SECRET`. Put a reminder in your calendar before it expires: an expired secret breaks every Outlook connection.
6. **API permissions → Add a permission → Microsoft Graph → Delegated permissions**, and add:
   - `offline_access`, `User.Read`
   - `Mail.ReadWrite`, `Mail.Send` (mailboxes)
   - `Calendars.ReadWrite` (calendar)

   You don't need admin consent for these; each user consents when they connect. Some company tenants block user consent; their admin then has to approve the app once.

7. Optional, recommended for production: **Branding & properties → Publisher domain** and **publisher verification** through a Microsoft Partner Network account. This removes the "unverified" label on the consent screen.

**Push notifications**: Outlook push needs an `https` app origin, because Graph calls `<app-origin>/webhooks/mailboxes/outlook`. Locally, mailboxes are read once a minute instead.

---

## 2. Google (Gmail, Google Workspace)

One OAuth client serves both the Google **calendar** and Gmail **mailboxes**. If the calendar client already exists, skip to step 4.

1. Open the Google Cloud console (https://console.cloud.google.com) and create or select a project for the product.
2. **APIs & Services → Library**: enable **Gmail API** (and **Google Calendar API** for the calendar).
3. **Google Auth Platform** (menu → _Google Auth Platform_). If it says it isn't configured yet, click **Get started**:
   - **Branding**: app name, user support email, logo, app homepage, privacy policy and terms URLs, and **authorized domains** (your production domain). Users see this on the consent screen.
   - **Audience**: choose **External** (so any Google account can connect). While the app is in **Testing**, add each Google account that may connect under **Test users** (maximum 100).
   - **Data Access → Add or remove scopes**: add `https://www.googleapis.com/auth/gmail.modify`, plus the calendar scopes the calendar feature uses.
4. **Clients → Create client → Web application**:
   - **Authorized redirect URIs** (one per environment):
     - `<app-origin>/auth/mailboxes/google/callback` (mailboxes)
     - `<app-origin>/auth/google-calendar/callback` (calendar; must equal `GOOGLE_OAUTH_REDIRECT_URI`)
   - Click **Create** and copy the **Client ID** → `GOOGLE_OAUTH_CLIENT_ID` and the **Client secret** → `GOOGLE_OAUTH_CLIENT_SECRET`.

### Testing vs. production (important)

- `gmail.modify` is a **restricted** scope. Until Google verifies the app, users see an "unverified app" warning, and only the listed test users (max 100) can connect.
- While the app's publishing status is **Testing**, Google expires refresh tokens after about 7 days. Mailboxes will drop to _Needs reconnect_ about once a week during testing. This is expected and stops once the app is published.
- Going to production: in **Audience**, click **Publish app**, then submit verification from the **Verification center**. Restricted scopes need a verified domain, a homepage and privacy policy on it, a demo video showing how the app uses Gmail, and a yearly **CASA security assessment** by a Google-approved assessor. Plan for several weeks.
- Only **Internal** apps inside one Google Workspace organization skip verification, which suits internal tools, not a multi-customer product.

Optional Gmail push (instant delivery) uses Pub/Sub; see section 3 of [`mailboxes-setup.md`](./mailboxes-setup.md).

---

## 3. Yahoo Mail

> Until Yahoo approves your app, Yahoo accounts can still connect through the **IMAP** option with an app password (section 4).

Yahoo's **mail scopes are restricted**. Anyone can create an app, but it can only read and send mail after Yahoo approves your company. Start the approval first, because it takes the longest.

### 3a. Request mail access (do this first)

1. Use a Yahoo account that belongs to the company and that only your admins can access. Don't use a personal one: the app and the agreement are tied to it.
2. Fill in Yahoo's **Mail API access form**: https://senders.yahooinc.com/developer/developer-access-mail-form/ . Describe the product, why it needs mail (reading the chosen inbox folder and sending replies for the business owner), and that access is over IMAP/SMTP with OAuth.
3. Yahoo replies with a **commercial access agreement** to sign and return. After approval, the mail permissions become available on your app.

### 3b. Create the app

1. Sign in at https://developer.yahoo.com/apps/ with that company account and click **Create an App**.
2. Fill in:
   - **Application name**: your product name (shown on Yahoo's consent screen).
   - **Application type / OAuth client type**: **Web application**, **Confidential client**.
   - **Redirect URI(s)**: `<app-origin>/auth/mailboxes/yahoo/callback` for each environment. Yahoo requires **https** redirect URIs, so for local development use an https tunnel (for example ngrok or Cloudflare Tunnel) and set `NEXT_PUBLIC_APP_URL` to the tunnel URL. A new redirect URI can take up to 24 hours to work everywhere.
   - **API permissions**: **OpenID Connect Permissions → Email** (and Profile), so the app can read the account's address. After Yahoo approves mail access, also select **Mail → Read/Write** (scope `mail-w`). Pick only one mail level: requesting `mail-r` and `mail-w` together fails.
3. Click **Create App**, then copy:
   - **Client ID (Consumer Key)** → `YAHOO_OAUTH_CLIENT_ID`
   - **Client Secret (Consumer Secret)** → `YAHOO_OAUTH_CLIENT_SECRET`

   When copying, make sure no leading spaces come along.

4. Set both variables. The Yahoo option in _Email services_ stays hidden until they're set.

How it connects: the user signs in on Yahoo's own page, the app reads their address, then reads and sends mail over `imap.mail.yahoo.com:993` and `smtp.mail.yahoo.com:465` using the OAuth token (XOAUTH2). No app password is needed on this path.

---

## 4. Mailboxes that don't need a developer app

### IMAP / SMTP (Yahoo, iCloud, Zoho, Fastmail, hosting mail…)

The owner enters server details and a password. Most big providers **refuse the normal account password** here and need an **app password**:

| Provider                       | IMAP                            | SMTP                                   | Where to make an app password                                                          |
| ------------------------------ | ------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Yahoo                          | `imap.mail.yahoo.com` 993 (SSL) | `smtp.mail.yahoo.com` 465 (SSL) or 587 | Yahoo Account Security → _External connections_ → **Create app password**              |
| iCloud                         | `imap.mail.me.com` 993 (SSL)    | `smtp.mail.me.com` 587 (STARTTLS)      | appleid.apple.com → _Sign-In and Security_ → **App-Specific Passwords**                |
| Gmail (2-Step Verification on) | `imap.gmail.com` 993 (SSL)      | `smtp.gmail.com` 465 (SSL)             | myaccount.google.com → _Security_ → **App passwords** (prefer the Google option above) |
| Zoho                           | `imap.zoho.com` 993 (SSL)       | `smtp.zoho.com` 465 (SSL)              | Zoho Accounts → _Security_ → **App passwords**                                         |

Tips:

- **Username** is the full email address.
- The **From** address must be the same mailbox you logged in with; most providers reject mail sent "from" another address.
- Allowed ports: IMAP 993 (TLS) or 143 (STARTTLS); SMTP 465 (TLS), 587 or 2525 (STARTTLS), or 25.

### SMTP sending services (Postmark, SendGrid, Mailgun…)

Create SMTP credentials (or an API key used as the SMTP password) in the service's dashboard, and verify the sending domain there (SPF/DKIM). These mailboxes send only.

### Resend

Create an API key in the Resend dashboard and a webhook for the `email.received` event pointing to `<app-origin>/webhooks/email`; copy its **signing secret**. The owner pastes both when connecting. See section 5 of [`mailboxes-setup.md`](./mailboxes-setup.md).

---

## 5. Checklist per environment

- [ ] `NEXT_PUBLIC_APP_URL` set (https in production).
- [ ] Microsoft: redirect URIs added, Graph delegated permissions added, secret saved and its expiry date noted.
- [ ] Google: Gmail API enabled, scope added, redirect URIs added, test users added (until verified), verification started for production.
- [ ] Yahoo: mail access requested/approved, app created, https redirect URI added, `mail-w` + Email permissions selected.
- [ ] Env variables set in the app's environment and secret store, not in git.
- [ ] Database migrated and the `mailboxes` schedule deployed (see `mailboxes-setup.md`).
- [ ] Test with one real account per provider: connect, pick a folder, receive a message, send a reply, disconnect.

## Troubleshooting

| Symptom                                                      | Likely cause                                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `redirect_uri_mismatch` / "redirect URI is not valid"        | The callback URL isn't registered exactly (http vs https, port, trailing slash) for this environment. |
| Google: "Access blocked: app has not completed verification" | The account isn't a test user, or the app is unpublished with a restricted scope.                     |
| Google mailboxes need reconnecting weekly                    | The app is still in Testing (7-day refresh tokens).                                                   |
| Microsoft: "Need admin approval"                             | The user's organization blocks user consent; their admin must approve the app.                        |
| Outlook connections all fail suddenly                        | The client secret expired; create a new one and update the env variable.                              |
| Yahoo consent page doesn't offer mail access                 | Yahoo hasn't approved mail access yet, or the app lacks the Mail permission.                          |
| IMAP: "server rejected the username or password"             | Normal account password used instead of an app password, or username isn't the full address.          |
