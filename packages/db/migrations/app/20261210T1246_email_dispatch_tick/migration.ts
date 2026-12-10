#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract';
import startContract from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/670bd77ecb4304c938c073466a6b5a4589ab57b9a2ccd840f1ffe090829a80cf/contract';
import endContract from '../../snapshots/670bd77ecb4304c938c073466a6b5a4589ab57b9a2ccd840f1ffe090829a80cf/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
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
      this.createTable({
        schema: 'public',
        table: 'marketing_email_dispatches',
        columns: [
          col('audience', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('channel', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('claim_token', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('claimed_until', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('mailbox_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('mode', 'character varying(10)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 10 } },
          }),
          col('next_run_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('phase', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('resend_due_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('resend_state', 'character varying(20)', {
            notNull: true,
            default: lit('none'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('state', 'jsonb', {
            notNull: true,
            default: fn(sql`'{}'::jsonb`),
            codecRef: { codecId: 'pg/jsonb@1' },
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
        table: 'marketing_email_rss_items',
        columns: [
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('child_campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('item_guid', 'character varying(512)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 512 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_email_sends',
        columns: [
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('claim_token', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('claimed_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('cohort', 'character varying(10)', {
            notNull: true,
            default: lit('main'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 10 } },
          }),
          col('contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('due_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('provider_message_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('round', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('sent_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('status', 'character varying(12)', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 12 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('variant_label', 'character varying(1)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 1 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        column: col('html', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        column: col('stats', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        column: col('text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_dispatches',
        constraint: 'mkt_u_edsp01',
        columns: ['campaign_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_rss_items',
        constraint: 'mkt_u_edsp03',
        columns: ['campaign_id', 'item_guid'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_sends',
        constraint: 'mkt_u_edsp02',
        columns: ['campaign_id', 'round', 'email'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_dispatches',
        index: 'mkt_i_edsp01',
        columns: ['phase', 'next_run_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_dispatches',
        index: 'mkt_i_edsp02',
        columns: ['resend_state', 'resend_due_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_dispatches',
        index: 'mkt_i_edsp03',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_rss_items',
        index: 'marketing_email_rss_items_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_rss_items',
        index: 'mkt_i_edsp07',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_sends',
        index: 'marketing_email_sends_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_sends',
        index: 'marketing_email_sends_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_sends',
        index: 'mkt_i_edsp04',
        columns: ['campaign_id', 'round', 'status', 'due_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_sends',
        index: 'mkt_i_edsp05',
        columns: ['status', 'claimed_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_sends',
        index: 'mkt_i_edsp06',
        columns: ['workspace_id', 'sent_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_dispatches',
        foreignKey: {
          name: 'marketing_email_dispatches_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_dispatches',
        foreignKey: {
          name: 'marketing_email_dispatches_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_rss_items',
        foreignKey: {
          name: 'marketing_email_rss_items_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_rss_items',
        foreignKey: {
          name: 'marketing_email_rss_items_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_sends',
        foreignKey: {
          name: 'marketing_email_sends_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_sends',
        foreignKey: {
          name: 'marketing_email_sends_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
