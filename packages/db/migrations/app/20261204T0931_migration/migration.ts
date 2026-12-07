#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/81a889b2e5116aec4b6ffbe09ccd6ed7f1ea98286381e4ba86972572bd92e4e2/contract';
import endContract from '../../snapshots/81a889b2e5116aec4b6ffbe09ccd6ed7f1ea98286381e4ba86972572bd92e4e2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/45c26821fc6bab942d7a376b2cd3716d60f7217e8dba8792192c50f94cc82a66/contract';
import startContract from '../../snapshots/45c26821fc6bab942d7a376b2cd3716d60f7217e8dba8792192c50f94cc82a66/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'calendar_blocks',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('end_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('start_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'calendar_blocks',
        index: 'calendar_blocks_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'calendar_blocks',
        index: 'calendar_blocks_workspace_id_start_at_idx_e10331ed',
        columns: ['workspace_id', 'start_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'calendar_blocks',
        foreignKey: {
          name: 'calendar_blocks_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
