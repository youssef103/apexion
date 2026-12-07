#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/00c5c675235586cdbd5c983d996358b6a0c0f7ad5f9d3b0fcbebf3b136333b1d/contract';
import endContract from '../../snapshots/00c5c675235586cdbd5c983d996358b6a0c0f7ad5f9d3b0fcbebf3b136333b1d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f970907c3a7a1026d432778c9f354d3e874859f89f3c29d90a913049aa8f2ee7/contract';
import startContract from '../../snapshots/f970907c3a7a1026d432778c9f354d3e874859f89f3c29d90a913049aa8f2ee7/contract.json' with { type: 'json' };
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
