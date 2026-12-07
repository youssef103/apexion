#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/737e4e96e2302f9785aa7b3c17bef54122bb6cafb6f627e3289f0b07ef240631/contract';
import startContract from '../../snapshots/737e4e96e2302f9785aa7b3c17bef54122bb6cafb6f627e3289f0b07ef240631/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/189c159f0078985309b2b4314233f0186a5e6d7fdf56f36b4b4426505b39eeda/contract';
import endContract from '../../snapshots/189c159f0078985309b2b4314233f0186a5e6d7fdf56f36b4b4426505b39eeda/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'crm_task_tags',
        columns: [
          col('tag_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('task_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['task_id', 'tag_id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_tasks',
        column: col('priority', 'text', {
          notNull: true,
          default: lit('none'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_tasks',
        column: col('state', 'text', {
          notNull: true,
          default: lit('to_do'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'crm_tasks',
        constraint: 'crm_tasks_priority_check_5355e23d',
        expression: "\"priority\" IN ('none', 'low', 'medium', 'high', 'urgent')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'crm_tasks',
        constraint: 'crm_tasks_state_check_788c8fa6',
        expression: "\"state\" IN ('to_do', 'in_progress', 'done')",
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_tags',
        index: 'crm_task_tags_tag_id_idx_94b47830',
        columns: ['tag_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_task_tags',
        index: 'crm_task_tags_task_id_idx_5d5ac774',
        columns: ['task_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_tasks',
        index: 'crm_tasks_workspace_id_state_idx_5be0d0ee',
        columns: ['workspace_id', 'state'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_tags',
        foreignKey: {
          name: 'crm_task_tags_task_id_fkey',
          columns: ['task_id'],
          references: { schema: 'public', table: 'crm_tasks', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_task_tags',
        foreignKey: {
          name: 'crm_task_tags_tag_id_fkey',
          columns: ['tag_id'],
          references: { schema: 'public', table: 'crm_tags', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
