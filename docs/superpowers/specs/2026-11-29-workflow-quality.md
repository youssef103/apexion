# Workflow builder quality and performance

## Intent

Make workflow editing and run diagnosis feel reliable and responsive, especially for workflows with many steps or runs with long histories. Keep the existing SystemCraft dashboard style and workflow execution model.

## Evidence and current behavior

- `packages/db/src/workflows.ts:listLogs` fetches every matching log row and slices the requested page in application memory.
- `apps/web/components/workflows/use-workflow-step-status.ts` polls while a run is active, then loads every page of the latest run's logs to derive canvas state.
- The canvas already memoizes derived React Flow nodes, but a new status snapshot can invalidate all step-node data; measure this before optimizing it further.
- The builder has save, autosave, publish, graph validation, and run-failure details. Improve their clarity and coverage rather than replacing these flows.
- Workflow log records currently do not include execution duration or attempt number.

## Requirements

1. Log list queries must page in Postgres, return a correct total, use deterministic ordering (`createdAt` plus `id`), and remain scoped by workspace and workflow, optionally run.
2. Live canvas feedback must use a bounded status response; polling must not reload the full run history. Full logs load on demand and remain paginated.
3. Preserve current-run status semantics: prior successes stay checked when another step fails, successful retries clear prior failures, and the active step/edge remain accurate.
4. Persist bounded per-step duration and attempt metadata for new execution logs; old logs must remain readable. Show available timing, attempt, result, and actionable error details in the run history.
5. Before publish, surface actionable, node-linked issues. Block only confirmed structural/runtime blockers; report unreachable steps or incomplete optional configuration as warnings unless the action's required-input metadata proves they cannot execute. Keep draft editing available and do not change execution rules.
6. Make dirty/saving/saved/failed state and unsaved-navigation risk clear. Keep the existing autosave and version-conflict behavior.
7. Keep canvas interactions responsive. Make further React Flow optimization only when a before/after profile identifies the expensive render work.

## Constraints and non-goals

- Follow `AGENTS.md`, `docs/PRD.md`, `docs/TECH-STACK.md`, `docs/DESIGN.md`, and `CONTEXT.md`; no dependencies, deployments, or commits.
- Keep workflow reads/writes contract-first through oRPC and workspace-scoped in the DB layer.
- Add or change UI copy in both English and Arabic and preserve sentence case.
- Do not parallelize the job worker, redesign the dashboard, add compliance/quotas, or claim performance gains without measurements.
- Existing action config schemas intentionally keep fields optional for backward compatibility. Add required-input metadata only after confirming the action's runtime requirement; never turn an uncertain warning into a publish blocker.

## Acceptance

- Regression tests cover server pagination/count/order/scope, bounded status loading, status derivation, execution metadata compatibility, publish preflight, and save-state behavior.
- Playwright verifies a large run can be browsed without loading all history during polling, a failed step exposes details and edit access, publish preflight is actionable, and save/publish states are understandable.
- Run `pnpm typecheck`, `pnpm lint`, `pnpm i18n:check`, package tests, changed-file formatting, and a production build only if routing/config/dependencies are touched.
- Record local before/after request counts and payload sizes for live polling and a representative large workflow; describe them as local results, not production benchmarks.
