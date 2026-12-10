#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0db120dcd146344c241b0bc72a8b1b16e8ae7ff601922b1c8854fde52a82528b/contract';
import endContract from '../../snapshots/0db120dcd146344c241b0bc72a8b1b16e8ae7ff601922b1c8854fde52a82528b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/efba8b106cff16e8e51caeba2ca610c10fb1dbe835b2ef5b12c55c409d95acef/contract';
import startContract from '../../snapshots/efba8b106cff16e8e51caeba2ca610c10fb1dbe835b2ef5b12c55c409d95acef/contract.json' with { type: 'json' };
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
      this.createTable({
        schema: 'public',
        table: 'marketing_ad_conversions',
        columns: [
          col('campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('consent', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('email_hash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('event_name', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('occurred_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('pixel_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('platform', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('simulated'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('value_minor', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_ad_conversions_status_check_9aeb5bd2',
            sql`"status" IN ('simulated', 'sent', 'blocked_no_consent', 'failed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_ad_pixels',
        columns: [
          col('account_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('pixel_id', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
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
            'marketing_ad_pixels_status_check_f57d64b3',
            sql`"status" IN ('connected', 'disconnected', 'error')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_campaigns',
        columns: [
          col('attribution', 'text', {
            notNull: true,
            default: lit('last'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('cookie_days', 'int4', {
            notNull: true,
            default: lit(30),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('hold_days', 'int4', {
            notNull: true,
            default: lit(30),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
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
            'marketing_affiliate_campaigns_attribution_check_47e8a9bd',
            sql`"attribution" IN ('first', 'last')`,
          ),
          checkExpression(
            'marketing_affiliate_campaigns_status_check_b804dad8',
            sql`"status" IN ('active', 'paused', 'archived')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_commission_rules',
        columns: [
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('recurring_months', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('tier', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('value', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_affiliate_commission_rules_type_check_4a5d33c9',
            sql`"type" IN ('percent', 'fixed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        columns: [
          col('affiliate_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('amount_minor', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('approve_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('commission_minor', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('order_ref', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', {
            notNull: true,
            default: lit('pending'),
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
            'marketing_affiliate_conversions_state_check_52f3a0a0',
            sql`"state" IN ('pending', 'approved', 'reversed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        columns: [
          col('affiliate_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        columns: [
          col('affiliate_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('amount_minor', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('conversion_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('payout_batch_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_affiliate_ledger_kind_check_788d2afa',
            sql`"kind" IN ('accrual', 'reversal', 'payout', 'adjustment')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_payout_batches',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('currency', 'character varying(8)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 8 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('items', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('paid_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('state', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('total_minor', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_affiliate_payout_batches_state_check_95c49332',
            sql`"state" IN ('draft', 'approved', 'paid', 'cancelled')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        columns: [
          col('affiliate_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('source', 'text', {
            notNull: true,
            default: lit('click'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'marketing_affiliate_referrals_source_check_00e56d55',
            sql`"source" IN ('click', 'lead', 'coupon')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_affiliates',
        columns: [
          col('code', 'character varying(40)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 40 } },
          }),
          col('contact_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('payout_method', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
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
            'marketing_affiliates_status_check_3a7d05a1',
            sql`"status" IN ('pending', 'active', 'suspended')`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('affiliates', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_ad_pixels',
        constraint: 'mkt_u_a01',
        columns: ['workspace_id', 'platform', 'pixel_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        constraint: 'mkt_u_a12',
        columns: ['workspace_id', 'order_ref', 'affiliate_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        constraint: 'mkt_u_a09',
        columns: ['affiliate_id', 'campaign_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        constraint: 'mkt_u_a15',
        columns: ['conversion_id', 'kind'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_affiliates',
        constraint: 'mkt_u_a07',
        columns: ['workspace_id', 'code'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_conversions',
        index: 'marketing_ad_conversions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_conversions',
        index: 'mkt_i_a03',
        columns: ['workspace_id', 'occurred_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_conversions',
        index: 'mkt_i_a04',
        columns: ['workspace_id', 'campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_pixels',
        index: 'marketing_ad_pixels_account_id_idx_3b48271c',
        columns: ['account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_pixels',
        index: 'marketing_ad_pixels_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_ad_pixels',
        index: 'mkt_i_a02',
        columns: ['workspace_id', 'account_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_campaigns',
        index: 'marketing_affiliate_campaigns_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_campaigns',
        index: 'mkt_i_a05',
        columns: ['workspace_id', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_commission_rules',
        index: 'marketing_affiliate_commission_rules_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_commission_rules',
        index: 'mkt_i_a06',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        index: 'marketing_affiliate_conversions_affiliate_id_idx_9f93cb76',
        columns: ['affiliate_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        index: 'marketing_affiliate_conversions_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        index: 'marketing_affiliate_conversions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        index: 'mkt_i_a13',
        columns: ['workspace_id', 'state', 'approve_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        index: 'marketing_affiliate_enrollments_affiliate_id_idx_9f93cb76',
        columns: ['affiliate_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        index: 'marketing_affiliate_enrollments_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        index: 'marketing_affiliate_enrollments_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        index: 'marketing_affiliate_ledger_affiliate_id_idx_9f93cb76',
        columns: ['affiliate_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        index: 'marketing_affiliate_ledger_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        index: 'mkt_i_a16',
        columns: ['workspace_id', 'affiliate_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_payout_batches',
        index: 'marketing_affiliate_payout_batches_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_payout_batches',
        index: 'mkt_i_a14',
        columns: ['workspace_id', 'state'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        index: 'marketing_affiliate_referrals_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        index: 'mkt_i_a10',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        index: 'mkt_i_a11',
        columns: ['affiliate_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliates',
        index: 'marketing_affiliates_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_affiliates',
        index: 'mkt_i_a08',
        columns: ['workspace_id', 'status'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_conversions',
        foreignKey: {
          name: 'marketing_ad_conversions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_pixels',
        foreignKey: {
          name: 'marketing_ad_pixels_account_id_fkey',
          columns: ['account_id'],
          references: { schema: 'public', table: 'marketing_ad_accounts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_ad_pixels',
        foreignKey: {
          name: 'marketing_ad_pixels_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_campaigns',
        foreignKey: {
          name: 'marketing_affiliate_campaigns_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_commission_rules',
        foreignKey: {
          name: 'marketing_affiliate_commission_rules_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_commission_rules',
        foreignKey: {
          name: 'marketing_affiliate_commission_rules_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_affiliate_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        foreignKey: {
          name: 'marketing_affiliate_conversions_affiliate_id_fkey',
          columns: ['affiliate_id'],
          references: { schema: 'public', table: 'marketing_affiliates', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        foreignKey: {
          name: 'marketing_affiliate_conversions_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_affiliate_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_conversions',
        foreignKey: {
          name: 'marketing_affiliate_conversions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        foreignKey: {
          name: 'marketing_affiliate_enrollments_affiliate_id_fkey',
          columns: ['affiliate_id'],
          references: { schema: 'public', table: 'marketing_affiliates', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        foreignKey: {
          name: 'marketing_affiliate_enrollments_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_affiliate_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_enrollments',
        foreignKey: {
          name: 'marketing_affiliate_enrollments_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        foreignKey: {
          name: 'marketing_affiliate_ledger_affiliate_id_fkey',
          columns: ['affiliate_id'],
          references: { schema: 'public', table: 'marketing_affiliates', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_ledger',
        foreignKey: {
          name: 'marketing_affiliate_ledger_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_payout_batches',
        foreignKey: {
          name: 'marketing_affiliate_payout_batches_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        foreignKey: {
          name: 'marketing_affiliate_referrals_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliate_referrals',
        foreignKey: {
          name: 'marketing_affiliate_referrals_affiliate_id_fkey',
          columns: ['affiliate_id'],
          references: { schema: 'public', table: 'marketing_affiliates', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_affiliates',
        foreignKey: {
          name: 'marketing_affiliates_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
