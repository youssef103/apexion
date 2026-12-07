#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/03bf89089bfed558236e5fe0435171138a9627b6ac8ad359c05622cc0767a0c9/contract';
import endContract from '../../snapshots/03bf89089bfed558236e5fe0435171138a9627b6ac8ad359c05622cc0767a0c9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c3255c3e0c1a062b173693c33a6ed6b3e601e850ac68814a0efeaadf8ad46ff2/contract';
import startContract from '../../snapshots/c3255c3e0c1a062b173693c33a6ed6b3e601e850ac68814a0efeaadf8ad46ff2/contract.json' with { type: 'json' };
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
        table: 'agent_configs',
        columns: [
          col('base_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('enabled', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('encrypted_api_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('key_iv', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('key_tag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('model', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('provider', 'text', {
            notNull: true,
            default: lit('neon'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('reasoning_effort', 'text', {
            notNull: true,
            default: lit('none'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'agent_configs_provider_check_bd0f9e2d',
            "\"provider\" IN ('neon', 'custom')",
          ),
          checkExpression(
            'agent_configs_reasoning_effort_check_a9a4ae67',
            "\"reasoning_effort\" IN ('none', 'low', 'medium')",
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'agent_configs',
        foreignKey: {
          name: 'agent_configs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
