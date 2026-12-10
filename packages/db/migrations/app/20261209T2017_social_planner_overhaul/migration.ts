#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/94a80ed14e2e6c8af383bc43c910427507f2c3c31d83d8e0e607e2571248a4a0/contract';
import endContract from '../../snapshots/94a80ed14e2e6c8af383bc43c910427507f2c3c31d83d8e0e607e2571248a4a0/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b2044bdcc251572fb58091bdc59a854255c0640a46d80103310cc8e2b230d22c/contract';
import startContract from '../../snapshots/b2044bdcc251572fb58091bdc59a854255c0640a46d80103310cc8e2b230d22c/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'marketing_social_posts',
        constraint: 'marketing_social_posts_status_check_78abcead',
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_categories',
        columns: [
          col('color', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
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
        table: 'marketing_social_invites',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expires_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('token_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('used_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_social_invites_status_check_dd496921',
            sql`"status" IN ('pending', 'used', 'expired', 'revoked')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_metrics',
        columns: [
          col('clicks', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('comments', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('fetched_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('impressions', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('likes', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('post_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('shares', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_oauth_states',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('encrypted_verifier', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('expires_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('invite_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('platform', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('state_hash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('used_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('verifier_iv', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('verifier_tag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        columns: [
          col('account_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('category_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('minute_of_day', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('weekday', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_rss_feeds',
        columns: [
          col('account_ids', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('last_checked_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('last_item_guid', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('template', 'text', {
            notNull: true,
            default: lit('{{title}} {{link}}'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('url', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_accounts',
        column: col('encrypted_tokens', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_accounts',
        column: col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_accounts',
        column: col('token_expires_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_accounts',
        column: col('token_iv', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_accounts',
        column: col('token_tag', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('approval_state', 'text', {
          notNull: true,
          default: lit('none'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('attempts', 'int4', {
          notNull: true,
          default: lit(0),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('category_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('claimed_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('first_comment', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('group_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('next_attempt_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('recurrence_rule', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_social_posts',
        column: col('timezone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_social_categories',
        constraint: 'mkt_u_s03',
        columns: ['workspace_id', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_social_invites',
        constraint: 'mkt_u_s06',
        columns: ['token_hash'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_social_oauth_states',
        constraint: 'mkt_u_s08',
        columns: ['state_hash'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'marketing_social_posts',
        constraint: 'marketing_social_posts_approval_state_check_186461af',
        expression: sql`"approval_state" IN ('none', 'pending', 'approved', 'rejected')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'marketing_social_posts',
        constraint: 'marketing_social_posts_status_check_79acebea',
        expression: sql`"status" IN ('draft', 'scheduled', 'publishing', 'published', 'failed')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_categories',
        index: 'marketing_social_categories_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_invites',
        index: 'marketing_social_invites_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_invites',
        index: 'mkt_i_s07',
        columns: ['workspace_id', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_metrics',
        index: 'marketing_social_metrics_post_id_idx_865a6df2',
        columns: ['post_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_metrics',
        index: 'marketing_social_metrics_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_metrics',
        index: 'mkt_i_s09',
        columns: ['workspace_id', 'post_id', 'fetched_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_oauth_states',
        index: 'marketing_social_oauth_states_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_i_s01',
        columns: ['status', 'next_attempt_at', 'scheduled_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_i_s02',
        columns: ['workspace_id', 'group_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        index: 'marketing_social_queue_slots_category_id_idx_da7213d4',
        columns: ['category_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        index: 'marketing_social_queue_slots_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        index: 'mkt_i_s04',
        columns: ['workspace_id', 'category_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_rss_feeds',
        index: 'marketing_social_rss_feeds_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_rss_feeds',
        index: 'mkt_i_s05',
        columns: ['workspace_id', 'active'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_categories',
        foreignKey: {
          name: 'marketing_social_categories_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_invites',
        foreignKey: {
          name: 'marketing_social_invites_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_metrics',
        foreignKey: {
          name: 'marketing_social_metrics_post_id_fkey',
          columns: ['post_id'],
          references: { schema: 'public', table: 'marketing_social_posts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_metrics',
        foreignKey: {
          name: 'marketing_social_metrics_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_oauth_states',
        foreignKey: {
          name: 'marketing_social_oauth_states_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        foreignKey: {
          name: 'marketing_social_queue_slots_category_id_fkey',
          columns: ['category_id'],
          references: { schema: 'public', table: 'marketing_social_categories', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_queue_slots',
        foreignKey: {
          name: 'marketing_social_queue_slots_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_rss_feeds',
        foreignKey: {
          name: 'marketing_social_rss_feeds_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
