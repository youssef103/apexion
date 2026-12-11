# systemcraft: Technology stack (v1)

> **For coding agents:** this is the source of truth for _how_ systemcraft is built. [`PRD.md`](./PRD.md) defines _what_ it does, and [`CONTEXT.md`](../CONTEXT.md) defines the vocabulary. Read all three before implementing anything. Several libraries here are pinned to pre-release or recently released versions, and your training data describes older versions, so **fetch the linked docs instead of relying on memory** (see "Versions and documentation sources").

|                |                                                     |
| -------------- | --------------------------------------------------- |
| Status         | Agreed (Sep 26, 2026)                               |
| Companion docs | [`PRD.md`](./PRD.md), [`CONTEXT.md`](../CONTEXT.md) |

---

## 1. Overview

| Layer                              | Choice                                                                                                                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App framework (frontend + backend) | Next.js 16, App Router, no `src/` directory                                                                                                                                             |
| Language                           | TypeScript, strict mode                                                                                                                                                                 |
| UI                                 | Tailwind CSS + shadcn/ui                                                                                                                                                                |
| Forms and validation               | React Hook Form + Zod                                                                                                                                                                   |
| API                                | oRPC v2 (beta), contract-first, served as both RPC and OpenAPI                                                                                                                          |
| Data fetching and mutations        | TanStack Query (via `@orpc/tanstack-query`), prefetched in server components                                                                                                            |
| Database access                    | Prisma 8 (release candidate), server-side only                                                                                                                                          |
| Database                           | Neon Postgres + pgvector                                                                                                                                                                |
| Auth                               | Neon Auth (Managed Better Auth)                                                                                                                                                         |
| Real time                          | PartyKit, now Cloudflare PartyServer (`partyserver` + `partysocket`)                                                                                                                    |
| AI                                 | Vercel AI SDK 7 + Neon AI Gateway (`@neon/ai-sdk-provider` for chat, Qwen3 embeddings)                                                                                                  |
| Background work                    | Neon Functions (storage trigger + schedule trigger)                                                                                                                                     |
| File storage                       | Neon Object Storage                                                                                                                                                                     |
| Markdown rendering                 | Streamdown                                                                                                                                                                              |
| Calendar integration               | Google Calendar REST API v3 (free/busy, events, Meet), server-side OAuth 2.0, no provider SDK                                                                                           |
| Workflow canvas                    | `@xyflow/react` 13 (React Flow), installed in `apps/web`; nodes, edges, branching, zoom, pan, dragging and selection live in Postgres as a versioned JSONB document, not in the browser |
| Avatars                            | DiceBear                                                                                                                                                                                |
| Hosting                            | Vercel (web app), Cloudflare (real-time), Neon (database, auth, functions, storage, AI gateway)                                                                                         |
| Package manager and repo           | pnpm workspaces (no Turborepo)                                                                                                                                                          |
| Linting and formatting             | ESLint (flat config) + Prettier                                                                                                                                                         |

**Explicitly not used:** Neon Data API, row-level security, server actions, Drizzle, Biome, Turborepo, LangChain, Vercel or Neon WebSockets, client-side database access.

---

## 2. Repository layout

A pnpm workspace with three deployable apps and shared packages:

```
/
├── apps/
│   ├── web/          # Next.js 16: dashboard, widget iframe page, oRPC handlers, agent orchestration  → Vercel
│   ├── realtime/     # PartyServer on Cloudflare Workers + Durable Objects                            → Cloudflare
│   └── functions/    # Neon Functions: ingest, suggested questions, auto-close                        → Neon
├── packages/
│   ├── db/           # Prisma 8 schema, migrations, generated client, workspace-scoped data access
│   ├── shared/       # oRPC contract, Zod schemas, real-time event types, shared constants
│   └── design-system/ # Design tokens (tokens.css), shadcn/ui components, helper UI functions
├── docs/             # PRD.md, TECH-STACK.md
└── CONTEXT.md
```

The widget's embed script (the small loader a customer pastes into their site) lives in `apps/web/embed/` but has its own tiny build, separate from Next.js: **esbuild** bundles it to `apps/web/public/embed.js` (git-ignored, rebuilt by `dev` and `build`), served with a five-minute cache under a stable filename.

---

## 3. Frontend

- **Next.js 16 App Router**, no `src/` directory. Server components by default. Client components only where interactivity needs them.
- **No server actions.** Every read and write goes through oRPC procedures.
- **Tailwind CSS + shadcn/ui** for the dashboard _and_ the widget: one design system.
- **React Hook Form + Zod** for dashboard forms. Zod schemas come from `packages/shared` so forms and API inputs validate identically.
- **Streamdown** renders Markdown in messages. It's built for streaming AI text, so partially streamed agent replies render cleanly.
- **@dnd-kit** (`@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, installed in `apps/web`) powers the CRM pipeline board. Cards are draggable, stage columns droppable; there is no intra-column ordering, so `useSortable`/`SortableContext` are deliberately unused (section 17).
- **Widget:** the chat UI is a Next.js route (`/widget/[widgetId]`) loaded in an iframe. The embed script is a tiny vanilla TypeScript bundle that injects the launcher bubble and the iframe into the customer's page; the snippet carries `data-widget` with the widget's public id. Each widget has its own appearance and allowed domains, and visitors and conversations are scoped to it.
- **Dashboard widget settings** use the split layout from the PRD (settings on the left, a live widget preview on the right). The preview renders the real widget components.

---

## 4. API layer: oRPC v2 + TanStack Query

### Contract-first

1. Define the API as an **oRPC contract** (`@orpc/contract`) in `packages/shared`. Inputs, outputs and errors use Zod, and every procedure carries OpenAPI route metadata.
2. **Implement** the contract in `apps/web` with `implement(contract)`.
3. Serve the same implementation through **two handlers**:
   - `RPCHandler` for the app's own clients (dashboard and widget), for example at `/rpc`
   - `OpenAPIHandler` for REST access and a generated OpenAPI spec, for example at `/api`

### Base procedures and middleware

| Base               | Used by   | Middleware adds to context                                                                                        |
| ------------------ | --------- | ----------------------------------------------------------------------------------------------------------------- |
| `ownerProcedure`   | Dashboard | Verifies the Neon Auth session, loads the owner's membership, and adds `user` and `workspaceId`                   |
| `visitorProcedure` | Widget    | Verifies the visitor token (checked against the workspace's allowed domains) and adds `visitor` and `workspaceId` |

Errors are typed with the contract's `errors` definitions and thrown as `ORPCError`.

### TanStack Query

- **Server:** server components call procedures directly, in the same process with no HTTP (server-side client), to **prefetch** into a TanStack Query client, then hand the data to the browser with `HydrationBoundary`. Follow oRPC's documented TanStack Query and SSR setup; don't invent one.
- **Client:** `@orpc/tanstack-query` utilities (`createTanstackQueryUtils`) for `useQuery` and `useMutation`.
- **Real-time updates:** PartyKit events write directly into the TanStack Query cache (append a message, update a conversation's state) instead of triggering refetches.
- **Appointment contracts** (Nov 15, 2026): `appointments` (owner: list/create/update/archive types, get/update settings, list/get/cancel appointments), `calendarConnection` (owner: connection status, disconnect), and `booking` (visitor: listTypes, getAvailability, book; plus lookup, selfServiceAvailability, reschedule, cancel, authorized by the booking's self-service token alone — no visitor session). Booking errors are typed: `SLOT_UNAVAILABLE` (carries refreshed availability), `CALENDAR_NOT_CONNECTED`, `BOOKING_CONFLICT` (retryable), `BOOKING_ACCESS_INVALID` (an invalid self-service link). See section 16.

---

## 5. Data: Prisma 8 + Neon Postgres

- **Prisma 8 (release candidate)** is used for its native, typed pgvector support (`@prisma/orm-extension-pgvector`): `vector(N)` columns and typed `cosineDistance` / `cosineSimilarity` queries. Prisma 8 requires Node.js 24+, which Vercel and Neon Functions both provide.
- **Fallback:** if Prisma 8 proves unstable, drop to **Prisma 7.10** (stable), with the vector column as `Unsupported("vector")` and the two vector operations (saving chunk embeddings, similarity search) as raw SQL. The change is contained in `packages/db`.
- **`packages/db`** owns the schema, migrations, the generated client, and all data-access functions. `apps/web` and `apps/functions` import from it and never create their own clients.
- **Migrations** run against the Neon `development` branch first, then `production`.
- **Server-side only.** The browser never talks to the database.
- **Tenant isolation, with no row-level security:** every data-access function that reads or writes workspace data takes `workspaceId` as a required argument and filters on it. `workspaceId` only ever comes from the procedure context (the session or visitor token), never from client input. Vector search filters by `workspaceId` before ranking.
- **Verify at implementation:** the recommended way to connect Prisma 8 to Neon from Vercel (serverless) and from Neon Functions.
- **Appointment tables** (Nov 15, 2026): `appointment_types` (soft-archived with `archived_at`), `appointment_configs` (one row per workspace: the weekly schedule as JSONB validated by `weeklyScheduleSchema`, `horizon_days` default 30, `min_notice_minutes` default 1440), `calendar_connections` (one row per workspace with the encrypted OAuth token bundle), and `appointments` (snapshotted type title/duration, status, Google event/Meet ids, unique `self_service_token_hash`, and the `pending_operation` / `pending_operation_data` fence columns). **Apply the migrations `20261115T0021_google_calendar_booking` and `20261115T0256_booking_pending_operation` before booking runs against a real database** (see section 16).

---

## 6. Auth

- **Neon Auth (Managed Better Auth)** handles owner accounts: email and password, magic link (fallback: an emailed 6-digit code, or drop it), Google sign-in, email verification by 6-digit code, and password reset. Emails go through Neon's shared sender.
- Sessions are read **server-side** in `ownerProcedure` and in server components.
- **Visitor tokens** are JWTs we sign ourselves with `jose`. They're long-lived, refreshed periodically, bound to one workspace, and stored in the widget iframe's browser storage. Only a hash is stored in the database.
  - HS256, `aud: "widget"`, claims `{ sub: visitorId, wid: workspaceId, wgid: widgetId, host, vsk }`, 30-day lifetime, re-issued by `widget.start` once a day. A token's `wgid` must match the visitor's `widget_id`, so a session from one widget can't be used on another. `vsk` is a random per-visitor secret; the database keeps only its SHA-256, so refreshing a token in one tab doesn't sign out another.
  - `visitorProcedure` reads the token from `Authorization: Bearer`, checks it against the stored hash, and rejects it once its `host` is no longer an allowed domain, so removing a domain cuts off tokens already issued.
  - The embed script passes the page's hostname to the iframe. `widget.start` only issues tokens for allowed domains, and `proxy.ts` sends a per-workspace `Content-Security-Policy: frame-ancestors` built from the allowed domains (exact host, any port; `'none'` when the list is empty), so browsers refuse to render the widget anywhere else. The host is reported by the page, so a script outside a browser can still claim an allowed domain and start a session; a public chat widget accepts that, and the CSP is what keeps the widget off other sites. The same goes for "snippet installed", which is recorded on the first session for an allowed domain.
  - Outside production (`NODE_ENV !== "production"`), `localhost` is allowed for every workspace in `widget.start`, `visitorProcedure` and the `frame-ancestors` policy without being stored (`lib/visitor/development-hosts.ts`), and it never marks the snippet installed.
- **Booking self-service tokens** (`lib/booking/self-service-token.ts`) are the secret inside a booking's manage link. An HS256 JWT signed with the same `VISITOR_TOKEN_SECRET` as visitor tokens but with `aud: "booking-self-service"`, so the two token families can never be mistaken for each other. Claims: `{ sub: appointmentId, wid: workspaceId, iat }`. The token never expires; cancelling replaces the stored hash, which invalidates it. Only the token's SHA-256 is stored, next to its appointment — and `iat` is pinned to the appointment's `createdAt`, so a lost booking response can regenerate the byte-identical token from stable data alone. Handlers verify signature and audience first, then look the appointment up by both the claims' workspace and the hash; a widget token can never open a booking and vice versa. The link is delivered through the booking confirmation and the Google Calendar invitation, and is built only from an absolute https `NEXT_PUBLIC_APP_URL` (plain http accepted only for loopback outside production).

---

## 7. Real time: PartyKit (Cloudflare PartyServer)

- **Source of truth for docs: [github.com/cloudflare/partykit](https://github.com/cloudflare/partykit)** (`packages/partyserver` and `packages/partysocket`). The old partykit.io docs are conceptually similar, but their package names, import paths and deployment (the PartyKit CLI instead of `wrangler`) are out of date.
- Server: `partyserver` on Cloudflare Workers + Durable Objects, deployed with `wrangler` from `apps/realtime`.
- Clients: `partysocket` in the dashboard and the widget.
- **Rooms:** two party classes, both with hibernation (`static options = { hibernate: true }`), and rooms named by id. `Conversation` (room = conversation id) carries messages, streamed agent text, typing indicators and state changes to the visitor and any owner viewing it. `Workspace` (room = workspace id) carries inbox updates and notifications to the owner only. URLs are `/parties/{conversation|workspace}/{id}`. The event types live in `packages/shared/src/realtime.ts`.
- **Connection security:** both the dashboard and the widget open sockets with a **realtime token** minted by Next.js: jose HS256 with `REALTIME_TOKEN_SECRET`, `aud: realtime`, 60 s expiry, used only to open the socket. `partysocket`'s async `query` fetches a fresh one on every reconnect. Owners get it from `realtime.getToken` (`ownerProcedure`, which first confirms a conversation belongs to their workspace), visitors from `widget.getRealtimeToken` (for the conversation the widget shows, their latest by default, after checking it's theirs). The Worker doesn't verify Neon Auth tokens: Neon Auth doesn't support custom claims, so its token can't carry `workspaceId`, and the Worker would need database access to map a user to a workspace or conversation.
- **Room checks:** `onBeforeConnect` verifies the token (missing, invalid, expired or wrong audience → 401) and its claims against the room: `workspace` only for an owner of that workspace, `conversation` only for the token's `conversationId` (otherwise 403). It then strips client-sent `x-systemcraft-*` headers and sets trusted ones, which `onConnect` stores in the connection state.
- **Publishing:** the Next.js server POSTs one event per request to the room with `Authorization: Bearer ${REALTIME_PUBLISH_SECRET}`, a separate secret the Worker checks in constant time. The body is validated against the room's event schema and broadcast. Publishing never fails the user's write: each POST is time-boxed and failures are only logged.
- **Client messages:** only typing may originate from clients, and only in a conversation room. The Worker relays it with the role from the token, never from the message. Everything else goes through oRPC.
- **Rule:** every message is saved to Postgres **before** it's published. PartyKit only delivers, and clients rebuild their state from the API when they reconnect.
- **Knowledge base events:** the workspace room also carries `source.updated`, `source.deleted` and `knowledge.updated` (suggested questions and whether the agent has knowledge), published by the web app and the `jobs` Neon Function with the same secret.
- **Booking offer event:** the conversation room also carries a transient `booking.offered`, published once after the agent's reply when a visitor message reads as a request to book (section 16). It is never saved or replayed, and the owner's room ignores it.
- **Development:** the dev Worker is deployed as `systemcraft-realtime-dev` (`pnpm realtime:deploy:dev`) and `REALTIME_URL` / `NEXT_PUBLIC_REALTIME_HOST` point at it. The Worker validates events against `packages/shared/src/realtime.ts`, so redeploy it whenever those schemas change.

---

## 8. AI

- **Vercel AI SDK 7** (`ai@7`) for every model call: classification (structured output), answers (streaming, image input), and suggested-question generation.
- **Neon AI Gateway** for every model call. Needs a Launch or Scale plan. Chat models go through `@neon/ai-sdk-provider` (`createNeon({ baseURL, apiKey })`; OpenAI models use the Responses API). Embeddings go through the gateway's OpenAI-compatible `/v1/embeddings` with `@ai-sdk/openai` 3.x (`createOpenAI({ baseURL: "<gateway>/v1" })`), because the Neon provider has no embedding models. One account limit of 200k tokens per minute covers both.
- **Models** (`packages/shared/src/agent.ts`). Every call pins its reasoning effort with `providerOptions.openai.reasoningEffort`, because the default is slow:

  | Use                                               | Model                                                        | Effort   |
  | ------------------------------------------------- | ------------------------------------------------------------ | -------- |
  | Classifier (`Output.object` with the four labels) | `gpt-5-4-nano`                                               | `none`   |
  | Off-topic refusals and small talk                 | `gpt-5-4-nano`                                               | `none`   |
  | Answers (streamed, with a `cannot_answer` tool)   | `gpt-5-6-terra`                                              | `none`   |
  | Suggested questions                               | `gpt-5-6-terra`                                              | `medium` |
  | Embeddings (chunks and queries)                   | `qwen3-embedding-0-6b`, 1024 dimensions, unit length, cosine | n/a      |

  Queries get Qwen's instruction prefix; chunks don't. No Gemini: through the Neon provider it goes via Chat Completions without structured output. Image input (AI-6) is deferred with attachments.

- **Retrieval tuning:** top 5 chunks; the best must reach cosine similarity 0.5 or the question hands off with `no_relevant_knowledge`; once it does, the others at 0.4 or more join it as context. The last 10 visitor, agent and member messages go along as history, and follow-ups of six words or fewer are embedded both alone and together with the previous visitor question, keeping whichever retrieves the better match. Search selects the workspace's chunks first (a materialized CTE), then ranks them.
- **"Can't answer":** the answer model calls the `cannot_answer` tool instead of writing text, which hands off with `low_confidence`. Nothing is published until 40 characters have arrived, so a tool call after a short lead-in is never seen; anything streamed before a later tool call is dropped (`agent.done`) and never saved.
- **Untrusted data:** each history message is its own `<message from="visitor|agent|team_member">` block with the author outside the body, and data can't open or close a block, so a visitor can't forge team member lines.
- **Streaming:** each `agent.chunk` carries the whole reply so far, batched (one publish in flight, at least 60 ms apart), so a client that joins mid-stream catches up. On success the reply is saved first and published as `message.created` with the streamed id, then `agent.done`; a discarded turn only publishes `agent.done`. The agent writes only while the conversation is `ai` and the visitor message it answers is still the conversation's newest message (`last_message_at`; checked before and every 300 ms during streaming, and again in the guarded save), so a take-over, hand-back or newer visitor message wins.
- **Execution:** the widget's `sendMessage` procedure saves the message and returns right away. The agent pipeline (classify, embed, retrieve, answer) starts as soon as the message is saved and is handed to Next.js's `after()`, within the 300-second `maxDuration` of the oRPC routes, and streams text chunks to the conversation's PartyKit room. The final message is saved to Postgres when streaming finishes. Every turn writes one `agent_turns` row (AI-11).
- **Provider boundaries:** chat model construction and reasoning capabilities live in `apps/web/lib/agent/model-providers.ts`; `models.ts` remains the stable resolver/facade. Adding a chat provider requires an adapter plus explicit settings/catalog changes. Voice provider IDs come from the shared `VoiceProvider` schema; `apps/web/lib/voice/adapters.ts` and `lib/voice/catalog.ts` hold runtime behavior and voice/model metadata. `apps/functions/src/ai.ts` keeps the Neon Gateway client and OpenAI-compatible Qwen3 embedding factory together; embeddings are still configured to the existing gateway/model and are not user-selectable.

---

## 9. Background work: Neon Functions

One Neon Function, `jobs`, in `apps/functions`, declared in the root `neon.ts` (`@neon/config/v1`) together with its triggers, and deployed with `neon deploy` (`pnpm functions:deploy:dev` targets the `development` branch and reads its env from `apps/web/.env.local`). It runs on Node.js 24, imports `packages/db` as TypeScript source (bundled by the Neon CLI's esbuild; the pooled `DATABASE_URL` is injected), and routes by path:

| Route                       | Called by                                          | Auth                                                                                                  |
| --------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `/triggers/source-uploaded` | Storage trigger on `uploads`, prefix `workspaces/` | `X-Neon-Trigger-Invocation-Id` (Neon strips client-sent `X-Neon-*`), or the bearer secret for replays |
| `/triggers/auto-close`      | Schedule trigger, `*/15 * * * *` UTC               | Same                                                                                                  |
| `/ingest/text`              | Web app, from `after()` (text and file sources)    | `Authorization: Bearer ${FUNCTIONS_SECRET}`, compared in constant time                                |
| `/ingest/link`              | Web app, from `after()` (link sources)             | Same                                                                                                  |
| `/suggested-questions`      | Web app after a delete                             | Same                                                                                                  |

Routes answer `202` and work in `waitUntil`. Triggers are at-least-once, so ingest is idempotent: every run claims the next `sources.revision`, reads the file or text after claiming, and swaps the chunks in one transaction only while its revision is still the latest. A storage event only carries the bucket and key, so the function parses the workspace and source ids from the key, checks the source row belongs to that workspace with that exact key, HEADs the object, and skips a pure duplicate by ETag. Status changes publish `source.updated`, and suggested questions publish `knowledge.updated`, to the workspace room. Frankfurt is a supported Functions region.

| Function            | Trigger                                                                         | Does                                                                                  |
| ------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Ingest              | Object Storage file-created trigger (text sources are sent directly by the app) | Parse → chunk → embed → save chunks and vectors → update the source's status          |
| Suggested questions | After any knowledge base change                                                 | Regenerate the workspace's four suggested questions                                   |
| Auto-close          | Schedule trigger (for example every 15 minutes)                                 | Close open conversations with no messages for 24 hours, and publish the closed notice |

- **Document formats:** `packages/shared/src/source-file-types.ts` defines extensions and MIME types used by uploads, storage keys, direct document links, and knowledge settings. `apps/functions/src/parse.ts` requires a parser for every registered extension; a new format also needs display labels and parser fixtures. PDF uses `unpdf`. DOCX is extracted as raw text with `mammoth` after a ZIP preflight that caps entry count and declared uncompressed sizes and rejects `DOCTYPE`/`ENTITY`. Markdown and TXT are decoded as UTF-8.
- **File imports:** `apps/web/lib/knowledge/connectors/registry.ts` binds provider IDs to workspace-scoped `KnowledgeFileConnector` implementations. Each connector lists files and exports text with its original source URL; the import procedure stores that as a text source using the existing ingest path. A service such as OneDrive needs its own OAuth, adapter, and provider selection. Binary imports need to store bounded bytes as file sources instead of passing them through the text-export interface.
- **Website pages and direct document links:** the ingest function fetches the URL itself with `node:http`/`node:https` (never `fetch`), resolving and validating all DNS answers and blocking private, loopback, link-local, and metadata addresses on every hop and redirect (max 5; HTTPS-to-HTTP downgrade rejected). The response streams under a byte cap. Website HTML is parsed to text only with `parse5` (never rendered, links never followed).
- **Chunking:** a small custom splitter (by headings, then paragraphs, then sentences; about 800 tokens, estimated as characters ÷ 3.5, with about 100 tokens of overlap; each chunk starts with its heading path). No LangChain.
- **Failures** keep the previous version answering: a source that already has chunks stays `ready` with the readable reason in `error`; one without becomes `failed`. The 15-minute schedule also sweeps sources stuck in `uploaded` or `processing` for 15 minutes the same way (link sources included), and an uploaded file whose source no longer exists is deleted.
- **Intake settings:** each workspace stores enabled document formats (`.pdf`, `.docx`, `.md`, `.txt`, all on by default) and a maximum file size (10 MB default, 20 MB hard ceiling, `Workspace.knowledgeMaxFileBytes` / `knowledgeEnabledTypes`). The owner API checks them before presigning or scheduling a link; the function rechecks the actual stored/downloaded size and type. Settings changes never delete or disable already-ingested sources.

---

## 10. Storage and uploads

- **Neon Object Storage** (S3-compatible) holds knowledge files, image attachments, and uploaded avatars.
- Uploads go **directly from the browser** using short-lived presigned URLs issued by an oRPC procedure, which enforces the workspace's enabled formats and maximum file size first (10 MB by default, up to 20 MB).
- **Buckets:**
  - `profile-images` is **public-read**. It holds agent avatars (and later member photos), which the dashboard and widget load straight from the object's public URL: `${STORAGE_PUBLIC_BASE_URL}/profile-images/<key>`.
  - `uploads` is private and holds source files at `workspaces/<workspaceId>/sources/<sourceId>.<ext>` (attachments will use another prefix). `knowledge.createUpload` creates or reuses the source row first (same name within the selected knowledge base, same source and key), then presigns a 5-minute PUT that signs `Content-Type` (derived from the extension) and `Content-Length`. On the development branch this bucket is inherited from the parent branch, so its CORS rule can only be changed there; the inherited rule already allows browser PUTs.
- **Agent avatars** are limited to **2 MB** (Youssef's decision; the 10 MB in PRD L-3 applies to attachments and sources) and must be PNG, JPEG, WebP or GIF.
- **Avatar flow:**
  1. `createAvatarUpload` checks the declared type and size and generates the key on the server, under the workspace's prefix: `workspaces/<workspaceId>/agent-avatar/<uuid>.<ext>`. It returns a presigned PUT (valid for 2 minutes) that signs `Content-Type` and `Cache-Control: public, max-age=31536000, immutable`, which is safe because every upload gets a new key.
  2. The browser PUTs the file with exactly those headers.
  3. `confirmAvatarUpload` accepts only keys under the caller's own prefix, then HEAD-checks the stored object's real size and type. A presigned PUT can't limit size, so this is the actual 2 MB check. Rejected objects are deleted. On success it saves the key and only then deletes the previous avatar (a failed delete is logged and leaves an orphan).
  4. `removeAvatar` clears the key and deletes the object, and the widget falls back to the generated DiceBear avatar.
  - Uploads that are presigned but never confirmed are left in the bucket. That's acceptable for v1.
- **CORS** on `profile-images` (allowing PUT, GET and HEAD from `NEXT_PUBLIC_APP_URL`) is set by `pnpm --filter @systemcraft/web storage:cors`. Pass extra origins as arguments. It's idempotent, so run it once per branch's storage and again whenever the app's origin changes.
- **SDK settings:** `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` with `forcePathStyle: true`, and `requestChecksumCalculation` and `responseChecksumValidation` set to `WHEN_REQUIRED`. Without that, the presigner signs a checksum of an empty body and every browser PUT fails.

---

## 11. Visitor details

- **Country and city:** `geolocation()` from `@vercel/functions`, which reads the location headers Vercel adds to every request. No geo-IP service, and the raw IP is never stored.
- **Timezone, local time and language:** sent by the widget from the browser, which is more accurate than IP-based guesses.
- **Device, browser and OS:** parsed from the user agent with `ua-parser-js`.

---

## 12. Tooling

- **TypeScript strict** in every package.
- **pnpm workspaces.** No Turborepo.
- **ESLint** (flat config, `eslint-config-next`) + **`eslint-config-prettier`**, and **Prettier** with `prettier-plugin-tailwindcss`. One shared config at the repo root.
- **No automated test suite in v1.** The manual checklist in the PRD (section 9) is the acceptance test. Run the type check before calling any change done, because end-to-end types are the main correctness signal.
- **Focused `node:test` scripts** cover non-agent boundaries with no external runtime: shared Zod schemas (knowledge settings, source/URL validation) and the Functions parsing/fetch modules (HTML extraction, DOCX limits, bounded URL fetching and object-storage streaming). Run with `pnpm --filter @systemcraft/shared test` and `pnpm --filter @systemcraft/functions test`. Agent behavior stays on the manual checklist.
- **Fallow** (static code-health analysis) with a root `.fallowrc.json`: `neon.ts` and the Prisma migration/snapshot files are declared dynamically loaded so they aren't flagged as dead, the `neon` CLI and `@neon/config` are excluded, `duplicate-exports` is off, and complexity analysis runs at `maxCrap: 0` with `packages/db/src/errors.ts` excepted.

---

## 13. Deployment and environments

| Target     | Deploys                                        | Tool                                                                           |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| Vercel     | `apps/web`                                     | Vercel Git integration                                                         |
| Cloudflare | `apps/realtime`                                | `wrangler`                                                                     |
| Neon       | Database, auth, functions, storage, AI gateway | Neon CLI (`neon.ts` + `neon deploy` recommended, to confirm at implementation) |

- **Neon branches:** `development` and `production`. Migrations always hit `development` first.
- **Region:** Frankfurt preferred, Ohio is fine.
- **Google sign-in** in production needs our own Google app credentials, configured per Neon branch.

---

## 14. Versions and documentation sources

Your training data is likely out of date for these. Always check the linked source.

| Library                                     | Version                                 | Docs                                                                     | Watch out for                                                                                        |
| ------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Next.js                                     | 16                                      | [nextjs.org/docs](https://nextjs.org/docs)                               | App Router, `after()`                                                                                |
| oRPC                                        | **v2 beta** (`2.0.0-beta.x`, pin exact) | [orpc.dev](https://orpc.dev) ([llms.txt](https://orpc.dev/llms.txt))     | A plain install gives **v1**. Install with `@beta`. v1 docs live at v1.orpc.dev and are wrong for v2 |
| Prisma                                      | **8 release candidate**                 | [prisma.io/docs/orm/v8](https://www.prisma.io/docs/orm/v8)               | New architecture (contracts, new CLI). Prisma 7 knowledge doesn't carry over                         |
| Vercel AI SDK                               | 7                                       | [ai-sdk.dev/docs](https://ai-sdk.dev/docs)                               | v7 released Jun 25, 2026. v6 examples may not match                                                  |
| PartyServer                                 | latest                                  | [github.com/cloudflare/partykit](https://github.com/cloudflare/partykit) | Not partykit.io                                                                                      |
| Neon (Auth, Functions, Storage, AI Gateway) | GA since Sep 18, 2026                   | [neon.com/docs](https://neon.com/docs)                                   | `neon.ts` uses top-level `functions`, `buckets`, `triggers`; the Neon provider has no embeddings     |
| TanStack Query                              | 5                                       | [tanstack.com/query](https://tanstack.com/query)                         | Use it through `@orpc/tanstack-query`                                                                |

---

## 15. Deferred to implementation

1. ~~Models~~ Resolved: see section 8
2. ~~DOCX support~~ Resolved: implemented (Nov 14, 2026) with link sources. Approved additions to `apps/functions`: `mammoth@1.13.0` (raw DOCX text), `parse5@7.3.0` (HTML to text), `jszip@3.10.2` (DOCX ZIP preflight)
3. Whether magic links work with Neon's shared email sender
4. DiceBear avatar style
5. ~~PartyServer details~~ Resolved: `Conversation` and `Workspace` party classes with hibernation, rooms named by id, sockets opened with short-lived Next-minted realtime tokens checked in `onBeforeConnect`, and publishing over HTTP with a separate secret (see section 7)
6. ~~How Prisma 8 connects to Neon on Vercel and in Neon Functions~~ Resolved: the same `postgres()` runtime over `pg` with the pooled `DATABASE_URL` in both; the Neon Function bundles `packages/db` as TypeScript source. pgvector comes from `@prisma/orm-extension-pgvector` 8.0.0-rc.13, registered in `prisma.config.ts` and the client; the HNSW index is hand-written in the migration
7. ~~The embed script's bundler~~ Resolved: esbuild (see section 2). It is a single, fast devDependency with no config, and the loader is one small vanilla TypeScript file
8. ~~Whether to use `neon.ts` + `neon deploy`~~ Resolved: yes, for the `jobs` function and its triggers (section 9)

---

## 16. Appointments and booking

Added Nov 15, 2026 (PRD section 7.7). **Google Calendar only**: bookings write events to the workspace's connected calendar (Google's `primary` calendar, addressable by that alias) and read its free/busy; there is no provider SDK, just the Calendar REST API v3 with an injectable fetch for tests (`lib/google-calendar/`, `lib/booking/`).

Booking orchestration gets a workspace's calendar through `calendarForWorkspace` in `apps/web/lib/booking/workspace-calendar.ts`. This is the provider selection and credential lookup point for availability and event operations. `googleCalendarAdapter` maps Google REST events, ETags, conference results, and error statuses into the `CalendarProvider` contract. OAuth and appointment persistence remain Google-specific (`calendar_connections`, `google_event_id`, `google_meet_link`), so adding another provider requires its own connection flow and a data migration in addition to an adapter.

### Calendar connection (OAuth)

- **Authorization-code flow**, entirely server-side (`app/auth/google-calendar/start|callback`): `start` requires a verified signed-in owner with a workspace, creates a random `state` and `nonce`, and seals the transaction (owner + workspace bound, 10-minute lifetime) into an HttpOnly cookie using the existing `AGENT_CONFIG_SECRET` encryption helper. `callback` verifies the cookie, the returned `state`, the session, and the membership match before exchanging the code, then redirects back to the dashboard's appointments page (`?calendar=connected|error`).
- **Scopes:** `calendar.events.owned` and `calendar.events.freebusy`, plus `openid`. The `openid` scope yields only an ID token whose `sub` (verified against Google's JWKS with `jose`, including `aud`, `nonce`, and expiry) is used **solely to bind refresh-token retention to the verified Google account**: Google omits the refresh token on reauthorization, and the previously stored one is only kept when the verified subject proves it is the same account.
- **Encrypted storage:** the token bundle (access + refresh + scopes + subject + expiry) is encrypted with the `AGENT_CONFIG_SECRET` helper into `calendar_connections.encrypted_tokens` (+ IV + tag); owner APIs expose only connection metadata, never credential material.
- **CAS token refresh** (`lib/google-calendar/tokens.ts`): an access token is refreshed only when near expiry (60 s margin), and rotated tokens are written back only while the stored encrypted bundle still matches what was read (`replaceCalendarTokensIfCurrent`), so a disconnect or reconnect that wins the race is never overwritten. Google's `invalid_grant` (revoked refresh token) maps to "reconnect". Disconnect clears the row locally and best-effort revokes the refresh token.

### Availability engine

- A **pure Temporal function** (`lib/booking/availability.ts`): slots derive from the shared weekly schedule (per-day open hours in one IANA time zone), the type's duration, the booking window (default 30 days, inclusive of today, up to 90) and the minimum notice (default 24 h, up to 7 days). Starts are five-minute-aligned and each appointment must end inside the day's open hours.
- **DST is rejected, never guessed:** a local slot time that is nonexistent (gap) or ambiguous (fold) is never offered (`disambiguation: "reject"`), and a slot whose zoned end lands past close across a gap is dropped.
- **Busy** is Google free/busy over the window plus the app's own pending/confirmed bookings. **Any free/busy error fails closed**: no slots are offered, never an empty (free) calendar. A slot rejected at booking time carries refreshed availability in the `SLOT_UNAVAILABLE` error data so the widget can offer alternatives without another round-trip.

### Booking lifecycle

- **Atomic reservation:** `book` re-checks schedule/window/notice and a free/busy overlap, then reserves the appointment row inside a transaction that takes `FOR UPDATE` on the workspace's `appointment_configs` row, so two concurrent bookings of overlapping slots can't both win; the loser gets refreshed availability.
- **Save to Postgres first** — the same rule as messages: the appointment row (`pending`) exists before any Calendar call. The agent pipeline (section 8) is unchanged.
- **Deterministic remote ids:** the Google event id and the Meet conference request id derive from the appointment id (UUID, hyphens removed — valid base32hex for Google's event-id rules), so a retried booking reuses the same event and conference instead of duplicating either. Meet creation is asynchronous: bounded polling (8 × 400 ms); a conference that hasn't settled leaves the booking `pending`, and a retried booking reconciles it against the same request id.
- **ETag-conditional writes:** every Calendar PATCH and DELETE requires the event's current ETag (`If-Match`; the client rejects a write without one before any request), so a racing remote change is never overwritten — a 412/404 keeps the operation pending instead of clobbering.
- **Pending-operation fencing:** every in-flight operation (`book`, `reschedule`, `cancel`) is claimed on the appointment row; a reschedule additionally stores its operation record (id, target, pre-move snapshot) in `pending_operation_data` as the fence. Guarded persistence writes apply only while the claim still matches, so a stale settle or racing operation can never overwrite newer state; a failed remote half leaves the operation pending for a same-target retry to converge. A cancel may supersede a reschedule (the ETag-conditional PATCH loses); it never supersedes an in-flight booking settle. Re-booking with the same conversation, type, slot and contact returns the existing booking (token regenerated) and resumes a pending settle rather than creating a second one.
- **Owner cancel:** like the visitor's, it deletes the Google event first; additionally it can force-complete a pending-cancel that stalled because the calendar is disconnected — it completes locally and reports `remoteEventRemoved: false` (the Google event may remain until its time passes), instead of letting one disconnect pin the slot forever.

### Widget entry and self-service page

- **Booking intent:** a conservative server-side keyword heuristic (`lib/widget/booking-intent`) runs on the visitor's own message text only; on a match, `booking.offered` is published to the conversation room after the agent's reply (section 7). It never changes classification, the reply, or conversation state; precision beats recall by design.
- **Widget flow:** booking card → panel (type → slot → name/email, validated with the shared `createBookingSchema`) → confirmation card. The confirmation card polls briefly for the Meet link; the manage link is rendered as a button — the raw token never appears as text.
- **Self-service page** (`/booking?token=…`): a server component looks the appointment up through the token alone (no visitor session, no dashboard chrome). Reschedule uses the same slot picker for the booked type through `selfServiceAvailability`; an invalid or invalidated token renders the honest "no longer valid" state.

### Environment

Required for booking (mirrors `apps/web/.env.example`):

- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` — the Google Cloud OAuth client of type "Web application" with the Calendar API enabled; the redirect registered must be exactly `<app-origin>/auth/google-calendar/callback`.
- `MICROSOFT_OAUTH_CLIENT_ID`, `MICROSOFT_OAUTH_CLIENT_SECRET`, `MICROSOFT_OAUTH_REDIRECT_URI` — optional, for Outlook calendars. A Microsoft Entra app registration (accounts in any organizational directory and personal accounts) with delegated `Calendars.ReadWrite`, `User.Read` and `offline_access`; the redirect must be exactly `<app-origin>/auth/microsoft-calendar/callback`. Without them the Outlook option shows as unavailable.
- Apple iCloud and calendar links need no environment variables: iCloud uses an app-specific password the owner enters in the dashboard, and a link is any public `.ics`/`webcal` address. Their credentials are encrypted with `AGENT_CONFIG_SECRET`.
- Reused from existing setup: `AGENT_CONFIG_SECRET` (OAuth state + token encryption), `VISITOR_TOKEN_SECRET` (self-service token signing), and `NEXT_PUBLIC_APP_URL` (the absolute origin manage links are built from).

---

## 17. CRM and pipeline

Added Nov 17, 2026 (user-requested area, beyond the v1 PRD's non-goals list — that list refers to CRM _integrations_, not this). A workspace-level sales CRM: companies, contacts, opportunities, and a configurable pipeline. v1 is owner-does-everything (single member per workspace), no import, no email integration, no multi-currency, no realtime for CRM.

### Data (`packages/db`)

- **Models** (`contract.prisma`): `CrmCompany`, `CrmContact`, `CrmStage`, `CrmOpportunity`, `CrmSettings` — all workspace-owned. The `Crm` prefix keeps sales contacts/opportunities distinct from conversation contacts. FKs: cascade to workspace/conversation; `Restrict` for company and stage (deletion guard); `SetNull` for owner, primary contact, conversation. Unique: settings per workspace, stage position per workspace.
- **Lazy bootstrap** (`getCrmSettings`): first read creates the settings row and the default stages (New → Qualified → Proposal → Negotiation, positions 0–3) in one transaction; the loser of a race converges on the unique keys. Defaults are only inserted while the workspace has zero stages, so owner edits are never re-seeded.
- **Stage reorder** (`updateCrmSettings` with `stages`): the incoming list is the complete ordered set, applied in one transaction — delete removed stages (FK `Restrict` → `StageInUseError`), two position passes through negative temp values so the `(workspace_id, position)` unique key never clashes mid-write, then create new stages at the tail.
- **Contact enrichment** (added Nov 17, 2026, from a user-provided form reference): `CrmContact` gains `avatarKey` (upload flow via the agent-avatar presign pattern), a `CrmContactType` enum (`lead customer prospect partner vendor`, nullable), `timeZone` (validated by the appointments `timeZoneSchema`), and five DND booleans (`dnd` + per-channel `dndEmail/dndSms/dndCalls/dndInbound`) that are **data-only in v1** — nothing contacts CRM contacts yet. The single `name` field was deliberately kept (no first/last split). The original single `email`/`phone` columns were replaced by child tables `crm_contact_emails` / `crm_contact_phones` (`(contact_id, position)` unique, cascade on contact delete, first row = primary; a data backfill ran before the drop) — one source of truth, no dual storage. The save schema carries `value`-only items as the complete ordered set, and `createContact`/`updateContact` rewrite them in the write's transaction through negative temp positions — the same mechanics as the stage reorder.
- **Amounts** are `numeric(12,2)`, read as `number` at the boundary; the column rounds on insert.

### API (oRPC, contract-first)

- `crmContract` (`packages/shared/src/contracts/crm.ts`): 13 owner procedures — settings get/update, companies list/create/update/delete, contacts list/create/update/delete, opportunities list/create/update/delete.
- **Related-id validation lives in the handlers** (`apps/web/lib/orpc/handlers/crm.ts`): the db layer trusts its callers on related ids (a foreign workspace's row would satisfy the FK), so every create/update checks `companyId`, `stageId`, `primaryContactId`, and `conversationId` against the caller's own rows and throws the shared NOT_FOUND errors. `ownerId` is set from `ownerProcedure` context, never from input.
- **In-use errors** are 409s with counts: `CRM_COMPANY_IN_USE` (`contactCount`, `opportunityCount`), `CRM_STAGE_IN_USE` (`opportunityCount`); handlers compute the counts and re-check after a racing write.

### GHL-parity Opportunities area (Nov 18, 2026)

- **Route and tabs:** `/dashboard/crm/opportunities` is an area with four tabs — Opportunities, Forecast, Pipelines and Bulk Actions — matching GHL's navigation. The old `/dashboard/crm/pipeline` redirects to it. Saved views are addressed with `?smartlistId=<id>`, matching GHL's URL.
- **Multiple pipelines:** `CrmPipeline` owns `CrmStage` rows; stages carry a reporting probability and report-visibility flags. Existing workspaces are lazily backfilled in the data layer with one default pipeline so no external migration is required. Deleting a pipeline requires moving its opportunities to another stage.
- **Opportunity fields:** the write schema carries GHL's full field set — primary contact/email/phone, additional contacts (max 10), owner, followers, business name, source, expected close date, tags, custom values, probability override and conditional lost reason. Association rows are written in the same transaction, with related ids validated against the caller's workspace.
- **Opportunity smart lists:** saved list/board views with filters, sort, columns, pipeline visibility, default status and sharing. They reuse the contacts filter AST and table kit.
- **Forecast:** derived from opportunities and the existing opportunity audit log. Risk buckets use configurable thresholds for close-date slips; no separate history table. Stage probability applies unless a pipeline enables opportunity-level probability.
- **Bulk jobs:** `CrmBulkJob` and `CrmBulkJobResult` are Postgres-backed, with queued/running/completed/failed states and revision-guarded claims. The Neon Function worker processes bounded batches, publishes `job.updated` after each state change, and a once-a-minute schedule resumes queued jobs. `after()` is only the kick-off from the oRPC handler; it never runs the job inline.
- **Team features:** pipeline permissions and smart-list sharing store view/edit/manage access for workspace members. The repo still has one member per workspace, so inviting more owners remains out of scope; "Copy to subaccounts" is an honest disabled affordance.

### UI

- **Three pages, not tabs** (user decision, Nov 17, 2026 — overrides the earlier one-page-with-tabs plan): `/dashboard/crm` (Pipeline, kanban), `/dashboard/crm/contacts`, `/dashboard/crm/companies`; the sidebar groups them under a "Sales" category. `CrmScreen` takes a `section` prop; the CRM settings sheet (stage editor + currency) opens from a gear on each page. The Opportunity area supersedes the standalone Pipeline page.

- **Pipeline board** (`components/crm/pipeline-tab.tsx`): one column per stage ordered by position; `@dnd-kit/core` with `useDraggable` cards and `useDroppable` columns (cross-column stage moves only — no intra-column reordering, so the sortable machinery is unused). Drops do an optimistic full-save `updateOpportunity`; a failure reverts the card. Won/lost is a status (`open | won | lost`) set from the card menu; it never moves the card out of its stage. Totals strip sums open and won amounts in the workspace currency.
- **Cache rules:** every joined name lives in `listOpportunities` (`companyName`, `primaryContactName`, `stageName`/`stagePosition` from settings), so contact/company/stage mutations invalidate or refresh `listOpportunities` alongside their own lists.

---

## 18. Feature flags

Added Nov 17, 2026 (user-requested area, beyond the v1 PRD). Per-workspace on/off switches for the platform's feature areas. Not a flag service — a hand-rolled typed map; adding a flag is an explicit migration plus a schema edit.

### The flags

`inbox`, `knowledge`, `pipeline`, `contacts`, `companies`, `appointments`, `agent`, and `agentHandoff` (a sub-feature of `agent`). Defaults are all-on; `Home` and widget settings are never flagged (core product). Flagging never deletes data — switching a feature back on restores everything.

### Storage (`packages/db`)

- `WorkspaceFeatures` (`workspace_features`): one row per workspace, unique on `workspace_id`, eight typed boolean columns `DEFAULT true`. Lazy bootstrap on first read in one transaction, swallowing the unique violation so a race converges (`packages/db/src/features.ts`, the `getCrmSettings` pattern).

### Contract and guards (oRPC)

- `featuresContract`: owner procedures `get` / `update` (update takes a partial, returns the full record). Registered in `contract.ts`; `FEATURE_DISABLED` maps to 403.
- **Enforcement points:** `ownerProcedure` and `visitorProcedure` load the workspace's features into context once per call (`procedures.ts`); guarded handlers call `assertFeature(context.workspaceFeatures, flag)` (`feature-guard.ts`), CRM settings uses `assertAnyFeature` so the gear works while any CRM area is on. Public `base` procedures (`widget.start`) read features explicitly.
- **Visitor contract note:** error sets shared by visitor procedures carry the single `[FeatureDisabledError.code]` entry, not `featureDisabledErrors`, which spreads `ownerErrors` and would demand auth.

### What each flag does

| Flag                                  | Dashboard                                                                | Widget                                                                                                                                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inbox`                               | Sidebar item hidden; page redirects Home; conversation procedures reject | Chat disabled: no launcher, no window; `start` rejects                                                                                                                                                                                            |
| `knowledge`                           | Knowledge base hidden; source/ingest procedures reject                   | Retrieval is skipped, so the turn takes the existing empty-KB path                                                                                                                                                                                |
| `pipeline` / `contacts` / `companies` | Respective CRM page + procedures                                         | None                                                                                                                                                                                                                                              |
| `appointments`                        | Bookings page + calendar procedures                                      | New booking procedures reject; the booking card is never offered; self-service reschedule/cancel of existing appointments stays open                                                                                                              |
| `agent`                               | AI agent page + agent-config procedures reject                           | Folds into `agentTakesOver` — the existing "agent off" condition (plain live chat, `waiting`)                                                                                                                                                     |
| `agentHandoff`                        | No surface; behavior switch                                              | `run-turn`'s agent-initiated handoff sites (`visitor_requested`, `no_relevant_knowledge`, `low_confidence`) decline politely instead of handing off; `requestHuman` rejects; `agent_off` transitions stay unconditional (not an agent escalation) |

The widget receives the flags in `publicWidgetConfigSchema.features` (`widget.getConfig`), so the frontend degrades without extra calls.

### UI

- **Features page** (`/dashboard/features`, sidebar under Workspace): one Switch per flag; `agentHandoff` is a nested sub-toggle disabled while `agent` is off. Optimistic toggle via `features.update`, cache updated with the returned record.
- **Enforcement in the dashboard:** the layout prefetches `features.get` once; `nav-main` filters flagged-off items from the hydrated state; each feature's page/layout calls `requireFeature(flag)` (`apps/web/lib/features/require-feature.ts`), which redirects to Home server-side before the page's own prefetches run.

## 19. Workflows

Added Nov 21, 2026 (user-requested area, GHL Automation parity). One dashboard area behind the single `workflows` flag.

- **Graph storage:** one Zod-validated, versioned JSONB document per workflow (`workflowDocumentSchema`: nodes with `{id, type, kind, name, position, config}`, edges with `{source, target, sourceHandle: out|branch|none}`, and settings). `revision` is the compare-and-swap fence for saves; publishing writes an immutable `WorkflowSnapshot` in the same transaction. Postgres is always written first. The precedent is the Sites `SiteObject`.
- **Canvas:** `@xyflow/react` 13 in `apps/web` only — custom step nodes, straight default edges with arrowheads, smoothstep Branch/None edges with labels, handles, dragging, selection, zoom/fit controls. React Flow state is projected onto the JSONB document; it is never the store. v13 emits a changeset object with `applyTo()` rather than a change array, which the canvas normalizes.
- **Execution:** `workflow_jobs` is a durable Postgres queue claimed with a revision guard by the `jobs` Neon Function (`/workflows/process`, plus a one-minute schedule sweep). Enqueue is idempotent by key; each step records a `workflow_step_result` so a retry replays the recorded outcome instead of repeating side effects; `workflow_runs`, `workflow_enrollments` and `workflow_logs` hold history and feed the builder's Enrollment history and Execution logs tabs. `after()` only kicks the function; the 2s realtime bus never drives triggers.
- **Recovery:** Running jobs use `run_at` as a 30-minute claim deadline. Each run uses the published snapshot matched at dispatch. A step's cursor, next job and completion commit together; on retry, a recorded action result is reused. An external call interrupted before its result is recorded still depends on the destination's idempotency guarantees.
- **Triggers:** wired only from server-side handlers with `workspaceId` from procedure context (CRM contacts/companies/opportunities/tasks/notes/tags, Sites form/survey/quiz submissions, appointment booking/cancel, and a signed public inbound-webhook route). The webhook URL carries an HMAC capability derived from `VISITOR_TOKEN_SECRET`; a bad signature is a 403.
- **Actions:** the GHL trigger/action/Apps libraries are rendered in grouped accordions with search and a category-jump control; the curated functional subset executes, everything else is visibly deferred ("Planned"). Build-using-AI and the built-in templates create real workflow documents through the Neon AI Gateway / local templates.
- **Adding functional nodes:** `packages/shared/src/workflow-node-definitions.ts` is the source for extension metadata, config fields/defaults, kind schemas, catalogs, and AI draft allowlists. Add an action executor in the typed `WORKFLOW_EXTENSION_ACTION_HANDLERS` map in `apps/functions/src/workflow-actions.ts`; add a trigger producer through the typed `dispatchWorkflowTriggers` in `apps/web/lib/workflows/dispatch.ts`. Follow `docs/workflows/adding-nodes.md`; do not edit the generated GHL field catalog for new functional nodes.
- **Appointment status actions:** The jobs function uses `NEXT_PUBLIC_APP_URL` and the shared `FUNCTIONS_SECRET` to send a short-lived, signed request for a single appointment to the web booking lifecycle. Set the URL to the web deployment for the same environment. Google Calendar confirmation and cancellation use the existing booking rules; a workflow cannot rewind a booking to pending.

### Sites publishing

Sites serves only paths in an object's active published version. Publishing stores the rendered snapshots and the document used to validate live submissions in one transaction. Rotating a submit token updates only the capability embedded in the active HTML and its stored hash, without republishing the draft. Older publishes did not retain their source document: apply the `sites_published_document` migration before deploying this code, then republish older forms, surveys and quizzes once their drafts are ready to go live.

## 20. Marketing area

Added Nov 22, 2026 (GHL Marketing parity). One dashboard area at `/dashboard/marketing` with seven tabs and one feature flag per tab: `socialPlanner`, `marketingEmails`, `snippets`, `countdownTimers`, `triggerLinks`, `brandBoards`, `adManager`. Affiliate Manager is excluded. The tab registry is `MARKETING_AREAS` in `packages/shared/src/schemas/marketing.ts`; `marketingFlagForArea(slug)` maps a tab to its flag.

- **Routes and chrome:** `apps/web/lib/routes.ts` (`routes.marketing`, `marketingAreaRoute`); `app/dashboard/marketing/layout.tsx` and one page per tab; `components/marketing/marketing-shell.tsx` renders the tab bar and hides flagged-off tabs. Every page calls `requireFeature(flag)` before prefetching, and every procedure calls `assertFeature(context, flag)`.
- **Data:** a dedicated `// Marketing area` section in `contract.prisma` with workspace-owned models (`MarketingSnippet`, `MarketingSnippetFolder`, `MarketingTriggerLink`, `MarketingCountdownTimer`, `MarketingBrandBoard`, `MarketingEmailTemplate`, `MarketingEmailCampaign`, `MarketingSocialAccount`, `MarketingSocialPost`, `MarketingAdAccount`, `MarketingAdCampaign`, `MarketingConnectorCredential`, `MarketingSettings`). All cascade from Workspace, use snake_case `@@map`, and are accessed only through `packages/db/src/marketing/*`. Every function takes `workspaceId` from procedure context. Migration `20261122T2143_marketing_area` adds the tables and the seven flag columns.
- **API:** `packages/shared/src/contracts/marketing.ts` (`marketingContract`, mounted as `contract.marketing`) and handlers in `apps/web/lib/orpc/handlers/marketing/*`. Responses are plain objects with ISO dates; the shared Zod schemas in `packages/shared/src/schemas/marketing.ts` are the single source of truth for form and API validation.
- **Connectors:** `apps/web/lib/marketing/connectors/*`. A common interface per family (social/email/ads), plus one module per platform using `fetch` against the documented REST APIs. The ads registry requires a factory for every platform in the shared ads schema (including Google Ads and Meta); social keeps each implemented platform's factory and capabilities together. Adding a platform also requires its connection and settings wiring. Each registry falls back to a deterministic fake when no credential is stored; a fake never reports a real send or publish and never fabricates stats.
- **Email providers:** four adapters — Loops (`app.loops.so/api`, Bearer, `/v1/contacts/update`, `/v1/campaigns`, `POST /v1/campaigns/{id}` with ISO `scheduling`, `/v1/campaigns/{id}/metrics`), Brevo (`api.brevo.com/v3`, `api-key` header, `/contacts`, `/emailCampaigns`, `sendNow`, `?statistics=globalStats`), Customer.io (CDP `/v1/identify` + App `/v1/newsletters`, **Unix seconds** for `scheduled_at`, time-series metrics), Mailchimp (`<dc>.api.mailchimp.com/3.0`, Bearer, MD5 subscriber hash, `/campaigns/{id}/actions/send`, `/reports/{id}`). Adapters normalize ids and stats; schedule time differs per provider.
- **Social connectors:** Meta Graph v27 (Page feed + Page insights), LinkedIn Rest (`Linkedin-Version` + `X-Restli-Protocol-Version: 2.0.0`, `POST /rest/posts`), TikTok Content Posting API (two-step publish), YouTube Data v3 (multipart upload). Capabilities mark which platforms support scheduling, media and numeric insights. Publishing scopes require app review; unaudited TikTok clients are forced to private posts.
- **Ad connectors:** Meta Marketing API (`/me/adaccounts`, campaign insights), Google Ads API v26 (`customers:listAccessibleCustomers`, GAQL via `googleAds:searchStream`; `cost_micros` is divided by 1e6; **developer tokens were sunset Sep 9, 2026**, so there is no token field in the UI), LinkedIn Ads (`/rest/adAccounts`, `/rest/adAnalytics`). Ad-platform access needs business verification and product approval.
- **Credentials:** access/refresh tokens are encrypted with `apps/web/lib/crypto/secrets.ts` (`AGENT_CONFIG_SECRET`, AES-256-GCM) into `marketing_connector_credentials`. APIs expose only metadata (`MarketingCredential`). The setup guide is `docs/marketing-setup.md`.
- **Untrusted input:** brand-kit import validates DNS on every hop, blocks private/loopback/link-local/metadata addresses, caps redirects, rejects HTTPS→HTTP downgrade, streams under a byte cap and extracts text only with `parse5` — the same rules as the Functions URL fetcher. Trigger-link and post URLs use the shared `urlSchema`.
- **Internal wiring:** snippets insert from the inbox composer; trigger links attach to messages and workflow actions; countdown timer embeds and brand-board tokens feed published Sites pages; email campaigns select CRM contacts as recipients.

- **Known v1 limitation — trigger link clicks:** `marketing.triggerLinks.track` is an owner-only procedure and records a click when the owner invokes it. There is no public tracked-redirect route, so a visitor clicking a raw trigger-link URL in a conversation does not increment `clicks` or fire the `triggerLinkClicked` workflow. A public, tokenized redirect boundary would be a separate procedure with its own abuse protections; it is deliberately not added here.

## 21. Voice AI

Added Nov 24, 2026 (user-requested area, GHL Voice AI parity). The builder lives inside the existing `/dashboard/agent` page, behind the existing `agent` feature flag — it is not a new dashboard area. The UI mirrors the observed GHL builder: a top bar with voice, voice model, model, language and timezone pickers; a prompt and welcome message; and independently expandable accordions for Actions, Knowledge Base, Translation, Post-Call, Reporting, Outbound Settings and the advanced panels (Call Settings, Recording, Agent Behavior, Transcription & Speech, Voice Settings, System Prompts).

- **Data:** workspace-owned `VoiceAiConfig`, `VoicePhoneNumber` and `VoiceCall` models in `packages/db`, with all access functions requiring `workspaceId` from procedure context. The whole config saves in one oRPC call, following the agent config screen's explicit-save pattern.
- **API:** contract-first `voiceAi` procedures in `packages/shared`, implemented in `apps/web/lib/orpc/handlers/voice-ai.ts`. Voice and model catalogs are deterministic constants; audition renders a sample through the configured provider and falls back to browser `speechSynthesis` with a visible status message when that provider isn't configured.
- **Speech:** a provider registry in `apps/web/lib/voice/adapters.ts` — `VoiceProviderDefinition` + `registerVoiceProvider()` — with three built-in definitions. Adding a provider needs three small edits: add its id to `voiceProviderSchema`, register one definition (capabilities, config check, model-id map, `speak`/`transcribe`), and add its voices/models to `catalog.ts`. Handlers and the grounded pipeline stay unchanged. `existing` uses AI SDK 7 `transcribe` / `generateSpeech` against the provider and OpenAI-compatible endpoint already configured for text; `elevenlabs` uses Vercel AI Gateway model strings; `chatterbox` calls a self-hosted Modal inference endpoint. Neon AI Gateway is deliberately **not** used for audio: it has no audio models or `/v1/audio/*` routes. Every definition reports an honest unavailable state when its credentials are missing; no silent substitution.
- **Calls:** Twilio owns PSTN (phone numbers, inbound/outbound, `<Gather input="speech">` for speech recognition, `<Say>` for playback, signature-verified webhook at `/api/voice/twilio` and idempotent upsert by `providerCallId`). Outbound calls start through `voiceAi.startOutboundCall`, which requires an active number; the webhook routes them by `From` instead of `To`. Browser calls use the same grounded text pipeline with adapter-driven STT/TTS. `runVoiceTurn` classifies first, retrieves from the knowledge base and hands off instead of guessing — the same invariants as chat. Call writes use a status compare-and-swap and append transcripts, so concurrent retries cannot reopen a terminal call or erase turns. `startWebCall` returns a one-time token whose SHA-256 is stored on the call; `webCallTurn` verifies it in constant time.
- **Provisioning:** a deterministic per-workspace claim (`provision_key`) is written before the billable Twilio purchase and settled with a conditional update afterwards; a failure removes the claim. This prevents concurrent double charges and a DB failure leaving an unassigned number.
- **Executed settings:** response speed, temperature, backchanneling, hold-phrase silence, timezone, custom system prompts and during-call action descriptions shape the grounded prompt; post-call reporting generates a stored summary and translation; a selected published workflow is enqueued once per completed call with an idempotency key. Phone playback uses Twilio's voice, and the outbound disclosure is spoken before the greeting.
- **Dependencies:** `twilio` in `apps/web` (explicitly approved by the user). Required env: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WEBHOOK_URL` (public HTTPS URL of `/api/voice/twilio`), plus optional `VOICE_HANDOFF_NUMBER`, `AI_GATEWAY_API_KEY` and `MODAL_CHATTERBOX_ENDPOINT` / `MODAL_CHATTERBOX_TOKEN`.
- **Migrations:** `20261124T2129_voice_ai` creates the three tables; `20261124T2203_voice_number_global_unique` adds the global `number` key; `20261124T2319_voice_number_provision_claim` adds the claim key; `20261124T2339_voice_call_post_call_fields` adds `summary` and `translated_transcript`; `20261125T0012_voice_call_token_hash` adds the web-call token hash. Apply all five to the Neon `development` branch before using voice.
- **Known limitations:** language compatibility is validated in the handler (solo-only languages cannot be combined; voices must support every selected language), but a catalog preview is a short provider-rendered sample (or a clearly labelled browser fallback), not a byte-for-byte guarantee of runtime output. Phone playback uses Twilio's voice, not the selected catalog voice. Post-call **email** delivery, reporting **emails**, and provider-level noise cancellation / background sound / pronunciation dictionaries are persisted but not executed — no email service was approved and those knobs are provider-specific. A handoff only dials `VOICE_HANDOFF_NUMBER` when configured; otherwise the call ends honestly. the web-call token is verified but its expiry is informational; authorization comes from the owner session.

---

## 23. Mailboxes

Added Dec 8, 2026 (PRD section 15). Feature folder `apps/web/features/mailboxes` (public entries: the barrel, `server`, `send`, `oauth`).

- **Data:** `Mailbox` (provider, address, encrypted credentials, status, inbound folder, agent switch, daily limit, campaign share, sync cursor, webhook token) and `MailboxSend` (one row per send: purpose, recipients, idempotency key, campaign queue rows). `Conversation.mailboxId`, `WorkspaceCalendar.mailboxId`, and `MessageDelivery.mailboxId` (with `channelAccountId` now optional). Migration `20261208T1701_mailboxes` copies every Resend email channel account into a Resend mailbox with its sealed credentials unchanged.
- **Dependencies:** `nodemailer` (SMTP and MIME composition), `imapflow` (IMAP), `postal-mime` (parsing incoming mail). Approved Dec 8, 2026. Both socket libraries are in `serverExternalPackages`.
- **Providers:** one `MailboxAdapter` each (`listFolders`, `send`, `sync`, optional `ensurePush`/`stopPush`). Outlook sends MIME through Graph `sendMail` so threading headers survive; Gmail sends raw MIME with the thread id; IMAP mailboxes send by SMTP and append to Sent. Custom servers resolve once, refuse private and metadata addresses, pin the resolved IP (hostname kept for TLS), and require TLS (implicit or mandatory STARTTLS) on standard mail ports only.
- **OAuth:** separate callbacks `/auth/mailboxes/{outlook|google}/callback` on the existing OAuth clients, PKCE, sealed state cookie, owner and workspace re-checked on return. Scopes: Graph `offline_access User.Read Mail.ReadWrite Mail.Send`; Gmail `gmail.modify` (restricted).
- **Incoming mail:** the Neon `mailboxes` schedule (every minute) wakes `POST /api/internal/mailboxes/tick` (bearer `FUNCTIONS_SECRET`), which syncs each connected mailbox with a folder, sends due campaign batches and booking reminders. Graph change notifications (`/webhooks/mailboxes/outlook`, matched by clientState and subscription id) and Gmail Pub/Sub pushes (`/webhooks/mailboxes/google?token=`) trigger an immediate sync; their payloads are never trusted as content. Resend keeps `/webhooks/email`, now routed to the mailbox whose own secret verifies the signature. Messages dedupe on the provider message id (`messages.external_id`).
- **Sending:** `sendFromMailbox` checks status and the rolling 24-hour budget, records the send first (idempotency key, counts at once), then calls the provider. Campaigns use at most their share; 1:1 mail keeps the rest. Campaign sends are queued rows claimed with `FOR UPDATE SKIP LOCKED`; a claim older than ten minutes is retried (at-least-once).
- **Rich email (Dec 10, 2026):** the Inbox and contact email composer sends HTML with a plain-text alternative, Cc, Bcc and a per-email sender name. `Message` gains four nullable columns (`body_html`, `email_cc`, `email_bcc`, `email_from_name`; migration `20261210T1940_message_email_html_cc_bcc`, additive only); `body` keeps the plain-text version, so old messages and other channels are unchanged. The server (`lib/orpc/handlers/outgoing-email-compose.ts`) fills merge fields for the one contact in HTML mode (values escaped), sanitizes with `lib/email/email-html.ts` (allow-list over the blog sanitizer), and writes the text version; the thread sanitizes again on render. Cc and Bcc (at most 10 each) are validated with the shared address schema, are not Do Not Disturb checked (only the contact is), and count against the mailbox budget. Bcc is addressed in the SMTP envelope, or by the `Bcc` header for Gmail and Graph, and never appears in the headers a recipient sees. Bulk email takes HTML and a sender name but no Cc or Bcc.
- **Workflows:** the `sendEmail` extension action runs in the jobs function and calls `POST /api/internal/mailboxes/workflow-send` with an HMAC-SHA256 signature over the body (`FUNCTIONS_SECRET`) and a one-minute expiry.

## 22. Provider and platform boundaries

- **Channels:** `apps/web/lib/channels/providers.ts` owns the typed outbound and attachment-download transports for Telegram, WhatsApp, Messenger, Twilio SMS, and Resend email. Webhook routes verify and parse each vendor's envelope at the edge, then pass the same normalized `{ workspaceId, channel, externalId, providerMessageId, text, attachmentRefs }` input to `handleInboundMessage` in `lib/channels/inbound.ts`. That shared path owns deduplication, tenant-scoped persistence, and conversation behavior. Auth verification mail is separate and remains Neon Auth's responsibility.
- **Object storage:** Web, Functions, and the CORS setup script use `packages/shared/src/s3-config.ts` for endpoint, region, credentials, addressing style and checksum settings. Each runtime owns its own S3 client. Path-style addressing is the default; set `AWS_S3_FORCE_PATH_STYLE=false` in each runtime and the CORS script's environment for a virtual-hosted endpoint. A backend cutover also needs object copying with identical keys, bucket CORS, and upload notifications that invoke ingestion. `neon.ts` still configures the current Neon buckets and trigger.
- **Database:** `packages/db` is the single application data-access boundary, but it is not vendor-neutral. Its Prisma contract and migrations are PostgreSQL-specific; `packages/db/src/client.ts` uses Prisma's Postgres runtime, the pooled `DATABASE_URL`, and the pgvector extension. Replacing Neon while retaining Postgres requires provisioning/configuration and migration validation; replacing PostgreSQL requires a schema/query/vector migration plus adapting every data-access function and proving workspace scoping and transactional behavior. There is no second-driver adapter.
- **Auth:** `apps/web/lib/auth/client.ts` and `server.ts` are the only Neon Auth SDK constructors. Procedures consume their server-side session and derive workspace identity through the existing membership/session rules. Replacing Auth requires an identity/session integration and preserving verified-email, cookie/session, owner-context, and tenant-resolution semantics; it does not justify a no-op auth provider interface now.
- **Jobs and realtime:** Vercel hosts `apps/web` and calls the Neon `jobs` Function over HTTP with `FUNCTIONS_SECRET`; Neon invokes storage/schedule routes using its trigger-invocation header. The Function validates route, method, credentials, and shared Zod request envelopes; durable state stays in `packages/db`, while realtime publication is an authenticated HTTP call to the Cloudflare PartyServer Worker using `REALTIME_PUBLISH_SECRET`. `neon.ts` owns Function, bucket, and trigger declarations; `apps/realtime/wrangler.toml` owns Worker deployment and bindings. Moving a workload requires replacing its platform deployment, secrets, triggers, and cross-runtime HTTP wiring, not implementing a common runtime interface.

- **Server guards (Dec 10, 2026):** turning a feature off now blocks the server path too. The visitor `requestHuman` procedure checks the `chatWidget` flag, and `assertIntegrationsConfigured` (`lib/orpc/feature-guard.ts`) makes every policy write and `updateSocialIntegration` refuse to enable an integration that needs server keys and has none (`unconfiguredIntegrations()` in `handlers/features.ts` is the list). Flags never delete data.
- **Table columns (Dec 10, 2026):** list tables use the shared `components/ui/table-kit` (`useTableColumns`, `ManageFieldsButton`, `ColumnsManager`). The visible set is saved per table in `localStorage` (`systemcraft:table-columns:v1:<tableId>`); contacts and opportunities keep their server-side smart lists. Embedded and dialog tables are left alone.
- **Provider logos and phone frame (Dec 10, 2026):** `components/ui/provider-logo.tsx` renders vendored brand SVGs from `components/ui/assets/providers/` (sources and licences in its README; no new dependency). `components/phone-frame.tsx` is the one phone preview used by snippets, email and QR previews (editor left, phone right).
- **Contacts bulk actions (Dec 10, 2026):** `features/crm/contacts/server/crm-bulk-handler.ts` adds preview and send message, enrol in workflow, set company and create opportunities for up to `CRM_BULK_ACTION_LIMIT` (50) selected contacts. SMS and WhatsApp reach only contacts with an open conversation; starting new threads needs a `packages/db` change.
- **Rich text fields (Dec 10, 2026):** content fields use `components/ui/rich-text` and `lib/rich-text/rich-text.ts` (sanitized HTML, plain-text helpers). Converted: report summary, workflow notes, calendar-widget confirmation, task comments, dashboard note. Still plain or deferred: email signatures, email design blocks, page-builder text blocks.
