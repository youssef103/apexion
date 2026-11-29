import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("workflow folder references and deletion counts are workspace scoped", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /WorkflowFolder\.select\("id"\)\s*\.where\(\{ id: folderId, workspaceId \}\)/,
  );
  assert.match(
    source,
    /await assertWorkflowFolder\(workspaceId, input\.folderId\)/g,
  );
  assert.match(source, /\.where\(\{ folderId: id, workspaceId \}\)/);
});

test("abandoned workflow jobs are selected by an expiring claim", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const claim = source
    .slice(
      source.indexOf("export async function claimWorkflowJobs"),
      source.indexOf("export async function completeWorkflowJob"),
    )
    .replace(/\s+/g, " ");
  assert.match(claim, /status\.in\(\["queued", "running"\]\)/);
  assert.match(claim, /runAt\.lte\(now\)/);
  assert.match(claim, /runAt: leaseUntil/);
  assert.match(claim, /status: row\.status, revision: row\.revision/);
});

test("workflow list fetches enrollment counts once for the requested page", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const list = source.slice(
    source.indexOf("export async function listWorkflows"),
    source.indexOf("function countNodes"),
  );
  assert.match(list, /await enrollmentCounts\(\s*workspaceId,\s*page\.map\(/);
  assert.match(list, /totalEnrolled: counts\?\.totalEnrolled \?\? 0/);
  assert.match(list, /activeEnrolled: counts\?\.activeEnrolled \?\? 0/);
  assert.match(source, /FROM workflow_enrollments\s+WHERE workspace_id =/);
  assert.match(source, /GROUP BY workflow_id/);
});

test("unfiltered workflow pagination and its total share a database snapshot", () => {
  const source = readFileSync(
    new URL("./workflows.ts", import.meta.url),
    "utf8",
  );
  const page = source.slice(
    source.indexOf("async function unfilteredWorkflowPage"),
    source.indexOf("export async function listWorkflows"),
  );
  assert.match(
    page,
    /SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY/,
  );
  assert.match(page, /SELECT count\(\*\) AS total FROM workflows/);
  assert.match(page, /await tx\.query\(count\)/);
  assert.match(page, /w\.createdAt\.desc\(\).*w\.id\.desc\(\)/);
  assert.match(page, /\.limit\(limit\)\s*\.offset\(offset\)/);
  assert.match(page, /if \(offset >= total\) return \{ page: \[\], total \}/);
});
