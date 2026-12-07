#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/ae8d5d75deca8af51c43ba308056ae24244f7c8e27f2dc3dc6811b98a9bfe84f/contract';
import startContract from '../../snapshots/ae8d5d75deca8af51c43ba308056ae24244f7c8e27f2dc3dc6811b98a9bfe84f/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c4800daf44db079fb9b30a6da553338bb2a13a38ff589ec37d663f69de85eef1/contract';
import endContract from '../../snapshots/c4800daf44db079fb9b30a6da553338bb2a13a38ff589ec37d663f69de85eef1/contract.json' with { type: 'json' };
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
        table: 'site_ai_requests',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('input_tokens', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('operation', 'character varying(32)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 32 } },
          }),
          col('output_tokens', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('period', 'character varying(7)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 7 } },
          }),
          col('request_id', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('state', 'text', {
            notNull: true,
            default: lit('reserved'),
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
            'site_ai_requests_state_check_fbf69690',
            "\"state\" IN ('reserved', 'committed', 'refunded')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'site_ai_usage',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('input_tokens', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('output_tokens', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('period', 'character varying(7)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 7 } },
          }),
          col('requests', 'int4', {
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
        table: 'site_templates',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('description', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('payload', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('site_kind', 'character varying(40)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('thumbnail', 'character varying(2000)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 2000 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('site_templates_kind_check_e4e61813', "\"kind\" IN ('section', 'page')"),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('site_ai', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_ai_requests',
        constraint: 'site_ai_requests_workspace_id_request_id_key',
        columns: ['workspace_id', 'request_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'site_ai_usage',
        constraint: 'site_ai_usage_workspace_id_period_key',
        columns: ['workspace_id', 'period'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_ai_requests',
        index: 'site_ai_requests_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_ai_requests',
        index: 'site_ai_requests_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_ai_usage',
        index: 'site_ai_usage_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_templates',
        index: 'site_templates_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_templates',
        index: 'site_templates_workspace_id_kind_created_at_idx_67c8a567',
        columns: ['workspace_id', 'kind', 'created_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_ai_requests',
        foreignKey: {
          name: 'site_ai_requests_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_ai_usage',
        foreignKey: {
          name: 'site_ai_usage_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'site_templates',
        foreignKey: {
          name: 'site_templates_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
