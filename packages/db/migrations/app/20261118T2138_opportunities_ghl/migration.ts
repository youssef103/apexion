#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/28d0581989489806ab6b361f52edb85a276f3bdca06a79d3067313049be29703/contract';
import startContract from '../../snapshots/28d0581989489806ab6b361f52edb85a276f3bdca06a79d3067313049be29703/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/83846b69980a9998afd88e6b768f6c5578440f0b69361e47068a0dc5aad214ab/contract';
import endContract from '../../snapshots/83846b69980a9998afd88e6b768f6c5578440f0b69361e47068a0dc5aad214ab/contract.json' with { type: 'json' };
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
      this.dropCheckConstraint({
        schema: 'public',
        table: 'crm_opportunities',
        constraint: 'crm_opportunities_status_check_7f0e40aa',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'crm_stages',
        constraint: 'crm_stages_workspace_id_position_key',
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_bulk_job_results',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('job_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('message', 'character varying(300)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 300 } },
          }),
          col('success', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('target_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_bulk_jobs',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('completed_at', 'timestamptz', {
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('error', 'character varying(500)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 500 } },
          }),
          col('failed', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('payload', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('processed', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('revision', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('started_at', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('queued'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('succeeded', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('targetIds', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('total', 'int4', {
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
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_bulk_jobs_action_check_c1ac3354',
            "\"action\" IN ('update_stage', 'update_status', 'update_owner', 'delete', 'add_tag', 'remove_tag')",
          ),
          checkExpression(
            'crm_bulk_jobs_status_check_eb117ea8',
            "\"status\" IN ('queued', 'running', 'completed', 'failed')",
          ),
          checkExpression(
            'crm_bulk_jobs_targetIds_elem_not_null_f9bf014d',
            'array_position("targetIds", NULL) IS NULL',
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        columns: [
          col('contact_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('opportunity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['opportunity_id', 'contact_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        columns: [
          col('field_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('opportunity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('value', 'character varying(1000)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 1000 } },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_followers',
        columns: [
          col('member_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('opportunity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['opportunity_id', 'member_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_smart_list_shares',
        columns: [
          col('access', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('list_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('member_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['list_id', 'member_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_smart_lists',
        columns: [
          col('columns', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('filters', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('is_default', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'character varying(80)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 80 } },
          }),
          col('pipeline_ids', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('shared_with_all', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('sort', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('view_type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_opportunity_smart_lists_columns_elem_not_null_87310561',
            'array_position("columns", NULL) IS NULL',
          ),
          checkExpression(
            'crm_opportunity_smart_lists_pipeline_ids_elem_not_null_38112fbb',
            'array_position("pipeline_ids", NULL) IS NULL',
          ),
          checkExpression(
            'crm_opportunity_smart_lists_view_type_check_40254954',
            "\"view_type\" IN ('list', 'board')",
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_opportunity_tags',
        columns: [
          col('opportunity_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('tag_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['opportunity_id', 'tag_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_pipeline_permissions',
        columns: [
          col('access', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('member_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('pipeline_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['pipeline_id', 'member_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'crm_pipelines',
        columns: [
          col('created_at', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('display_colors', 'text', {
            notNull: true,
            default: lit('none'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'character varying(120)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
          }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('updated_at', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('use_opportunity_level_probability', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('workspace_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'crm_pipelines_display_colors_check_f9aa11f5',
            "\"display_colors\" IN ('none', 'dot', 'tint')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('business_name', 'character varying(160)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 160 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('lost_reason', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('pipeline_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('primary_email', 'character varying(320)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 320 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('primary_phone', 'character varying(50)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 50 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('probability', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_opportunities',
        column: col('source', 'character varying(120)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 120 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_settings',
        column: col('risk_high_days', 'int4', {
          notNull: true,
          default: lit(14),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_settings',
        column: col('risk_high_slips', 'int4', {
          notNull: true,
          default: lit(2),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_settings',
        column: col('risk_medium_days', 'int4', {
          notNull: true,
          default: lit(7),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_settings',
        column: col('risk_medium_slips', 'int4', {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_stages',
        column: col('pipeline_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_stages',
        column: col('probability', 'int4', {
          notNull: true,
          default: lit(0),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_stages',
        column: col('show_in_funnel_chart', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_stages',
        column: col('show_in_stage_distribution', 'bool', {
          notNull: true,
          default: lit(true),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'crm_opportunities',
        constraint: 'crm_opportunities_status_check_a50edd4b',
        expression: "\"status\" IN ('open', 'won', 'lost', 'abandon')",
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        constraint: 'crm_opportunity_contacts_opportunity_id_position_key',
        columns: ['opportunity_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        constraint: 'crm_opportunity_custom_values_field_id_opportunity_id_key',
        columns: ['field_id', 'opportunity_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_opportunity_smart_lists',
        constraint: 'crm_opportunity_smart_lists_workspace_id_position_key',
        columns: ['workspace_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_pipelines',
        constraint: 'crm_pipelines_workspace_id_position_key',
        columns: ['workspace_id', 'position'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'crm_stages',
        constraint: 'crm_stages_pipeline_id_position_key',
        columns: ['pipeline_id', 'position'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_job_results',
        index: 'crm_bulk_job_results_job_id_idx_58a5bbdd',
        columns: ['job_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_job_results',
        index: 'crm_bulk_job_results_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_jobs',
        index: 'crm_bulk_jobs_actor_id_idx_69a2164d',
        columns: ['actor_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_jobs',
        index: 'crm_bulk_jobs_status_idx_e98638ab',
        columns: ['status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_jobs',
        index: 'crm_bulk_jobs_workspace_id_created_at_idx_3f0db799',
        columns: ['workspace_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_bulk_jobs',
        index: 'crm_bulk_jobs_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_pipeline_id_idx_07371f56',
        columns: ['pipeline_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunities',
        index: 'crm_opportunities_workspace_id_pipeline_id_idx_f61284a9',
        columns: ['workspace_id', 'pipeline_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        index: 'crm_opportunity_contacts_contact_id_idx_f6f6ad79',
        columns: ['contact_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        index: 'crm_opportunity_contacts_opportunity_id_idx_fc0baca8',
        columns: ['opportunity_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        index: 'crm_opportunity_custom_values_field_id_idx_a58bbd5b',
        columns: ['field_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        index: 'crm_opportunity_custom_values_opportunity_id_idx_fc0baca8',
        columns: ['opportunity_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        index: 'crm_opportunity_custom_values_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_followers',
        index: 'crm_opportunity_followers_member_id_idx_10d5a0e2',
        columns: ['member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_followers',
        index: 'crm_opportunity_followers_opportunity_id_idx_fc0baca8',
        columns: ['opportunity_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_smart_list_shares',
        index: 'crm_opportunity_smart_list_shares_list_id_idx_1d80c47f',
        columns: ['list_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_smart_list_shares',
        index: 'crm_opportunity_smart_list_shares_member_id_idx_10d5a0e2',
        columns: ['member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_smart_lists',
        index: 'crm_opportunity_smart_lists_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_tags',
        index: 'crm_opportunity_tags_opportunity_id_idx_fc0baca8',
        columns: ['opportunity_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_opportunity_tags',
        index: 'crm_opportunity_tags_tag_id_idx_94b47830',
        columns: ['tag_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_pipeline_permissions',
        index: 'crm_pipeline_permissions_member_id_idx_10d5a0e2',
        columns: ['member_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_pipeline_permissions',
        index: 'crm_pipeline_permissions_pipeline_id_idx_07371f56',
        columns: ['pipeline_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_pipelines',
        index: 'crm_pipelines_workspace_id_idx_90a9f461',
        columns: ['workspace_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'crm_stages',
        index: 'crm_stages_pipeline_id_idx_07371f56',
        columns: ['pipeline_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_bulk_job_results',
        foreignKey: {
          name: 'crm_bulk_job_results_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_bulk_job_results',
        foreignKey: {
          name: 'crm_bulk_job_results_job_id_fkey',
          columns: ['job_id'],
          references: { schema: 'public', table: 'crm_bulk_jobs', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_bulk_jobs',
        foreignKey: {
          name: 'crm_bulk_jobs_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_bulk_jobs',
        foreignKey: {
          name: 'crm_bulk_jobs_actor_id_fkey',
          columns: ['actor_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        foreignKey: {
          name: 'crm_opportunity_contacts_opportunity_id_fkey',
          columns: ['opportunity_id'],
          references: { schema: 'public', table: 'crm_opportunities', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_contacts',
        foreignKey: {
          name: 'crm_opportunity_contacts_contact_id_fkey',
          columns: ['contact_id'],
          references: { schema: 'public', table: 'crm_contacts', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        foreignKey: {
          name: 'crm_opportunity_custom_values_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        foreignKey: {
          name: 'crm_opportunity_custom_values_field_id_fkey',
          columns: ['field_id'],
          references: { schema: 'public', table: 'crm_custom_fields', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_custom_values',
        foreignKey: {
          name: 'crm_opportunity_custom_values_opportunity_id_fkey',
          columns: ['opportunity_id'],
          references: { schema: 'public', table: 'crm_opportunities', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_followers',
        foreignKey: {
          name: 'crm_opportunity_followers_opportunity_id_fkey',
          columns: ['opportunity_id'],
          references: { schema: 'public', table: 'crm_opportunities', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_followers',
        foreignKey: {
          name: 'crm_opportunity_followers_member_id_fkey',
          columns: ['member_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_smart_list_shares',
        foreignKey: {
          name: 'crm_opportunity_smart_list_shares_list_id_fkey',
          columns: ['list_id'],
          references: { schema: 'public', table: 'crm_opportunity_smart_lists', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_smart_list_shares',
        foreignKey: {
          name: 'crm_opportunity_smart_list_shares_member_id_fkey',
          columns: ['member_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_smart_lists',
        foreignKey: {
          name: 'crm_opportunity_smart_lists_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_tags',
        foreignKey: {
          name: 'crm_opportunity_tags_opportunity_id_fkey',
          columns: ['opportunity_id'],
          references: { schema: 'public', table: 'crm_opportunities', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunity_tags',
        foreignKey: {
          name: 'crm_opportunity_tags_tag_id_fkey',
          columns: ['tag_id'],
          references: { schema: 'public', table: 'crm_tags', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_pipeline_permissions',
        foreignKey: {
          name: 'crm_pipeline_permissions_pipeline_id_fkey',
          columns: ['pipeline_id'],
          references: { schema: 'public', table: 'crm_pipelines', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_pipeline_permissions',
        foreignKey: {
          name: 'crm_pipeline_permissions_member_id_fkey',
          columns: ['member_id'],
          references: { schema: 'public', table: 'members', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_pipelines',
        foreignKey: {
          name: 'crm_pipelines_workspace_id_fkey',
          columns: ['workspace_id'],
          references: { schema: 'public', table: 'workspaces', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_opportunities',
        foreignKey: {
          name: 'crm_opportunities_pipeline_id_fkey',
          columns: ['pipeline_id'],
          references: { schema: 'public', table: 'crm_pipelines', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'crm_stages',
        foreignKey: {
          name: 'crm_stages_pipeline_id_fkey',
          columns: ['pipeline_id'],
          references: { schema: 'public', table: 'crm_pipelines', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
