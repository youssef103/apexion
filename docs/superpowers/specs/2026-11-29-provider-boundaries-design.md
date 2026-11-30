# Provider boundaries design

## Intent

Make future provider additions and replacements less invasive without migrating providers or changing product behavior now. Make adding a functional workflow trigger or action a small, documented extension rather than a scattered set of unrelated edits. Keep current integrations operational and avoid a generic plugin framework.

## Why

Provider-specific behavior currently reaches into core workflows. Voice adapters already demonstrate a useful registry pattern, while Google Calendar, AI access, auth/session resolution, channel delivery, email, and Neon services have different degrees of coupling. Clear, small seams should make future changes easier to estimate, test, and contain.

## Goals

- Preserve current behavior, persisted data, credentials, APIs, and deployment topology.
- Separate provider protocol details from shared domain workflows where a meaningful stable contract exists.
- Make provider selection/configuration explicit at the boundary, not scattered through business logic.
- Add focused contract tests that verify current implementations satisfy their boundary.
- Document which choices are intentionally fixed and what a future provider would need to implement.
- Centralize functional workflow-node metadata (kind, category, label, description, configuration fields/defaults) so schema, catalogs, node editor, and AI drafting stay aligned.
- Keep side-effectful workflow action handlers and domain-event trigger producers explicit in their runtime apps, with exhaustive typing and a contributor checklist.

## Non-goals

- Add support for another calendar, AI, auth, email, database, storage, runtime, or channel vendor.
- Migrate data, credentials, OAuth scopes, deployment targets, or database schemas solely for portability.
- Build a universal provider SDK, dynamic plugin loader, marketplace, or user-selectable provider UI.
- Add a plugin marketplace, runtime-loaded workflow extensions, or allow workspace-authored code to register executable actions.
- Change PRD behavior or expand its v1 product scope. In particular, Google Calendar remains the only booking provider.

## Design decisions

1. **Use capability-sized contracts.** Define interfaces around domain operations actually consumed (for example calendar availability and event lifecycle), not vendor SDKs or generic CRUD.
2. **Keep one implementation simple.** A boundary may have one implementation; avoid registries/configuration machinery unless selection is already a real requirement.
3. **Preserve the current providers.** Google Calendar, current AI Gateway and AI SDK integrations, Neon Auth, Neon Postgres/Object Storage/Functions, Telegram, WhatsApp, Messenger, SMS, the configured email channel provider, and existing deployment targets remain the implementations.
4. **Do not abstract infrastructure by name alone.** Keep database access centralized in `packages/db`; introduce only narrow seams where runtime consumers currently couple to Neon-specific APIs. Auth keeps the current owner/session context contract. Hosting remains deployment configuration, not a fake runtime adapter.
5. **Separate channel transport from conversation behavior.** Normalize provider webhook payloads and delivery outcomes at the channel edge; keep workspace scoping and conversation state transitions in the existing domain flow.
6. **Keep secrets server-side and encrypted as they are today.** Provider metadata may be exposed, credentials may not. Do not loosen origin validation, webhook verification, tenant scoping, or failure-closed behavior.
7. **Ship the work in independently verifiable phases.** Calendar, AI/voice, channels/email, and platform boundaries each get their own implementation plan and test cycle; do not make unrelated migrations in one step.

8. **Workflow nodes have one metadata source, separate behavior hooks.** Functional node metadata is declared once and consumed by node-kind validation, catalogs, editor configuration, defaults, and AI draft allowlists. Action side effects remain in `apps/functions`; a new action adds one typed executor case and tests. A trigger remains connected at its domain event producer; a new trigger adds one typed definition and one producer hook. Those hooks are necessarily runtime/domain-specific and are not hidden behind a generic plugin system.

## Scope clarifications

- Phase 3 covers the existing connected conversation channels: Telegram, WhatsApp, Messenger, SMS, and email. The widget remains its own first-party path. Auth verification mail is separate from email-channel delivery; no transactional email provider is added in this work.
- Phase 4 reviews all requested platform edges: Neon database access, object storage, background jobs, and Neon Auth. It also records the Vercel/Cloudflare/Neon runtime split, but does not create a generic runtime abstraction; deployment portability is documented until a second target exists.
- AI/model metadata remains internal to provider selection and model construction. Existing API schemas and dashboard behavior do not change in this refactor.
- Database access remains centralized in `packages/db`. No second database driver or data migration is part of this work; if there is no useful seam that can be tested without an alternate backend, document the coupling rather than add a no-op wrapper.

## Constraints

- Follow `AGENTS.md`, `docs/PRD.md`, `docs/TECH-STACK.md`, and `CONTEXT.md`; where these conflict, the repository precedence rules apply.
- TypeScript strict; no `any`; validate external inputs at boundaries.
- No new dependencies or services without approval.
- Every workspace database access remains scoped by required `workspaceId` from trusted procedure context.
- Save durable data before publishing real-time events; Postgres remains the source of truth.
- No UI copy changes are expected. If a phase changes user-facing copy, update both English and Arabic catalogs and run `pnpm i18n:check`.
- Preserve Google Calendar-only product behavior and existing safety/error semantics.

## Suggested phase order

1. Workflow-node definition registry and contributor contract, preserving all existing workflow behavior.
2. Calendar provider boundary around the booking service's actual calendar operations; keep Google-only configuration and token lifecycle.
3. AI and voice boundary review: retain the existing voice registry, isolate chat and embedding provider construction, and normalize provider/model metadata internally without changing model behavior or API contracts.
4. Channel and email boundaries: separate Telegram, WhatsApp, Messenger, SMS, and email transport from normalized conversation operations; keep channel email distinct from Neon Auth verification email.
5. Platform seams: review Neon-specific database, object storage, background job, and auth integration edges; preserve `packages/db` as the single data-access layer. Document runtime deployment coupling rather than adding a fake runtime adapter.

## Acceptance

- Existing provider behavior and public API contracts remain unchanged.
- Existing workflow documents remain valid and run identically; functional node metadata is derived from the new registry, and test coverage prevents registry/catalog/field drift.
- A contributor can add a workflow action or trigger using the new extension contract; the remaining runtime-specific behavior hook is explicit and covered by tests.
- Provider-specific code is behind small typed boundaries at the selected seams.
- Focused tests verify the current implementation and failure semantics at each changed seam.
- `pnpm typecheck`, `pnpm lint`, and relevant package tests pass; run `pnpm build` if routing, config, or dependencies change.
- The final change lists which seams are genuinely replaceable and which remain intentionally vendor-specific.
