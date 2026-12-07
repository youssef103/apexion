#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/244e0f3b83fd39e20b8a44f0e5383498bfd03cdc1d3f85e4390b78293821d48b/contract';
import endContract from '../../snapshots/244e0f3b83fd39e20b8a44f0e5383498bfd03cdc1d3f85e4390b78293821d48b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e9922099bf74d519fb3c2e817f7aa3c8bb5267330e6059513b0494b285e16b68/contract';
import startContract from '../../snapshots/e9922099bf74d519fb3c2e817f7aa3c8bb5267330e6059513b0494b285e16b68/contract.json' with { type: 'json' };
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
        table: 'agent_models',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('input_cost_per_token', 'numeric', { codecRef: { codecId: 'pg/numeric@1' } }),
          col('model_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('output_cost_per_token', 'numeric', { codecRef: { codecId: 'pg/numeric@1' } }),
          col('provider_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('reasoning_efforts', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'agent_models_reasoning_efforts_elem_not_null_b86a2cd9',
            'array_position("reasoning_efforts", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'agent_providers',
        columns: [
          col('base_url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('refreshed_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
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
            'agent_providers_provider_check_e4b82b4a',
            "\"provider\" IN ('neon', 'openai', 'custom')",
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agent_models',
        constraint: 'agent_models_provider_id_model_id_key',
        columns: ['provider_id', 'model_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'agent_providers',
        constraint: 'agent_providers_workspace_id_provider_base_url_key',
        columns: ['workspace_id', 'provider', 'base_url'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agent_models',
        index: 'agent_models_provider_id_idx_d89e110d',
        columns: ['provider_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agent_providers',
        index: 'agent_providers_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'agent_providers',
        index: 'agent_providers_workspace_id_provider_idx_af944ff8',
        columns: ['workspace_id', 'provider'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'agent_models',
        foreignKey: {
          name: 'agent_models_provider_id_fkey',
          columns: ['provider_id'],
          references: { schema: 'public', table: 'agent_providers', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'agent_providers',
        foreignKey: {
          name: 'agent_providers_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
