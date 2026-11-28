#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5645296c68345a4f7f3cd8fa3640288b15f0de8dd8adc426b68e08937947e1f8/contract';
import startContract from '../../snapshots/5645296c68345a4f7f3cd8fa3640288b15f0de8dd8adc426b68e08937947e1f8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/83bb2bf19f1c28f7acfb7663dad73a3d3182fce5c18717fba8734dab18b8380e/contract';
import endContract from '../../snapshots/83bb2bf19f1c28f7acfb7663dad73a3d3182fce5c18717fba8734dab18b8380e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'billing_subscriptions',
        columns: [
          col('cancel_at_period_end', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('current_period_end', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('price_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('inactive'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('stripe_customer_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stripe_subscription_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'private_integrations',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_by_name', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('description', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('last_used_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'stripe_webhook_events',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('processed_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_stripe_customer_id_key',
        columns: ['stripe_customer_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'billing_subscriptions',
        constraint: 'billing_subscriptions_stripe_subscription_id_key',
        columns: ['stripe_subscription_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'private_integrations',
        constraint: 'private_integrations_token_hash_key',
        columns: ['token_hash'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'private_integrations',
        index: 'private_integrations_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'private_integrations',
        index: 'private_integrations_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'stripe_webhook_events',
        index: 'stripe_webhook_events_processed_at_idx_34cde4f8',
        columns: ['processed_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'billing_subscriptions',
        foreignKey: {
          name: 'billing_subscriptions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'private_integrations',
        foreignKey: {
          name: 'private_integrations_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
