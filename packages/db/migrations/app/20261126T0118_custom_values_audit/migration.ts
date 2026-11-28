#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/5645296c68345a4f7f3cd8fa3640288b15f0de8dd8adc426b68e08937947e1f8/contract';
import endContract from '../../snapshots/5645296c68345a4f7f3cd8fa3640288b15f0de8dd8adc426b68e08937947e1f8/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7c738c016122f51d65a2010534513ff400e39b0715e5e17f67f3602d3fdde214/contract';
import startContract from '../../snapshots/7c738c016122f51d65a2010534513ff400e39b0715e5e17f67f3602d3fdde214/contract.json' with { type: 'json' };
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
        table: 'audit_log_events',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('actor_name', 'character varying(200)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('details', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('module', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'audit_log_events_action_check_f70d3cbd',
            "\"action\" IN ('created', 'updated', 'deleted')",
          ),
          checkExpression(
            'audit_log_events_module_check_278ff8aa',
            "\"module\" IN ('custom_values', 'settings')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'custom_value_folders',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'custom_values',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('key', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('value', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'custom_value_folders',
        constraint: 'custom_value_folders_workspace_id_name_key',
        columns: ['workspace_id', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'custom_values',
        constraint: 'custom_values_workspace_id_key_key',
        columns: ['workspace_id', 'key'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_log_events',
        index: 'audit_log_events_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_log_events',
        index: 'audit_log_events_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'audit_log_events',
        index: 'audit_log_events_workspace_id_module_action_idx_ac0ee16b',
        columns: ['workspace_id', 'module', 'action'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'custom_value_folders',
        index: 'custom_value_folders_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'custom_values',
        index: 'custom_values_folder_id_idx_61252c35',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'custom_values',
        index: 'custom_values_workspace_id_folder_id_idx_dc78bb39',
        columns: ['workspace_id', 'folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'custom_values',
        index: 'custom_values_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'audit_log_events',
        foreignKey: {
          name: 'audit_log_events_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'custom_value_folders',
        foreignKey: {
          name: 'custom_value_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'custom_values',
        foreignKey: {
          name: 'custom_values_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'custom_values',
        foreignKey: {
          name: 'custom_values_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'custom_value_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
