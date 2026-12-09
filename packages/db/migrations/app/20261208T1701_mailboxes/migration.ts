#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/65b7eb1e1bff4e3d08e6ef88a59dbc5c2765be40ff0913255818915f750280d1/contract';
import endContract from '../../snapshots/65b7eb1e1bff4e3d08e6ef88a59dbc5c2765be40ff0913255818915f750280d1/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9226940c503ffcf4b30517e1d57c78f45ec813b5ff62ad65ec9ca8f844674c23/contract';
import startContract from '../../snapshots/9226940c503ffcf4b30517e1d57c78f45ec813b5ff62ad65ec9ca8f844674c23/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'mailbox_sends',
        columns: [
          col('campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('idempotency_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('mailbox_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('purpose', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('recipient', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('recipients', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('sent_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('status', 'text', {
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
            'mailbox_sends_purpose_check_95795c1f',
            sql`"purpose" IN ('reply', 'booking', 'workflow', 'campaign')`,
          ),
          checkExpression(
            'mailbox_sends_status_check_a1bd2f80',
            sql`"status" IN ('pending', 'sent', 'failed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'mailboxes',
        columns: [
          col('address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('agent_auto_reply', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('campaign_share_percent', 'int4', {
            notNull: true,
            default: lit(80),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('connected_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('credentials', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('daily_send_limit', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('disconnected_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('display_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('inbound_folder_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('inbound_folder_name', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('is_default', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('last_synced_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('connected'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('status_detail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sync_state', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('webhook_token', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'mailboxes_provider_check_941f575d',
            sql`"provider" IN ('outlook', 'google', 'imap', 'smtp', 'resend')`,
          ),
          checkExpression(
            'mailboxes_status_check_9f80cac8',
            sql`"status" IN ('connected', 'needs_reconnect', 'disconnected')`,
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('mailbox_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'message_deliveries',
        column: col('mailbox_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_calendars',
        column: col('mailbox_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.dropNotNull({
        schema: 'public',
        table: 'message_deliveries',
        column: 'channel_account_id',
      }),
      this.addUnique({
        schema: 'public',
        table: 'mailbox_sends',
        constraint: 'mailbox_sends_workspace_id_idempotency_key_key',
        columns: ['workspace_id', 'idempotency_key'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'mailboxes',
        constraint: 'mailboxes_webhook_token_key',
        columns: ['webhook_token'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'mailboxes',
        constraint: 'mailboxes_workspace_id_address_key',
        columns: ['workspace_id', 'address'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_mailbox_id_idx_6e8e30b0',
        columns: ['mailbox_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_campaign_id_status_idx_df8077c3',
        columns: ['campaign_id', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_mailbox_id_created_at_idx_0539b91f',
        columns: ['mailbox_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_mailbox_id_idx_6e8e30b0',
        columns: ['mailbox_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_status_purpose_idx_0239be96',
        columns: ['status', 'purpose'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailbox_sends',
        index: 'mailbox_sends_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailboxes',
        index: 'mailboxes_one_default_e7a02d0f',
        columns: ['workspace_id'],
        extras: { where: sql`(is_default)`, unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailboxes',
        index: 'mailboxes_provider_status_idx_a4835fbc',
        columns: ['provider', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'mailboxes',
        index: 'mailboxes_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'message_deliveries',
        index: 'message_deliveries_mailbox_id_idx_6e8e30b0',
        columns: ['mailbox_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'workspace_calendars',
        index: 'workspace_calendars_mailbox_id_idx_6e8e30b0',
        columns: ['mailbox_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'mailbox_sends',
        foreignKey: {
          name: 'mailbox_sends_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'mailbox_sends',
        foreignKey: {
          name: 'mailbox_sends_mailbox_id_fkey',
          columns: ['mailbox_id'],
          references: { schema: 'public', table: 'mailboxes', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'mailbox_sends',
        foreignKey: {
          name: 'mailbox_sends_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'mailboxes',
        foreignKey: {
          name: 'mailboxes_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'conversations',
        foreignKey: {
          name: 'conversations_mailbox_id_fkey',
          columns: ['mailbox_id'],
          references: { schema: 'public', table: 'mailboxes', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'message_deliveries',
        foreignKey: {
          name: 'message_deliveries_mailbox_id_fkey',
          columns: ['mailbox_id'],
          references: { schema: 'public', table: 'mailboxes', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'workspace_calendars',
        foreignKey: {
          name: 'workspace_calendars_mailbox_id_fkey',
          columns: ['mailbox_id'],
          references: { schema: 'public', table: 'mailboxes', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      rawSql({
        id: 'data.mailboxes_from_resend_channel',
        label: 'Carry each Resend email channel over as a mailbox',
        operationClass: 'data',
        target: {
          id: 'postgres',
          details: { schema: 'public', objectType: 'table', name: 'mailboxes' },
        },
        precheck: [{ description: 'copy can run', sql: 'SELECT TRUE AS "result"' }],
        execute: [
          {
            description: 'insert a resend mailbox for every email channel account',
            sql: `INSERT INTO "public"."mailboxes" ("id", "workspace_id", "provider", "address", "credentials", "status", "is_default", "inbound_folder_id", "inbound_folder_name", "agent_auto_reply", "daily_send_limit", "campaign_share_percent", "webhook_token", "connected_at", "created_at", "updated_at")
SELECT gen_random_uuid(), ca."workspace_id", 'resend', lower(ca."identifier"), CASE WHEN ca."enabled" THEN ca."credentials" ELSE '{}'::jsonb END, CASE WHEN ca."enabled" THEN 'connected' ELSE 'disconnected' END, ca."enabled", 'resend-inbound', 'Resend inbound', TRUE, 5000, 80, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), ca."created_at", now(), now()
FROM "public"."channel_accounts" ca
WHERE ca."channel" = 'email'
ON CONFLICT ("workspace_id", "address") DO NOTHING`,
          },
          {
            description: 'link existing email conversations to that mailbox',
            sql: `UPDATE "public"."conversations" c SET "mailbox_id" = m."id"
FROM "public"."visitors" v, "public"."mailboxes" m
WHERE c."visitor_id" = v."id" AND v."channel" = 'email' AND m."workspace_id" = c."workspace_id" AND m."provider" = 'resend' AND c."mailbox_id" IS NULL`,
          },
        ],
        postcheck: [
          {
            description: 'every email channel account has a mailbox',
            sql: `SELECT NOT EXISTS (SELECT 1 FROM "public"."channel_accounts" ca WHERE ca."channel" = 'email' AND NOT EXISTS (SELECT 1 FROM "public"."mailboxes" m WHERE m."workspace_id" = ca."workspace_id" AND m."address" = lower(ca."identifier"))) AS "result"`,
          },
        ],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
