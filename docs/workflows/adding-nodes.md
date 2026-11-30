# Adding workflow actions and triggers

Functional workflow nodes use a shared definition registry plus an explicit runtime behavior hook. Deferred GHL catalog entries are presentation-only; do not add them to the executable kind union.

## Add an action

1. Add the action's metadata, configuration fields, defaults, and any publish-time required inputs to `WORKFLOW_ACTION_DEFINITIONS` in `packages/shared/src/workflow-node-definitions.ts`.
2. Add a handler with the same kind key to `WORKFLOW_EXTENSION_ACTION_HANDLERS` in `apps/functions/src/workflow-actions.ts`. The `Record<WorkflowExtensionActionKind, WorkflowActionHandler>` type makes a missing handler a TypeScript error.
3. Use only `workspaceId` passed to the handler and existing workspace-scoped `packages/db` functions. Reuse the step's `idempotencyKey` for external writes so a retry cannot duplicate side effects.
4. Add a Functions test for the handler's success, invalid/empty configuration, and replay behavior as applicable. Add shared tests when adding custom field schemas or defaults.

The registry supplies the kind, type, category, label, description, field-driven editor configuration, defaults, catalog entry, node schema value, AI-draft allowlist, and preflight-required fields. Do not also add the kind to `WORKFLOW_ACTIONS`, the catalog array, or `workflow-fields.generated.ts`.

## Add a trigger

1. Add the trigger's metadata, configuration fields, and defaults to `WORKFLOW_TRIGGER_DEFINITIONS` in `packages/shared/src/workflow-node-definitions.ts`.
2. At the domain event source, call `dispatchWorkflowTriggers` from `apps/web/lib/workflows/dispatch.ts` with the procedure-context `workspaceId`, a valid `WorkflowTriggerKind`, stable `contactKey`, and only the event data the workflow needs.
3. Keep the event enqueue after the source write where possible. The dispatcher writes an idempotent job to Postgres before it kicks the Neon Function worker with `after()`.
4. Add a test for the event producer and verify duplicate delivery reuses the dispatch idempotency key.

The registry supplies the kind, type, catalog entry, field-driven editor configuration, defaults, and AI-draft allowlist. Do not also add the kind to `WORKFLOW_KINDS`, the catalog array, or `workflow-fields.generated.ts`.

## Constraints

- Existing node IDs are persisted in workflow JSONB and immutable; changing one is a data migration, not a rename.
- Only functional kinds belong in the node-kind schema. Deferred entries remain visibly planned and must not be executable.
- Keep provider credentials out of workflow documents, logs, and action results.
- Preserve durable-job retries, revision fencing, and the shared workflow timeout bounds.
