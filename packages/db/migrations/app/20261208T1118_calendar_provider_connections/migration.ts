#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/14374a8b250c29e47b3959fe26255e1870ff0c809b1b7d4b2b85e4c056ed5513/contract';
import endContract from '../../snapshots/14374a8b250c29e47b3959fe26255e1870ff0c809b1b7d4b2b85e4c056ed5513/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8d7c1a0360c0ac1c6a26f8661b340a2e384615ecf4dc0f8f22b27f64e43f4b03/contract';
import startContract from '../../snapshots/8d7c1a0360c0ac1c6a26f8661b340a2e384615ecf4dc0f8f22b27f64e43f4b03/contract.json' with { type: 'json' };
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
      this.dropCheckConstraint({
        schema: 'public',
        table: 'workspace_calendars',
        constraint: 'workspace_calendars_provider_check_a80e514b',
      }),
      this.createTable({
        schema: 'public',
        table: 'calendar_provider_connections',
        columns: [
          col('account_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('connected_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('credentials_iv', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('credentials_tag', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('encrypted_credentials', 'text', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('needs_reconnect', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'calendar_provider_connections_provider_check_678c2731',
            sql`"provider" IN ('google', 'microsoft', 'icloud', 'ics')`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_calendars',
        column: col('connection_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'calendar_provider_connections',
        constraint: 'calendar_provider_connections_workspace_id_provider_account_key',
        columns: ['workspace_id', 'provider', 'account_key'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspace_calendars',
        constraint: 'workspace_calendars_provider_check_678c2731',
        expression: sql`"provider" IN ('google', 'microsoft', 'icloud', 'ics')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'calendar_provider_connections',
        index: 'calendar_provider_connections_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspace_calendars',
        index: 'workspace_calendars_connection_id_idx_6326007a',
        columns: ['connection_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'calendar_provider_connections',
        foreignKey: {
          name: 'calendar_provider_connections_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workspace_calendars',
        foreignKey: {
          name: 'workspace_calendars_connection_id_fkey',
          columns: ['connection_id'],
          references: { schema: 'public', table: 'calendar_provider_connections', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
