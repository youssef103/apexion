#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4717ce14df90578a2e2c717b926fea18f27ad412dfabc82afb2cb8a30e194d24/contract';
import endContract from '../../snapshots/4717ce14df90578a2e2c717b926fea18f27ad412dfabc82afb2cb8a30e194d24/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/56e24b1a6443e529612b711891479e67c94c2cc1594c5703d4c3717fb3928b14/contract';
import startContract from '../../snapshots/56e24b1a6443e529612b711891479e67c94c2cc1594c5703d4c3717fb3928b14/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'workflow_enrollments',
        columns: [
          col('contact_key', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('finished_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('started_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflow_enrollments_status_check_7f193e16',
            "\"status\" IN ('active', 'completed', 'stopped')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_folders',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_jobs',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('completed_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('enrollment_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('idempotency_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('payload', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('run_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('run_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('queued'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflow_jobs_kind_check_e71225da',
            "\"kind\" IN ('enroll', 'execute', 'wait')",
          ),
          checkExpression(
            'workflow_jobs_status_check_eb117ea8',
            "\"status\" IN ('queued', 'running', 'completed', 'failed')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_logs',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('message', 'character varying(500)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('run_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('step_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('step_name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflow_logs_status_check_b08a60b2',
            "\"status\" IN ('ran', 'skipped', 'failed', 'waiting')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_runs',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('context', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('current_step_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('enrollment_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('finished_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('started_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('running'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflow_runs_status_check_75ca81e1',
            "\"status\" IN ('running', 'waiting', 'completed', 'failed', 'stopped')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_snapshots',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('document', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('version', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflow_step_results',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('idempotency_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('output', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('run_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('step_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'workflows',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('document', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('published_version', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('version', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflows_status_check_e888e82e',
            "\"status\" IN ('draft', 'published')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('workflows', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_folders',
        constraint: 'workflow_folders_workspace_id_name_key',
        columns: ['workspace_id', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_jobs',
        constraint: 'workflow_jobs_idempotency_key_key',
        columns: ['idempotency_key'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_snapshots',
        constraint: 'workflow_snapshots_workflow_id_version_key',
        columns: ['workflow_id', 'version'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_step_results',
        constraint: 'workflow_step_results_run_id_step_id_idempotency_key_key',
        columns: ['run_id', 'step_id', 'idempotency_key'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflows',
        constraint: 'workflows_workspace_id_name_key',
        columns: ['workspace_id', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_enrollments',
        index: 'workflow_enrollments_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_enrollments',
        index: 'workflow_enrollments_workflow_id_started_at_idx_984c99bf',
        columns: ['workflow_id', 'started_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_enrollments',
        index: 'workflow_enrollments_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_folders',
        index: 'workflow_folders_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_jobs',
        index: 'workflow_jobs_run_id_idx_61d39f90',
        columns: ['run_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_jobs',
        index: 'workflow_jobs_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_jobs',
        index: 'workflow_jobs_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_jobs',
        index: 'workflow_jobs_workspace_id_status_run_at_idx_76f69fd1',
        columns: ['workspace_id', 'status', 'run_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_logs',
        index: 'workflow_logs_run_id_idx_61d39f90',
        columns: ['run_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_logs',
        index: 'workflow_logs_workflow_id_created_at_idx_0c6207bd',
        columns: ['workflow_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_logs',
        index: 'workflow_logs_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_logs',
        index: 'workflow_logs_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_runs',
        index: 'workflow_runs_enrollment_id_idx_dc6ffefd',
        columns: ['enrollment_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_runs',
        index: 'workflow_runs_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_runs',
        index: 'workflow_runs_workflow_id_started_at_idx_984c99bf',
        columns: ['workflow_id', 'started_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_runs',
        index: 'workflow_runs_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_snapshots',
        index: 'workflow_snapshots_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_snapshots',
        index: 'workflow_snapshots_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_snapshots',
        index: 'workflow_snapshots_workspace_id_workflow_id_idx_45c3301f',
        columns: ['workspace_id', 'workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_step_results',
        index: 'workflow_step_results_run_id_idx_61d39f90',
        columns: ['run_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_step_results',
        index: 'workflow_step_results_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_step_results',
        index: 'workflow_step_results_workspace_id_run_id_idx_34dbe692',
        columns: ['workspace_id', 'run_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflows',
        index: 'workflows_folder_id_idx_61252c35',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflows',
        index: 'workflows_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflows',
        index: 'workflows_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_enrollments',
        foreignKey: {
          name: 'workflow_enrollments_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_enrollments',
        foreignKey: {
          name: 'workflow_enrollments_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_folders',
        foreignKey: {
          name: 'workflow_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_jobs',
        foreignKey: {
          name: 'workflow_jobs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_jobs',
        foreignKey: {
          name: 'workflow_jobs_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_jobs',
        foreignKey: {
          name: 'workflow_jobs_run_id_fkey',
          columns: ['run_id'],
          references: { schema: 'public', table: 'workflow_runs', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_logs',
        foreignKey: {
          name: 'workflow_logs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_logs',
        foreignKey: {
          name: 'workflow_logs_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_logs',
        foreignKey: {
          name: 'workflow_logs_run_id_fkey',
          columns: ['run_id'],
          references: { schema: 'public', table: 'workflow_runs', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_runs',
        foreignKey: {
          name: 'workflow_runs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_runs',
        foreignKey: {
          name: 'workflow_runs_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_runs',
        foreignKey: {
          name: 'workflow_runs_enrollment_id_fkey',
          columns: ['enrollment_id'],
          references: { schema: 'public', table: 'workflow_enrollments', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_snapshots',
        foreignKey: {
          name: 'workflow_snapshots_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_snapshots',
        foreignKey: {
          name: 'workflow_snapshots_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_step_results',
        foreignKey: {
          name: 'workflow_step_results_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_step_results',
        foreignKey: {
          name: 'workflow_step_results_run_id_fkey',
          columns: ['run_id'],
          references: { schema: 'public', table: 'workflow_runs', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflows',
        foreignKey: {
          name: 'workflows_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflows',
        foreignKey: {
          name: 'workflows_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'workflow_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
