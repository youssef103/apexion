#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8cc89dad074090333a8295df0dc1291d6cbda0322b48f7e94e55e7e624f21aff/contract';
import endContract from '../../snapshots/8cc89dad074090333a8295df0dc1291d6cbda0322b48f7e94e55e7e624f21aff/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ad4a66406bb6e5382f2f2c427bb0530e71845429abaa70a7362f15a15192254c/contract';
import startContract from '../../snapshots/ad4a66406bb6e5382f2f2c427bb0530e71845429abaa70a7362f15a15192254c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        columns: [
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('member_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('preferences', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        constraint: 'personal_dashboard_layouts_workspace_id_member_id_key',
        columns: ['workspace_id', 'member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        index: 'personal_dashboard_layouts_member_id_idx_10d5a0e2',
        columns: ['member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        index: 'personal_dashboard_layouts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        foreignKey: {
          name: 'personal_dashboard_layouts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'personal_dashboard_layouts',
        foreignKey: {
          name: 'personal_dashboard_layouts_member_id_fkey',
          columns: ['member_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
