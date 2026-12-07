#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/dc01b5099b490f245c09c3efd7937eb130d1fbc46b9641e9a6a225f57cb09af2/contract';
import endContract from '../../snapshots/dc01b5099b490f245c09c3efd7937eb130d1fbc46b9641e9a6a225f57cb09af2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/0e6e0b190495985e841b351dcd4034a0ec0470f8ac9e70099a9b1aff4bb1553f/contract';
import startContract from '../../snapshots/0e6e0b190495985e841b351dcd4034a0ec0470f8ac9e70099a9b1aff4bb1553f/contract.json' with { type: 'json' };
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
        table: 'crm_task_activities',
        columns: [
          col('author_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('channel', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('error', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('sent'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('task_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_task_activities_channel_check_b86aed90',
            "\"channel\" IN ('email', 'sms')",
          ),
          checkExpression(
            'crm_task_activities_kind_check_35d81397',
            "\"kind\" IN ('internal_comment', 'customer_message')",
          ),
          checkExpression(
            'crm_task_activities_status_check_77ad24d0',
            "\"status\" IN ('sent', 'failed')",
          ),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_activities',
        index: 'crm_task_activities_author_id_idx_f3862461',
        columns: ['author_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_activities',
        index: 'crm_task_activities_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_activities',
        index: 'crm_task_activities_task_id_idx_5d5ac774',
        columns: ['task_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_activities',
        index: 'crm_task_activities_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_activities',
        index: 'crm_task_activity_task_idx',
        columns: ['workspace_id', 'task_id', 'created_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_activities',
        foreignKey: {
          name: 'crm_task_activities_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_activities',
        foreignKey: {
          name: 'crm_task_activities_task_id_fkey',
          columns: ['task_id'],
          references: { schema: 'public', table: 'crm_tasks', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_activities',
        foreignKey: {
          name: 'crm_task_activities_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_activities',
        foreignKey: {
          name: 'crm_task_activities_author_id_fkey',
          columns: ['author_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
