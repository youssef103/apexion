#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6a952b73856a9f4bf8b42e718baa8b64ebe650a65be9df41c7af5d5ddbd201af/contract';
import startContract from '../../snapshots/6a952b73856a9f4bf8b42e718baa8b64ebe650a65be9df41c7af5d5ddbd201af/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/720a6eae9eb3d88cddaead93e93f870a713fa660e67058805e5e94b9e48ccfe2/contract';
import endContract from '../../snapshots/720a6eae9eb3d88cddaead93e93f870a713fa660e67058805e5e94b9e48ccfe2/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'notifications',
        columns: [
          col('body_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('entity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('entity_type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('params', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('read_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('recipient_member_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('title_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'notifications_entity_type_check_4cb47e8c',
            "\"entity_type\" IN ('conversation', 'appointment', 'source')",
          ),
          checkExpression(
            'notifications_type_check_1c3fa5c0',
            "\"type\" IN ('handoff', 'visitor_message', 'appointment_created', 'appointment_cancelled', 'source_failed', 'conversation_closed')",
          ),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_member_created_2377101c',
        columns: ['workspace_id', 'recipient_member_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_member_read_f2663b3a',
        columns: ['workspace_id', 'recipient_member_id', 'read_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_recipient_member_id_idx_85f41f39',
        columns: ['recipient_member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'notifications',
        index: 'notifications_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'notifications',
        foreignKey: {
          name: 'notifications_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'notifications',
        foreignKey: {
          name: 'notifications_recipient_member_id_fkey',
          columns: ['recipient_member_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
