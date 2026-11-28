#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8d7e8b0624afbe67a16f621f4c398a8335586dffb40b3c170a2349c1310aaf63/contract';
import startContract from '../../snapshots/8d7e8b0624afbe67a16f621f4c398a8335586dffb40b3c170a2349c1310aaf63/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a7863045392df7b30ec8379fde1eaf0785b263fd06697941e3587906e122bf0e/contract';
import endContract from '../../snapshots/a7863045392df7b30ec8379fde1eaf0785b263fd06697941e3587906e122bf0e/contract.json' with { type: 'json' };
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
