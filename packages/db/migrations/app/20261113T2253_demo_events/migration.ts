#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1a9bdae9a2024d3fad9fcdcd75fd8436e7e119395e39c1c9be29a4b631e586e2/contract';
import startContract from '../../snapshots/1a9bdae9a2024d3fad9fcdcd75fd8436e7e119395e39c1c9be29a4b631e586e2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c273a4b83562dec913543efb47db2d8e6fe37b617589d9a17509e82b32a6b0a5/contract';
import endContract from '../../snapshots/c273a4b83562dec913543efb47db2d8e6fe37b617589d9a17509e82b32a6b0a5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'demo_events',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'demo_events',
        index: 'demo_events_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'demo_events',
        index: 'demo_events_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'demo_events',
        foreignKey: {
          name: 'demo_events_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
