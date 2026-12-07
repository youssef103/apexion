#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5983dfc8c82b2a16b6d6f09df642049947ff8511e7ac441d5370b2a88afb6e76/contract';
import startContract from '../../snapshots/5983dfc8c82b2a16b6d6f09df642049947ff8511e7ac441d5370b2a88afb6e76/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ad4a66406bb6e5382f2f2c427bb0530e71845429abaa70a7362f15a15192254c/contract';
import endContract from '../../snapshots/ad4a66406bb6e5382f2f2c427bb0530e71845429abaa70a7362f15a15192254c/contract.json' with { type: 'json' };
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
