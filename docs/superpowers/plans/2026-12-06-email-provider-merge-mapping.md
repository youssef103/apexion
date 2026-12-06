# Email Provider Merge Mapping Implementation Plan

> **For agentic workers:** Implement task by task and use TDD. Do not commit, apply migrations, deploy, or send live campaigns without explicit approval.

**Goal:** Enable safe recipient-dependent campaign merge fields using provider-native personalization and an exact audience derived from explicitly selected CRM contacts.

**Architecture:** Keep mappings per workspace/provider credential (and per audience for Mailchimp), discover provider fields server-side, and translate supported SystemCraft merge tokens into provider-native tags. For tokenized campaigns, validate all contacts before side effects, synchronize mapped values, create an exact campaign audience (or Loops exact-recipient filter), send one provider campaign, and retain/delete persistent temporary audiences through a scheduled cleanup path.

**Tech Stack:** TypeScript strict, Zod, oRPC v2 contract-first, Prisma 8 contract/migrations, Next.js 16, TanStack Query, existing Marketing connector adapters, existing Neon `jobs` Function.

**Spec:** `docs/superpowers/specs/2026-12-06-email-provider-merge-mapping-design.md`

## Global Constraints

- Use only the existing `marketingEmails` workspace feature flag; add no new flag.
- Provider mappings and send operations must be workspace-scoped; `workspaceId` comes only from owner procedure context or trusted internal job context.
- Never expose provider credentials or raw provider errors to the browser.
- Use Zod schemas from `packages/shared`; all reads/writes go through oRPC procedures, not server actions.
- Import across workspace-package boundaries through declared `@systemcraft/*` package exports, never deep relative `packages/*/src` paths.
- Add user-facing copy to both English and Arabic catalogs and run `pnpm i18n:check`.
- Do not add dependencies or services outside `docs/TECH-STACK.md`.
- Do not commit, push, deploy, apply the new migration, or send live campaigns. Development DB apply requires separate explicit approval.

## Review Focus

1. **Duplicate normalized recipient emails:** two selected CRM contacts collapse to one provider recipient; test that the whole send is refused before provider side effects.
2. **Partial/missing recipient data:** any selected contact missing a valid email or mapped value fails the whole tokenized send before audience/campaign creation.
3. **Stale provider mappings:** a deleted/renamed provider field or unsupported token context must block the send rather than emit literal tokens or silently blank values.
4. **Ambiguous send status and scheduled campaigns:** retain persistent audiences until provider status is terminal; test timeout, retry, and scheduled retention.
5. **Concurrent/retried send requests:** the same campaign must not create multiple provider audiences/campaigns or mix recipients across overlapping sends.

---

## File Map

- `packages/shared/src/schemas/marketing.ts`, `packages/shared/src/contracts/marketing.ts`: provider-field and mapping contracts, plus mapping operations.
- `packages/db/src/prisma/contract.prisma`, `packages/db/src/marketing/credentials.ts`, `packages/db/src/marketing/emails.ts`, `packages/db/src/crm.ts`, `packages/db/src/index.ts`: workspace/provider mapping persistence, selected-contact loading, and private campaign audience cleanup metadata.
- `packages/db/migrations/app/<new-migration>/`: add mapping and cleanup metadata columns; generate and review only, do not apply.
- `apps/web/lib/marketing/connectors/types.ts`, `connectors/email/types.ts`, `connectors/fake.ts`, and the four email adapters: provider field discovery, mapped contact updates, campaign audience creation, native token syntax, status, and cleanup operations. `apps/web/lib/marketing/test-send.test.ts` updates connector test doubles for the expanded interface.
- `apps/web/lib/marketing/campaign-merge.ts`: token preflight and provider-native rendering for subject, HTML, and text.
- `apps/web/lib/orpc/handlers/marketing/credentials.ts`, `apps/web/lib/orpc/handlers/marketing/emails.ts`: owner-scoped mapping endpoints and send orchestration.
- `apps/web/components/marketing/emails-screen.tsx`, `apps/web/i18n/messages/en/marketing.json`, `apps/web/i18n/messages/ar/marketing.json`: per-provider settings UI and localized states/copy.
- `apps/web/app/api/internal/email-audience-cleanup/route.ts`, `apps/functions/src/index.ts`, `neon.ts`: authenticated scheduled status/cleanup sweep for provider-created lists/segments.
- Focused tests alongside the schemas, DB helpers, connector adapters, merge compiler, handlers, and cleanup logic.

## Task 1: Mapping and campaign-cleanup persistence

**Files:**

- Modify `packages/shared/src/schemas/marketing.ts`.
- Modify `packages/db/package.json`, `pnpm-lock.yaml`, `packages/db/src/prisma/contract.prisma`, `packages/db/src/marketing/credentials.ts`, and `packages/db/src/marketing/emails.ts`.
- Create tests in `packages/shared/src/schemas/marketing.test.ts` (or its existing email-specific schema test) and `packages/db/src/marketing/credentials.test.ts`, `packages/db/src/marketing/emails.test.ts`.
- Generate a new migration under `packages/db/migrations/app/`.

**Interfaces:**

- `EmailProviderField`: `{ id: string; label: string; type?: string }`.
- `EmailProviderFieldSource`: `{ mode: "catalog"; fields: EmailProviderField[] } | { mode: "manualKey" }`; Customer.io uses `manualKey` because its profile attributes have no account-wide catalog.
- `EmailFieldMapping` is `{ customFieldId: UUID; providerFieldId: string }`; validate `customFieldId` with the existing `idSchema`, bound provider IDs to 255 characters, and make mapping payloads unique by `customFieldId`. Persist `emailFieldMappings` as `{ version: 1, byAudience: Record<"account" | audienceId, EmailFieldMapping[]> }` so multiple Mailchimp audiences remain independent.
- Define strict shared Zod schemas for provider-field catalog/manual-key results and stored mappings; Task 8 adds the oRPC procedures that consume them.
- Add `emailFieldMappings Jsonb @default("{}")` to the existing workspace/provider/email-credential row. Add private `providerSendAttemptId String?`, `providerAudienceId String?`, `providerAudienceKind VarChar(20)?`, `audienceCleanupState VarChar(20) @default("none")`, and `audienceCleanupClaimId String?` to campaigns; do not add these internal fields to the browser campaign output. Cleanup states are `none`, `pending`, `checking`, and `done`.
- `packages/db/src/index.ts` already re-exports `./marketing`, and `packages/db/src/marketing/index.ts` already re-exports credentials/emails; verify the new DB helpers are reachable through that existing export chain without editing the index.
- Add DB functions with these signatures: `getEmailProviderMappings(workspaceId, provider, audienceId?) -> EmailFieldMapping[]`; `saveEmailProviderMappings(workspaceId, provider, audienceId?, mappings) -> EmailFieldMapping[]`; `claimEmailCampaignSend({ workspaceId, campaignId, provider, attemptId }) -> MarketingEmailCampaignRecord | null`; `saveEmailCampaignAudience({ workspaceId, campaignId, attemptId, audience }) -> MarketingEmailCampaignRecord | null`; `listDueEmailAudienceCleanup({ now, staleCheckingBefore, limit }) -> cleanup rows`; `claimEmailAudienceCleanup({ workspaceId, campaignId, attemptId, claimId, staleCheckingBefore }) -> cleanup row | null`; and `finishEmailAudienceCleanup({ workspaceId, campaignId, attemptId, claimId, outcome: "retry" | "done" }) -> boolean`.
- A cleanup row contains `workspaceId`, `campaignId`, `provider`, `providerCampaignId`, `providerSendAttemptId`, `providerAudienceId`, `providerAudienceKind`, `status`, and `scheduledAt`.
- `claimEmailCampaignSend` atomically accepts only `draft`/`failed` campaigns with cleanup state `none`/`done`, moves them to `sending`, and installs a fresh attempt ID. Audience-save and cleanup helpers compare the attempt ID to fence stale requests. `listDueEmailAudienceCleanup` returns at most 50 pending rows plus `checking` rows stale by 10 minutes, but only when local campaign status is `scheduled`, `sent`, or `failed` (never `sending`). Each cleanup claim installs a fresh `audienceCleanupClaimId`; finish/retry updates must match both send-attempt and cleanup-claim IDs and clear the lease token.

- [ ] **Step 1: Write failing schema and DB tests.** Cover UUID custom-field IDs, unique mapping keys, provider ID bounds, required audience scope for Mailchimp mappings, workspace/provider isolation, preservation of mappings when credentials are re-saved, send-claim compare-and-set behavior, cleanup exclusion while status is `sending`, stale send-attempt and stale cleanup-claim fencing, and pending/stale-checking cleanup selection.
- [ ] **Step 2: Run focused tests and verify the expected failures.** Run the shared test file and `pnpm --filter @systemcraft/db test`; failures must be missing schema/data-access behavior, not test setup errors.
- [ ] **Step 3: Add the typed shared schemas and minimal DB persistence.** Declare `@systemcraft/shared` as a workspace dependency of `@systemcraft/db` and import schemas through its package export. Keep mappings separate from encrypted token material; store `{ version: 1, byAudience: { account: [...], [audienceId]: [...] } }` in the credential JSON and strictly validate it when read. Implement the exact signatures and state transitions above; keep cleanup state internal to campaign DB records.
- [ ] **Step 4: Add migration operations and verify the generated migration plan.** Run `pnpm --filter @systemcraft/db migration:plan`; review the operations and update refs/snapshots as required by Prisma 8. Do not run `db:migrate`.
- [ ] **Step 5: Run focused tests, db/shared typecheck, and lint.** Expected: mapping isolation and pending-cleanup tests pass; no generated contract drift.

## Task 2: Shared connector contract and fail-closed defaults

**Files:**

- Modify `apps/web/lib/marketing/connectors/types.ts` and `apps/web/lib/marketing/connectors/email/types.ts`.
- Add fail-closed implementations for new methods to each adapter: `brevo.ts`, `customerio.ts`, `loops.ts`, `mailchimp.ts`.
- Modify `apps/web/lib/marketing/connectors/fake.ts` and update `apps/web/lib/marketing/test-send.test.ts` connector doubles.
- Create `apps/web/lib/marketing/connectors/email/types.test.ts` for the shared unsupported-capability contract.

**Interfaces:**

- Export `EmailProviderUnsupportedError` with stable `code = "email_provider_unsupported"` and no raw provider diagnostics.
- Export `EmailProviderOutcomeUnknownError` with stable `code = "email_provider_outcome_unknown"`; use it only when a provider create/send may have succeeded but its result cannot be recovered.
- Define `ProviderEmailContact = { email: string; userId: string; firstName: string | null; lastName: string | null; attributes: Record<string, string | number | boolean | null> }` and `CampaignAudience = { type: "resource"; kind: "list" | "segment"; id: string } | { type: "filter"; filter: { match: "any"; conditions: { type: "property"; key: "email"; operator: "equals"; value: string }[] } }`.
- Extend `UpsertContactInput` with optional mapped `attributes` and expose these adapter methods: `listContactFields(input: { audienceId?: string }): Promise<EmailProviderFieldSource>`; `findOrCreateCampaignAudience(input: { campaignId: string; attemptId: string; audienceId?: string; contacts: readonly ProviderEmailContact[] }): Promise<CampaignAudience>`; `findCampaignAudienceByAttemptId(input: { campaignId: string; attemptId: string; audienceId?: string }): Promise<Extract<CampaignAudience, { type: "resource" }> | null>` (read-only; it never creates); `createCampaign(input: CreateCampaignInput & { attemptId: string; audience: CampaignAudience }): Promise<{ providerCampaignId: string }>`; `findCampaignByAttemptId(input: { attemptId: string }): Promise<{ providerCampaignId: string; status: ProviderCampaignStatus } | null>`; `getCampaignStatus(input: { providerCampaignId: string }): Promise<ProviderCampaignStatus>`; `deleteCampaignAudience(audience: Extract<CampaignAudience, { type: "resource" }>): Promise<void>`; and `renderCampaignToken(input: { namespace: "contact" | "custom_fields"; key: string; providerFieldId?: string; fallback?: string; context: "subject" | "text" | "htmlText" | "htmlUrl" }): string | null`.
- `ProviderCampaignStatus` is `"scheduled" | "sending" | "sent" | "failed" | "unknown"`; unrecognized provider states map to `unknown` and never permit cleanup. Loops' filter audience is embedded in the provider campaign and needs no delete call.
- `findOrCreateCampaignAudience` checks for the attempt marker before create and issues at most one create request for the persisted `providerSendAttemptId`. If the create outcome is ambiguous, it may perform read-only lookup once, then throws `EmailProviderOutcomeUnknownError` if no unique resource is recovered; it never retries create.
- The fake connector remains simulated and must not perform HTTP. Existing test-send doubles are updated to satisfy the expanded interface.
- Add typed fail-closed stubs to every adapter until its provider-specific task is complete; stubs throw `EmailProviderUnsupportedError`, never use a provider-wide audience, and do not make HTTP requests. The fake connector remains simulated.

- [ ] **Step 1: Write failing contract and fake-connector tests.** Assert stable unsupported/unknown error codes, read-only audience lookup, simulated fake behavior, no HTTP, and updated test-send connector doubles.
- [ ] **Step 2: Add the interface and fail-closed stubs to the four adapters.** No provider API calls are added in this task.
- [ ] **Step 3: Run connector type tests, test-send tests, typecheck, and lint.** All existing EmailProviderConnector implementations must compile and safe stubs must fail closed.

## Task 3: Mailchimp and Brevo field discovery and merge rendering

**Files:**

- Modify `apps/web/lib/marketing/connectors/email/mailchimp.ts` and `brevo.ts` plus their mocked-fetch tests.
- Update `apps/web/lib/marketing/connectors/email/types.test.ts` to test the shared `unsupportedEmailOperations` helper directly instead of requiring every provider adapter to remain stubbed; assert supported provider behavior in provider-specific tests.

- [ ] **Step 1: Write failing provider-field, status, and merge-render tests.** Cover Mailchimp audience-scoped merge-field tags, Brevo contact-attribute catalog, standard contact tokens, custom-field tokens, supported/unsupported fallback and contexts, malformed provider payloads, and conservative campaign-status normalization.
- [ ] **Step 2: Implement field discovery, native token rendering, and status normalization only.** Keep all audience and campaign creation/cleanup methods fail-closed for this task; later tasks implement those lifecycles.
- [ ] **Step 3: Update `types.test.ts` to test the shared unsupported helper, then run its focused test and both adapter tests.** All HTTP is mocked; no credentials are used.

## Task 4: Mailchimp campaign audience lifecycle

**Files:**

- Modify `apps/web/lib/marketing/connectors/email/mailchimp.ts` and its mocked-fetch test.

- [ ] **Step 1: Write failing Mailchimp lifecycle tests** for parent-audience-scoped static-segment creation, exact selected-member verification, attempt-marker read-only recovery, attempt-marked campaign creation/recovery/status, and static-segment deletion without deleting provider contacts.
- [ ] **Step 2: Implement the Mailchimp lifecycle.** Create at most one segment per persisted attempt; after ambiguous outcomes, only perform read-only recovery and throw `EmailProviderOutcomeUnknownError` if the result remains unclear.
- [ ] **Step 3: Run focused Mailchimp lifecycle tests and lint.** All HTTP is mocked.

## Task 5: Brevo campaign audience lifecycle

**Files:**

- Modify `apps/web/lib/marketing/connectors/email/brevo.ts` and its mocked-fetch test.

- [ ] **Step 1: Write failing Brevo lifecycle tests** for folder lookup/lowest-ID selection, temporary-list creation and exact membership, attempt-marker read-only recovery, attempt-marked campaign create/recovery/status, and list deletion without deleting provider contacts.
- [ ] **Step 2: Implement the Brevo lifecycle.** Lists require a folder; use the lowest numeric existing folder ID and refuse if none exists. Create a dedicated uniquely named list for the send. Unknown create/send outcomes remain locked and never trigger another create.
- [ ] **Step 3: Run focused Brevo lifecycle tests and lint.** All HTTP is mocked.

## Task 6: Customer.io connector support

**Files:**

- Modify `apps/web/lib/marketing/connectors/email/customerio.ts` and its mocked-fetch test.

- [ ] **Step 1: Write failing Customer.io tests** for manual attribute keys, modern private-key auth, temporary manual-segment creation/addition, paginated exact membership verification, read-only audience recovery, status mapping, and segment deletion.
- [ ] **Step 2: Implement Customer.io operations.** Refuse if Track/API authorization or full membership verification fails; never fall back to provider-wide lists or delete provider contact records.
- [ ] **Step 3: Run focused Customer.io tests and lint.** All HTTP is mocked; no credential is used.

## Task 7: Loops connector support

**Files:**

- Modify `apps/web/lib/marketing/connectors/email/loops.ts` and its mocked-fetch test.

- [ ] **Step 1: Write failing Loops tests** for contact-property discovery, exact-email campaign filters and size caps, attempt-marked campaign create/recovery/status, native syntax, and absence of persistent-audience cleanup.
- [ ] **Step 2: Implement Loops operations.** Target only the normalized selected email set through the campaign-level filter; refuse oversized or unsupported filters and never fall back to a provider-wide list.
- [ ] **Step 3: Run focused Loops tests and lint.** All HTTP is mocked; no credential is used.

## Task 8: Provider-specific mapping APIs and settings UI

**Files:**

- Modify `apps/web/lib/orpc/handlers/marketing/credentials.ts` and `packages/shared/src/contracts/marketing.ts`.
- Modify `apps/web/components/marketing/emails-screen.tsx`.
- Modify English and Arabic `marketing.json` catalogs.
- Create focused settings/mapping logic tests beside the UI helpers.

**Interfaces:**

- `emailProviderFields({ provider, audienceId? }) -> EmailProviderFieldSource` fetches fields server-side using the workspace credential or identifies a manual-key provider.
- `emailProviderMappings.get({ provider, audienceId? }) -> mappings`; `.save({ provider, audienceId?, mappings }) -> mappings` validates that field IDs are available from the selected provider/audience.
- Every operation checks `marketingEmails` and uses owner context; secrets never enter query keys, inputs, outputs, or logs.

- [ ] **Step 1: Write failing tests for field-list and mapping handlers.** Cover feature-flag denial, disconnected provider, workspace scoping, Mailchimp audience requirements, rejection of provider IDs not returned for the selected scope, and invalid Customer.io manual attribute keys.
- [ ] **Step 2: Run the focused contract/handler tests and verify expected failures.**
- [ ] **Step 3: Implement the handlers using connector methods and DB persistence.** Return generic/localized errors, not raw provider diagnostics.
- [ ] **Step 4: Add a settings action per connected provider in the Emails area.** Show SystemCraft custom fields as rows, provider fields as targets, Mailchimp audience selection, Customer.io manual attribute-key inputs with helper text, refresh, save, loading/empty/error/retry states, and a clear no-fields state. Keep API keys server-side.
- [ ] **Step 5: Add matching en/ar strings and test both directions.** Run `pnpm i18n:check`; test selection, save, refresh, and failure states without mutating provider data.

## Task 9: Token preflight and native campaign rendering

**Files:**

- Modify `apps/web/lib/marketing/campaign-merge.ts` and its tests.
- Use the provider renderer contract from Task 2, implemented in Tasks 3–6.

**Interfaces:**

- Add a pure helper that accepts `CampaignContent`, provider ID, selected mapping set, provider field catalog, and workspace custom values; returns either a fully transformed content object or a typed refusal.
- The helper resolves workspace custom values in SystemCraft, translates only mapped contact/custom-field tokens into native provider tags, and never leaves malformed, unknown, or unsupported recipient tokens in output. It refuses unsafe URL contexts and provider recipient filters that exceed that provider's documented size limit.

- [ ] **Step 1: Write failing tests for each token namespace in subject, text, HTML text, and URL positions.** Cover valid mapped field, absent mapping, stale provider field, unknown token, malformed braces, fallback supported/unsupported, unsafe URL context, provider recipient-filter size cap, and literal-token absence.
- [ ] **Step 2: Run `apps/web/lib/marketing/campaign-merge.test.ts` and verify the expected failures.**
- [ ] **Step 3: Implement the pure preflight/translation helper using shared merge-token parsing and connector renderers.** Preserve URL-safety rules and existing custom-value resolution.
- [ ] **Step 4: Re-run merge tests and lint.** Expected: no successful output contains an unresolved `{{...}}` recipient token.

## Task 10: Exact-recipient campaign send orchestration

**Files:**

- Modify `apps/web/lib/orpc/handlers/marketing/emails.ts`.
- Modify `packages/db/src/marketing/emails.ts` and `packages/db/src/crm.ts` for atomic state transitions and workspace-scoped selected-contact reads; create/extend `packages/db/src/crm.test.ts`.
- Add handler tests beside existing marketing handler tests or create `apps/web/lib/orpc/handlers/marketing/emails.test.ts` using injected/mocked DB and provider operations.

**Interfaces:**

- `claimEmailCampaignSend({ workspaceId, campaignId, provider, attemptId: crypto.randomUUID() })` atomically moves an eligible draft/known-failed attempt to `sending` and rejects duplicate/concurrent claims.
- Add `listContactsByIds(workspaceId, contactIds)` returning only those active workspace contacts, including their mapped custom values. It does not call `listContacts` for the whole workspace.
- Tokenized send uses only `contactIds`, rejects `listOrSegmentId`, duplicate normalized emails, missing emails, and incomplete mapping preflight before any provider mutation.
- Before campaign creation, update/create only the selected provider contacts with mapped fields, then `findOrCreateCampaignAudience` for that exact set. Persist persistent audience ID/kind immediately; pass only that audience/filter to campaign creation. If `EmailProviderOutcomeUnknownError` occurs, retain local status `sending` and forbid another send attempt; recovery must use read-only attempt-marker lookups.

- [ ] **Step 1: Write failing handler tests.** Include no provider side effects on preflight failure, no campaign creation for list/segment token sends, duplicate email refusal, partial contact lookup refusal, mapped attributes sync, exact audience targeting, failure-state behavior, idempotent concurrent calls, and no create/send retry after an unknown outcome.
- [ ] **Step 2: Run the focused handler tests and verify failures occur at the current refusal/targeting behavior.**
- [ ] **Step 3: Implement preflight before external side effects.** Resolve contacts by `workspaceId` plus selected IDs, reject missing contacts, invalid emails and duplicate normalized addresses, apply the provider-native merge helper, and atomically claim the campaign.
- [ ] **Step 4: Implement provider sync/audience/campaign sequencing.** Sync only explicit contacts and mapped values; persist campaign-audience references before provider campaign send. Do not mark the campaign sent until provider send succeeds; preserve the send claim/resources if provider status is ambiguous. `EmailProviderOutcomeUnknownError` never triggers a new create or send attempt; recovery uses only `findCampaignAudienceByAttemptId` and `findCampaignByAttemptId`.
- [ ] **Step 5: Run focused handler, CRM DB, and connector tests.** Expected: existing non-personalized audience behavior remains unchanged; tokenized sends target exactly the selected contact set or refuse before sending.

## Task 11: Scheduled audience status and cleanup

**Files:**

- Add `apps/web/app/api/internal/email-audience-cleanup/route.ts` (or the existing internal-route equivalent) protected with a timing-safe `FUNCTIONS_SECRET` check.
- Modify `apps/functions/src/index.ts` and `neon.ts` to run a periodic cleanup trigger using the existing `jobs` Function.
- Extend `packages/db/src/marketing/emails.ts` pending-audience query/claim helpers and tests.
- Add route/function tests with mocked provider status and cleanup operations.

**Interfaces:**

- The scheduled job authenticates to the internal web endpoint with the existing `FUNCTIONS_SECRET`; the endpoint selects bounded pending campaigns and stale `sending` attempts, resolves provider credentials server-side, uses only read-only attempt-marker lookups to recover missing provider IDs, checks provider status, and deletes only a temporary audience for terminal campaigns.
- `scheduled`, `sending`, timeout, provider error, or unknown states retain the audience and schedule a retry. `sent`/terminal `failed` states are eligible for cleanup. If a create result cannot be recovered, leave the attempt unknown and never issue another create. Cleanup is idempotent; completed cleanup is recorded.

- [ ] **Step 1: Write failing tests for unauthorized calls, batch bounds, nonterminal retention, terminal cleanup, cleanup retry, stale send-attempt ID recovery, missing/ambiguous marker matches, duplicate trigger, and never deleting provider contacts.**
- [ ] **Step 2: Run route/function tests and confirm expected failures.**
- [ ] **Step 3: Implement the signed internal route and DB claim/complete lifecycle.** Keep the route server-only and avoid logging credentials or contact payloads.
- [ ] **Step 4: Register a `*/5 * * * *` cleanup schedule in the existing Neon `jobs` configuration.** Do not deploy it.
- [ ] **Step 5: Run cleanup tests and inspect the planned Neon function configuration.** Expected: scheduled/unknown campaigns retain their audience; only terminal persistent audiences are deleted.

## Task 12: Full verification and safe browser QA

- [ ] Run focused provider adapter, merge compiler, handler, DB, and cleanup tests.
- [ ] Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm i18n:check`, and `pnpm build`.
- [ ] Review the generated migration and `pnpm --filter @systemcraft/db migration:plan`; do not apply it without explicit approval.
- [ ] Browser-check mapping setup in English and Arabic/RTL and test provider adapters using mocked/simulated delivery only. Do not send a real campaign.
- [ ] Update `docs/SITES-BUILDERS-REMAINING-WORK.md` with completed scope and provider limitations.
- [ ] Review the final diff and run the required graph-change analysis before any later commit; do not commit as part of this plan.
