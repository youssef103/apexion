#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/52db22303d4c15606d2d828271fa14dea0a6d668a7c3082dd877b1725c7bdc6e/contract';
import endContract from '../../snapshots/52db22303d4c15606d2d828271fa14dea0a6d668a7c3082dd877b1725c7bdc6e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/171daf611e3fe6f2ad1b75e3ed6caf99e167e4fc07db0eacab1a39014b6c2bf8/contract';
import startContract from '../../snapshots/171daf611e3fe6f2ad1b75e3ed6caf99e167e4fc07db0eacab1a39014b6c2bf8/contract.json' with { type: 'json' };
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
