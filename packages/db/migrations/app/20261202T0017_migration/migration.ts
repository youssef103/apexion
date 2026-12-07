#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0e6e0b190495985e841b351dcd4034a0ec0470f8ac9e70099a9b1aff4bb1553f/contract';
import endContract from '../../snapshots/0e6e0b190495985e841b351dcd4034a0ec0470f8ac9e70099a9b1aff4bb1553f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/189c159f0078985309b2b4314233f0186a5e6d7fdf56f36b4b4426505b39eeda/contract';
import startContract from '../../snapshots/189c159f0078985309b2b4314233f0186a5e6d7fdf56f36b4b4426505b39eeda/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'crm_tasks',
        constraint: 'crm_tasks_state_check_788c8fa6',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_workspace_id_state_idx_5be0d0ee',
      }),
      this.dropColumn({ schema: 'public', table: 'crm_tasks', column: 'state' }),
      this.createTable({
        schema: 'public',
        table: 'crm_task_boards',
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
          col('position', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_task_columns',
        columns: [
          col('board_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
          }),
          col('position', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('terminal', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_tasks',
        column: col('board_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_tasks',
        column: col('column_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_task_boards',
        constraint: 'crm_task_boards_workspace_id_position_key',
        columns: ['workspace_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_task_columns',
        constraint: 'crm_task_columns_board_id_position_key',
        columns: ['board_id', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_boards',
        index: 'crm_task_boards_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_columns',
        index: 'crm_task_columns_board_id_idx_22d32546',
        columns: ['board_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_board_id_idx_22d32546',
        columns: ['board_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_column_id_idx_81374a1c',
        columns: ['column_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_workspace_id_column_id_idx_67d7857b',
        columns: ['workspace_id', 'column_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_boards',
        foreignKey: {
          name: 'crm_task_boards_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_columns',
        foreignKey: {
          name: 'crm_task_columns_board_id_fkey',
          columns: ['board_id'],
          references: { schema: 'public', table: 'crm_task_boards', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_tasks',
        foreignKey: {
          name: 'crm_tasks_board_id_fkey',
          columns: ['board_id'],
          references: { schema: 'public', table: 'crm_task_boards', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_tasks',
        foreignKey: {
          name: 'crm_tasks_column_id_fkey',
          columns: ['column_id'],
          references: { schema: 'public', table: 'crm_task_columns', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
