#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/21bbb9ff331bb0077b760e57c35c744c948ecd692f89ce214474b468189e1aca/contract';
import startContract from '../../snapshots/21bbb9ff331bb0077b760e57c35c744c948ecd692f89ce214474b468189e1aca/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/265af4276c840e23f14ea31a9187fc1d5428d4b2110a3cf42b2d97d1761f169e/contract';
import endContract from '../../snapshots/265af4276c840e23f14ea31a9187fc1d5428d4b2110a3cf42b2d97d1761f169e/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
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
        table: 'workspace_calendars',
        columns: [
          col('blocks_busy', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('color', 'text', {
            notNull: true,
            default: lit('#4f8df7'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('external_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('is_default', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('provider', 'text', {
            notNull: true,
            default: lit('google'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('show_in_schedule', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('timezone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workspace_calendars_provider_check_a80e514b',
            sql`"provider" IN ('google')`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('calendar_external_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'workspace_calendars',
        constraint: 'workspace_calendars_workspace_id_provider_external_id_key',
        columns: ['workspace_id', 'provider', 'external_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspace_calendars',
        index: 'workspace_calendars_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workspace_calendars',
        foreignKey: {
          name: 'workspace_calendars_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
