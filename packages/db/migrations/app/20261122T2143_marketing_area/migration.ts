#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0a88370a18e06273712cefe13cc515aafc7e171cf9b9025a983893f4b387bc34/contract';
import startContract from '../../snapshots/0a88370a18e06273712cefe13cc515aafc7e171cf9b9025a983893f4b387bc34/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d249c1885a6e58e002ae88d697ed18653b3627ad1c991505b97a531ad2d4e119/contract';
import endContract from '../../snapshots/d249c1885a6e58e002ae88d697ed18653b3627ad1c991505b97a531ad2d4e119/contract.json' with { type: 'json' };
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
        table: 'marketing_ad_accounts',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('external_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('platform', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('connected'),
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
            'marketing_ad_accounts_status_check_f57d64b3',
            "\"status\" IN ('connected', 'disconnected', 'error')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        columns: [
          col('account_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('budget', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('objective', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
          }),
          col('provider_campaign_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('stats', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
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
            'marketing_ad_campaigns_status_check_17af2f7b',
            "\"status\" IN ('draft', 'active', 'paused', 'removed')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_brand_boards',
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
          col('source_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('tokens', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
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
        table: 'marketing_connector_credentials',
        columns: [
          col('account_label', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('encrypted_tokens', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('provider', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('token_iv', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('token_tag', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'marketing_countdown_timers',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('ends_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('settings', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('template', 'character varying(60)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 60 } },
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
        table: 'marketing_email_campaigns',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('html', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', {
            notNull: true,
            default: lit('campaign'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('preview_text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('provider', 'character varying(40)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('provider_campaign_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('scheduled_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('sender_email', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sender_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sent_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('stats', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_email_campaigns_kind_check_48709130',
            "\"kind\" IN ('campaign', 'sequence')",
          ),
          checkExpression(
            'marketing_email_campaigns_status_check_91d43a3d',
            "\"status\" IN ('draft', 'scheduled', 'sending', 'sent', 'failed')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_email_templates',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('html', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'marketing_settings',
        columns: [
          col('ads_activated', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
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
        table: 'marketing_snippet_folders',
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
        table: 'marketing_snippets',
        columns: [
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('type', 'text', {
            notNull: true,
            default: lit('text'),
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
          checkExpression('marketing_snippets_type_check_50680266', "\"type\" IN ('text', 'html')"),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_accounts',
        columns: [
          col('capabilities', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('external_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('platform', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('connected'),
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
            'marketing_social_accounts_status_check_f57d64b3',
            "\"status\" IN ('connected', 'disconnected', 'error')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_social_posts',
        columns: [
          col('account_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('content', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('media_urls', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('provider_post_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('published_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('scheduled_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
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
            'marketing_social_posts_status_check_78abcead',
            "\"status\" IN ('draft', 'scheduled', 'published', 'failed')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_trigger_links',
        columns: [
          col('clicks', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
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
        table: 'workspace_features',
        column: col('ad_manager', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('brand_boards', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('countdown_timers', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('marketing_emails', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('snippets', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('social_planner', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('trigger_links', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_ad_accounts',
        constraint: 'mkt_u_14',
        columns: ['workspace_id', 'platform', 'external_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_connector_credentials',
        constraint: 'mkt_u_18',
        columns: ['workspace_id', 'provider', 'kind'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_settings',
        constraint: 'marketing_settings_workspace_id_key',
        columns: ['workspace_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_snippet_folders',
        constraint: 'mkt_u_01',
        columns: ['workspace_id', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_social_accounts',
        constraint: 'mkt_u_10',
        columns: ['workspace_id', 'platform', 'external_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_accounts',
        index: 'marketing_ad_accounts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_accounts',
        index: 'mkt_i_15',
        columns: ['workspace_id', 'platform'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        index: 'marketing_ad_campaigns_account_id_idx_3b48271c',
        columns: ['account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        index: 'marketing_ad_campaigns_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        index: 'mkt_i_16',
        columns: ['workspace_id', 'status', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        index: 'mkt_i_17',
        columns: ['workspace_id', 'account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_brand_boards',
        index: 'marketing_brand_boards_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_brand_boards',
        index: 'mkt_i_07',
        columns: ['workspace_id', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_connector_credentials',
        index: 'mkt_i_19',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_countdown_timers',
        index: 'marketing_countdown_timers_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_countdown_timers',
        index: 'mkt_i_06',
        columns: ['workspace_id', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_campaigns',
        index: 'marketing_email_campaigns_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_campaigns',
        index: 'mkt_i_09',
        columns: ['workspace_id', 'status', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_templates',
        index: 'marketing_email_templates_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_templates',
        index: 'mkt_i_08',
        columns: ['workspace_id', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_snippet_folders',
        index: 'mkt_i_02',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_snippets',
        index: 'marketing_snippets_folder_id_idx_61252c35',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_snippets',
        index: 'marketing_snippets_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_snippets',
        index: 'mkt_i_03',
        columns: ['workspace_id', 'updated_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_snippets',
        index: 'mkt_i_04',
        columns: ['workspace_id', 'folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_accounts',
        index: 'marketing_social_accounts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_accounts',
        index: 'mkt_i_11',
        columns: ['workspace_id', 'platform'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'marketing_social_posts_account_id_idx_3b48271c',
        columns: ['account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'marketing_social_posts_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_i_12',
        columns: ['workspace_id', 'status', 'scheduled_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_social_posts',
        index: 'mkt_i_13',
        columns: ['workspace_id', 'account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_trigger_links',
        index: 'marketing_trigger_links_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_trigger_links',
        index: 'mkt_i_05',
        columns: ['workspace_id', 'updated_at'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_accounts',
        foreignKey: {
          name: 'marketing_ad_accounts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        foreignKey: {
          name: 'marketing_ad_campaigns_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_campaigns',
        foreignKey: {
          name: 'marketing_ad_campaigns_account_id_fkey',
          columns: ['account_id'],
          references: { schema: 'public', table: 'marketing_ad_accounts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_brand_boards',
        foreignKey: {
          name: 'marketing_brand_boards_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_connector_credentials',
        foreignKey: {
          name: 'marketing_connector_credentials_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_countdown_timers',
        foreignKey: {
          name: 'marketing_countdown_timers_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_campaigns',
        foreignKey: {
          name: 'marketing_email_campaigns_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_templates',
        foreignKey: {
          name: 'marketing_email_templates_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_settings',
        foreignKey: {
          name: 'marketing_settings_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_snippet_folders',
        foreignKey: {
          name: 'marketing_snippet_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_snippets',
        foreignKey: {
          name: 'marketing_snippets_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_snippets',
        foreignKey: {
          name: 'marketing_snippets_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'marketing_snippet_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_accounts',
        foreignKey: {
          name: 'marketing_social_accounts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_posts',
        foreignKey: {
          name: 'marketing_social_posts_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_social_posts',
        foreignKey: {
          name: 'marketing_social_posts_account_id_fkey',
          columns: ['account_id'],
          references: { schema: 'public', table: 'marketing_social_accounts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_trigger_links',
        foreignKey: {
          name: 'marketing_trigger_links_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
