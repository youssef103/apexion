#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8aad333af42a35e2075e0c39b785fcd84a97498d1148b1902487af3791ff7b88/contract';
import startContract from '../../snapshots/8aad333af42a35e2075e0c39b785fcd84a97498d1148b1902487af3791ff7b88/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/da83eca9567d56ec4647cb4682a3a333ca37848a30142e058a8d9e5298ccb5df/contract';
import endContract from '../../snapshots/da83eca9567d56ec4647cb4682a3a333ca37848a30142e058a8d9e5298ccb5df/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'dashboard_layouts',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('note', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('widgets', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'dashboard_layouts',
        constraint: 'dashboard_layouts_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'dashboard_layouts',
        foreignKey: {
          name: 'dashboard_layouts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
