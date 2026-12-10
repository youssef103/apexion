#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract';
import endContract from '../../snapshots/27c73350f665387bdbbc71accdf6024925f68de3e83a1fcd7d663f277cfd456d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e6ee5be19cbe332825ff9f34f738f3cfc125e1217d8a4139861f4830da55a834/contract';
import startContract from '../../snapshots/e6ee5be19cbe332825ff9f34f738f3cfc125e1217d8a4139861f4830da55a834/contract.json' with { type: 'json' };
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
        table: 'marketing_email_campaign_variants',
        columns: [
          col('campaign_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('label', 'character varying(1)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 1 } },
          }),
          col('preview_text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('weight_bp', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('winner', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_email_content_versions',
        columns: [
          col('campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('html', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(160)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
          }),
          col('number', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('preview_text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('source', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('template_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'marketing_email_folders',
        columns: [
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
          col('scope', 'character varying(20)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('ab_test', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('parent_campaign_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('resend_unopened', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('send_schedule', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_templates',
        column: col('folder_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        constraint: 'mkt_u_e04',
        columns: ['campaign_id', 'label'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_content_versions',
        constraint: 'mkt_u_e02',
        columns: ['campaign_id', 'number'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_content_versions',
        constraint: 'mkt_u_e03',
        columns: ['template_id', 'number'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'marketing_email_folders',
        constraint: 'mkt_u_e01',
        columns: ['workspace_id', 'scope', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        index: 'marketing_email_campaign_variants_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        index: 'mkt_i_e04',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_campaigns',
        index: 'mkt_i_e01',
        columns: ['folder_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_content_versions',
        index: 'marketing_email_content_versions_campaign_id_idx_77cd6c37',
        columns: ['campaign_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_content_versions',
        index: 'marketing_email_content_versions_template_id_idx_dc536619',
        columns: ['template_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_content_versions',
        index: 'marketing_email_content_versions_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_content_versions',
        index: 'mkt_i_e03',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_folders',
        index: 'marketing_email_folders_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'marketing_email_templates',
        index: 'mkt_i_e02',
        columns: ['folder_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        foreignKey: {
          name: 'marketing_email_campaign_variants_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_campaign_variants',
        foreignKey: {
          name: 'marketing_email_campaign_variants_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_content_versions',
        foreignKey: {
          name: 'marketing_email_content_versions_campaign_id_fkey',
          columns: ['campaign_id'],
          references: { schema: 'public', table: 'marketing_email_campaigns', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_content_versions',
        foreignKey: {
          name: 'marketing_email_content_versions_template_id_fkey',
          columns: ['template_id'],
          references: { schema: 'public', table: 'marketing_email_templates', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_content_versions',
        foreignKey: {
          name: 'marketing_email_content_versions_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_folders',
        foreignKey: {
          name: 'marketing_email_folders_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_campaigns',
        foreignKey: {
          name: 'marketing_email_campaigns_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'marketing_email_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'marketing_email_templates',
        foreignKey: {
          name: 'marketing_email_templates_folder_id_fkey',
          columns: ['folder_id'],
          references: { schema: 'public', table: 'marketing_email_folders', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
