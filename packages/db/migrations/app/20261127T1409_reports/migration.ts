#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3309e03cc9e50d5b5e82bf427176c067900c7d6cf1badb146f36c47c9a84b660/contract';
import endContract from '../../snapshots/3309e03cc9e50d5b5e82bf427176c067900c7d6cf1badb146f36c47c9a84b660/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bf18e66de8c1a52d31d2133f78ac8baa38b19dfd6f03f09a2e33dda8a174c606/contract';
import startContract from '../../snapshots/bf18e66de8c1a52d31d2133f78ac8baa38b19dfd6f03f09a2e33dda8a174c606/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'reports',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_by', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('date_range', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('page_properties', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('pages', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('permissions', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('schedule', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('summary', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'reports',
        index: 'reports_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'reports',
        index: 'reports_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'reports',
        foreignKey: {
          name: 'reports_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
