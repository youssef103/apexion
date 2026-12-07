#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/ac3a43e7faeb6c1c729b21af108ae4c3dca64a053172183d5b23bc9b9ca39fe9/contract';
import endContract from '../../snapshots/ac3a43e7faeb6c1c729b21af108ae4c3dca64a053172183d5b23bc9b9ca39fe9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c8a9adfa52386bd5e14f40977b7f05809b87f7377d75a7b8c418e9074e6202b9/contract';
import startContract from '../../snapshots/c8a9adfa52386bd5e14f40977b7f05809b87f7377d75a7b8c418e9074e6202b9/contract.json' with { type: 'json' };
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
        table: 'workflow_global_settings',
        columns: [
          col('auto_save', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('default_builder', 'text', {
            notNull: true,
            default: lit('advanced'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('email_notification', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('pause_from', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('pause_to', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('pause_workflow', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('who_can_switch', 'text', {
            notNull: true,
            default: lit('admins'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workflow_ai', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'workflow_global_settings_default_builder_check_c82fdd96',
            "\"default_builder\" IN ('standard', 'advanced')",
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'workflow_global_settings',
        constraint: 'workflow_global_settings_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workflow_global_settings',
        foreignKey: {
          name: 'workflow_global_settings_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
