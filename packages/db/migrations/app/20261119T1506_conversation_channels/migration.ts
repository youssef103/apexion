#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6828249bebfed14acbe52bd2e7c5502464f8217a2582cd54caa28f7414327fcc/contract';
import startContract from '../../snapshots/6828249bebfed14acbe52bd2e7c5502464f8217a2582cd54caa28f7414327fcc/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/907747f529b36dd440a2abca45c250a425960d69b1543c395bba7b42ae4530e5/contract';
import endContract from '../../snapshots/907747f529b36dd440a2abca45c250a425960d69b1543c395bba7b42ae4530e5/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'channel_accounts',
        columns: [
          col('channel', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('credentials', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('enabled', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('identifier', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'channel_accounts_channel_check_0d153f9e',
            "\"channel\" IN ('widget', 'telegram', 'whatsapp', 'messenger')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'message_deliveries',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('channel_account_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('message_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'message_deliveries_status_check_a1bd2f80',
            "\"status\" IN ('pending', 'sent', 'failed')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('attachments', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('external_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'visitors',
        column: col('channel', 'text', {
          notNull: true,
          default: lit('widget'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'visitors',
        column: col('external_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dropNotNull({ schema: 'public', table: 'visitors', column: 'token_hash' }),
      this.addUnique({
        schema: 'public',
        table: 'channel_accounts',
        constraint: 'channel_accounts_workspace_id_channel_key',
        columns: ['workspace_id', 'channel'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'channel_accounts',
        constraint: 'channel_accounts_channel_identifier_key',
        columns: ['channel', 'identifier'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'message_deliveries',
        constraint: 'message_deliveries_message_id_key',
        columns: ['message_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'messages',
        constraint: 'messages_workspace_id_external_id_key',
        columns: ['workspace_id', 'external_id'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_channel_check_0d153f9e',
        expression: "\"channel\" IN ('widget', 'telegram', 'whatsapp', 'messenger')",
      }),
      this.addUnique({
        schema: 'public',
        table: 'visitors',
        constraint: 'visitors_workspace_id_channel_external_id_key',
        columns: ['workspace_id', 'channel', 'external_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'channel_accounts',
        index: 'channel_accounts_channel_identifier_idx_7010dbf7',
        columns: ['channel', 'identifier'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'channel_accounts',
        index: 'channel_accounts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'message_deliveries',
        index: 'message_deliveries_channel_account_id_idx_d25c286b',
        columns: ['channel_account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'message_deliveries',
        index: 'message_deliveries_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'message_deliveries',
        index: 'message_deliveries_workspace_id_status_idx_1151e294',
        columns: ['workspace_id', 'status'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'channel_accounts',
        foreignKey: {
          name: 'channel_accounts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'message_deliveries',
        foreignKey: {
          name: 'message_deliveries_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'message_deliveries',
        foreignKey: {
          name: 'message_deliveries_message_id_fkey',
          columns: ['message_id'],
          references: { schema: 'public', table: 'messages', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'message_deliveries',
        foreignKey: {
          name: 'message_deliveries_channel_account_id_fkey',
          columns: ['channel_account_id'],
          references: { schema: 'public', table: 'channel_accounts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
