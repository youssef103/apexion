# Workflow review, trash, and test behavior

## Intent

Make the workflow list's **Needs review** and **Deleted** tabs real workflow
states, and make **Test workflow** evaluate the graph currently open in the
builder without saving or executing its actions.

## Requirements

### Review

- A newly created workflow from a regular workspace member starts as needing
  review. This applies to blank, template, and AI-created workflows.
- “Regular workspace member” is the existing workspace member role `member`;
  do not create or alter workspace roles.
- Store the creator user id for new workflows; existing rows keep a null
  creator and are not retroactively marked for review.
- A member may edit or trash only their own pending-review workflows. Owners
  and admins may edit or trash any active workflow.
- A member cannot publish, approve, restore, or edit another member's workflow.
- Owner and admin creations do not require review.
- Only a workspace owner or admin may accept a workflow for review.
- Acceptance clears the review requirement but leaves the workflow in Draft;
  publishing remains a separate action.
- Existing workflows are not retroactively marked for review. Editing an
  already accepted workflow does not re-open review in this scope.
- All workflows includes active workflows, including those pending review;
  Needs review filters active workflows by the review flag. The row presents
  Needs review separately from the workflow's Draft/Published status.

### Trash

- Deleting moves the workflow to a recoverable trash; it does not delete the
  workflow or its snapshots, versions, enrollments, runs, logs, or jobs.
- The existing workspace/name uniqueness constraint remains in effect while a
  workflow is trashed, so its name stays reserved.
- Deleted workflows are excluded from All and Needs review, and shown under
  Deleted.
- Restore clears the deletion marker while preserving Draft/Published status
  and review state.
- A trashed published workflow stops receiving new trigger enrollments. Jobs
  already enqueued before deletion may finish. Restoring it resumes new
  enrollments.
- Only a workspace owner or admin may restore a workflow, because restoring a
  published workflow re-enables new enrollments.
- Normal get/edit/test/webhook paths treat trashed workflows as unavailable;
  the dedicated restore operation can still find them.
- Permanent deletion and automatic retention cleanup are out of scope.
- Repeating trash or restore after the workflow is already in that state is a
  successful no-op.

### Test workflow

- Test workflow simulates the current editor document, including unsaved edits.
- It continues to use fake test-contact data and must not execute real actions,
  write CRM data, enqueue workflow jobs, or save the document.
- The workflow id remains workspace-authorized; the submitted document is
  validated before simulation.

## Non-goals

- No new workspace roles, invitations, retention policy, bulk trash actions,
  or permanent deletion.
- No real execution or side effects from Test workflow.
- No re-review requirement for edits to a workflow already accepted.

## Constraints

- Preserve existing `draft | published` workflow status; review and trash are
  independent state.
- Keep database reads and writes in `packages/db`, scoped by `workspaceId` from
  procedure context.
- Do not add RLS or server actions.
- Generate and verify migrations against the development branch only; do not
  deploy or alter production.
- Do not clean up dev database records as part of verification.
