#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/94a80ed14e2e6c8af383bc43c910427507f2c3c31d83d8e0e607e2571248a4a0/contract';
import startContract from '../../snapshots/94a80ed14e2e6c8af383bc43c910427507f2c3c31d83d8e0e607e2571248a4a0/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/efba8b106cff16e8e51caeba2ca610c10fb1dbe835b2ef5b12c55c409d95acef/contract';
import endContract from '../../snapshots/efba8b106cff16e8e51caeba2ca610c10fb1dbe835b2ef5b12c55c409d95acef/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        columns: [
          col('clicked_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('link_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('referrer', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_brand_boards',
        column: col('is_default', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_trigger_links',
        column: col('link_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_trigger_links',
        constraint: 'mkt_u_d01',
        columns: ['link_key'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        index: 'marketing_trigger_link_clicks_link_id_idx_fdb33a76',
        columns: ['link_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        index: 'marketing_trigger_link_clicks_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        index: 'mkt_i_d02',
        columns: ['workspace_id', 'link_id', 'clicked_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        foreignKey: {
          name: 'marketing_trigger_link_clicks_link_id_fkey',
          columns: ['link_id'],
          references: { schema: 'public', table: 'marketing_trigger_links', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_trigger_link_clicks',
        foreignKey: {
          name: 'marketing_trigger_link_clicks_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
