#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f0e238b0e6d8d80b1b8fb0eae0203115951790b1feed635d122414ec4937ade7/contract';
import endContract from '../../snapshots/f0e238b0e6d8d80b1b8fb0eae0203115951790b1feed635d122414ec4937ade7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ac3a43e7faeb6c1c729b21af108ae4c3dca64a053172183d5b23bc9b9ca39fe9/contract';
import startContract from '../../snapshots/ac3a43e7faeb6c1c729b21af108ae4c3dca64a053172183d5b23bc9b9ca39fe9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'workflow_versions',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('document', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workflow_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_versions',
        constraint: 'workflow_versions_workflow_id_number_key',
        columns: ['workflow_id', 'number'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_versions',
        index: 'workflow_versions_workflow_id_created_at_idx_0c6207bd',
        columns: ['workflow_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_versions',
        index: 'workflow_versions_workflow_id_idx_b4eb7c18',
        columns: ['workflow_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflow_versions',
        index: 'workflow_versions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_versions',
        foreignKey: {
          name: 'workflow_versions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_versions',
        foreignKey: {
          name: 'workflow_versions_workflow_id_fkey',
          columns: ['workflow_id'],
          references: { schema: 'public', table: 'workflows', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
